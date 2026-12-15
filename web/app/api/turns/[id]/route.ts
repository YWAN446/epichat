import { z } from "zod";
import { CUT_OFF_NOTICE } from "@/lib/chat/handleChat";
import { supabaseTurnStore } from "@/lib/db/turns";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * What became of a turn of the participant's: whether it is stored yet, and what is shown of it (blocks null: nothing,
 * it was dropped). The page asks after it stopped a reply: the turn is stored a moment after the page has stopped
 * listening, the next message must not be sent before that, and only the server knows what was kept.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ stored: false }, { status: 404 });
  try {
    const turn = await supabaseTurnStore(adminClient()).settled(id, gate.user.id);
    const body = turn ? { stored: true, blocks: turn.blocks, notice: turn.stop === "max_tokens" ? CUT_OFF_NOTICE : null } : { stored: false };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("turn read failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ code: "service_unavailable", message: "Please try again." }, { status: 500 });
  }
}
