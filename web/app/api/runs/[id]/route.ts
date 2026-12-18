import { z } from "zod";
import { problemsFor } from "@/lib/i18n/routeProblems";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** A run's time series for the participant who made it; the replayed run card draws its chart from this. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  // what the person is told when the run cannot be given, in their language
  const said = async () => (await problemsFor(gate.user)).routes;
  const gone = async () => Response.json({ code: "not_found", message: (await said()).runGone }, { status: 404 });
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return gone();

  const { data, error } = await adminClient().from("runs").select("user_id, series").eq("id", id).maybeSingle();
  if (error) {
    console.error("run read failed", error.message);
    return Response.json({ code: "service_unavailable", message: (await said()).tryAgain }, { status: 500 });
  }
  const row = data as { user_id: string; series: Record<string, number[]> | null } | null;
  if (!row || row.user_id !== gate.user.id || !row.series) return gone();
  return Response.json({ series: row.series }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
