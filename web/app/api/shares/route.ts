import { z } from "zod";
import { numberRuns } from "@/lib/client/artifacts";
import { supabaseConversationStore } from "@/lib/db/conversations";
import { supabaseReportStore } from "@/lib/db/reports";
import { supabaseRunStore } from "@/lib/db/runs";
import { supabaseShareStore } from "@/lib/db/shares";
import { supabaseTurnStore } from "@/lib/db/turns";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { problemsFor } from "@/lib/i18n/routeProblems";
import { requireParticipant } from "@/lib/participant.server";
import { buildSnapshot } from "@/lib/share/snapshot";
import { newToken } from "@/lib/share/token";
import { supabaseStepEventSink } from "@/lib/stepEvents";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const Body = z.strictObject({ conversationId: z.uuid() });

/** What the person is told when a share cannot be made or stopped, in their language. */
async function refused(user: { email: string }, status: number, code: string, message: (said: Catalogue["problems"]["routes"]) => string): Promise<Response> {
  return Response.json({ code, message: message((await problemsFor(user)).routes) }, { status });
}
const badRequest = (user: { email: string }) => refused(user, 400, "bad_request", (said) => said.conversationRequired);
const unavailable = (user: { email: string }) => refused(user, 500, "service_unavailable", (said) => said.failed);

async function readBody(request: Request): Promise<{ conversationId: string } | null> {
  try {
    const parsed = Body.safeParse(await request.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Create the conversation's share, or refresh the active one's snapshot under the same link (share spec, section 6). */
export async function POST(request: Request): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const body = await readBody(request);
  if (!body) return badRequest(gate.user);
  const admin = adminClient();
  try {
    const conversation = await supabaseConversationStore(admin).get(body.conversationId, gate.user.id);
    if (!conversation) return refused(gate.user, 404, "not_found", (said) => said.conversationGone);
    // the shared page shows the runs under the numbers the conversation's own page shows
    const numbers = (await supabaseRunStore(admin).numbers?.(conversation.id).catch((error: unknown) => {
      console.error("share: the runs' numbers could not be read; the shared page numbers the runs it shows", error);
      return null;
    })) ?? new Map<string, number>();
    const replay = numberRuns(await supabaseTurnStore(admin).listForReplay(conversation.id), numbers);
    if (replay.length === 0) return refused(gate.user, 400, "nothing_to_share", (said) => said.nothingToShare);
    const runIds = replay.flatMap((turn) => turn.blocks.flatMap((block) => (block.kind === "tool_result" && block.ok && block.payload.kind === "run" && block.payload.run_id ? [block.payload.run_id] : [])));
    const [series, report] = await Promise.all([supabaseRunStore(admin).seriesFor(runIds), supabaseReportStore(admin).latest(conversation.id)]);
    const now = new Date();
    const snapshot = buildSnapshot({ title: conversation.title, replay, series, report: report?.document ?? null }, now);
    const shares = supabaseShareStore(admin);
    const active = await shares.active(conversation.id, gate.user.id);
    let token: string;
    let shareId: string;
    if (active) {
      await shares.update(active.id, { title: conversation.title, snapshot, turnCount: replay.length }, now);
      token = active.token;
      shareId = active.id;
    } else {
      const created = await shares.create({ conversationId: conversation.id, userId: gate.user.id, title: conversation.title, snapshot, turnCount: replay.length, token: newToken() });
      token = created.token;
      shareId = created.id;
    }
    await supabaseStepEventSink(admin).log(gate.user.id, [
      { kind: active ? "share_updated" : "share_created", conversationId: conversation.id, meta: { share_id: shareId, turn_count: replay.length, has_report: report !== null } },
    ]);
    return Response.json({ token, url: `${new URL(request.url).origin}/s/${token}`, takenAt: now.toISOString(), turnCount: replay.length, created: !active });
  } catch (error) {
    console.error("share failed", error instanceof Error ? error.message : String(error));
    return unavailable(gate.user);
  }
}

/** Stop sharing: the link answers the unavailable page from now on. */
export async function DELETE(request: Request): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const body = await readBody(request);
  if (!body) return badRequest(gate.user);
  const admin = adminClient();
  try {
    const revoked = await supabaseShareStore(admin).revoke(body.conversationId, gate.user.id, new Date());
    if (!revoked) return new Response(null, { status: 404 });
    await supabaseStepEventSink(admin).log(gate.user.id, [{ kind: "share_revoked", conversationId: body.conversationId, meta: {} }]);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("share revoke failed", error instanceof Error ? error.message : String(error));
    return unavailable(gate.user);
  }
}
