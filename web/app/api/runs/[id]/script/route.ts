import { z } from "zod";
import { requireParticipant } from "@/lib/participant.server";
import { createSimClient } from "@/lib/sim/client";
import type { ResolvedField } from "@/lib/data/types";
import { coerceParams } from "@/lib/sim/params";
import { aboutRun, scriptParams, type ScriptRow } from "@/lib/sim/scriptAbout";
import { scriptSources } from "@/lib/sim/scriptSources";
import { supabaseStepEventSink } from "@/lib/stepEvents";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const NOT_FOUND = { code: "not_found", message: "That run is no longer available." };
const UNAVAILABLE = { code: "script_unavailable", message: "The Starsim code for this run is temporarily unavailable. Please try again." };
const UNSUPPORTED = { code: "script_unsupported", message: "This run was stored in a form its Starsim code can no longer be written from. Run the scenario again to download its code." };
/**
 * A run as a Python script that builds and runs the same Starsim model, for the participant who made it (the owner,
 * 2026-12-14: "output starsim simulation code for users to download and rerun"). The simulation service writes it from
 * the run's stored parameters; a download is counted as an export of the format "starsim".
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return Response.json(NOT_FOUND, { status: 404 });

  const admin = adminClient();
  const { data, error } = await admin.from("runs").select("user_id, conversation_id, scenario_id, created_at, effective_params, stats, pop_scale, data_sources").eq("id", id).maybeSingle();
  if (error) {
    console.error("run read failed", error.message);
    return Response.json({ code: "service_unavailable", message: "Please try again." }, { status: 500 });
  }
  const row = data as (ScriptRow & { user_id: string; conversation_id: string; scenario_id?: string | null; effective_params: unknown; data_sources?: ResolvedField[] | null }) | null;
  if (!row || row.user_id !== gate.user.id || !row.effective_params) return Response.json(NOT_FOUND, { status: 404 });

  // the run's number as the Runs section gives it: its place among the conversation's successful runs
  const listed = await admin.from("runs").select("id").eq("conversation_id", row.conversation_id).is("error", null).order("created_at", { ascending: true });
  const place = listed.error ? -1 : ((listed.data ?? []) as { id: string }[]).findIndex((run) => run.id === id);
  const runNumber = place >= 0 ? place + 1 : null;

  // the stored counts are in people; the service, and the script, count in simulated people (scriptParams)
  const params = scriptParams(row.effective_params, Number(row.pop_scale ?? 1), row.stats?.solver);
  if (!params) return Response.json(UNSUPPORTED, { status: 422 });
  // where the values came from (the owner, 2026-12-14): the sources recorded with the run, and the disease database's for the
  // scenario's disease; a scenario that cannot be read leaves the database's out
  let disease: string | null = null;
  if (row.scenario_id) {
    const scenario = await admin.from("scenarios").select("disease").eq("id", row.scenario_id).maybeSingle();
    disease = scenario.error ? null : ((scenario.data as { disease?: string | null } | null)?.disease ?? null);
  }
  const about = { ...aboutRun(row, runNumber), sources: scriptSources(row.data_sources ?? null, coerceParams(row.effective_params), disease) };
  const sim = createSimClient({ baseUrl: gate.settings.simInternalUrl, secret: gate.settings.simSharedSecret });
  const result = await sim.script(params, about);
  if (!result.ok) {
    console.error("run script failed", result.kind, result.detail);
    // parameters today's service refuses or cannot build a model from will not do better on a second try
    const permanent = result.kind === "invalid_params" || result.kind === "execution_failed";
    return permanent ? Response.json(UNSUPPORTED, { status: 422 }) : Response.json(UNAVAILABLE, { status: 503 });
  }
  await supabaseStepEventSink(admin).log(gate.user.id, [{ kind: "export", conversationId: row.conversation_id, meta: { format: "starsim", run_id: id } }]);
  const name = `epichat-run-${runNumber ?? id.slice(0, 8)}.py`;
  return new Response(result.text, {
    headers: { "Content-Type": "text/x-python; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
