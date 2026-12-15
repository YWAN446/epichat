import { z } from "zod";
import { supabaseTurnStore } from "@/lib/db/turns";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Whether a turn of the participant's has been stored. The page asks after it stopped a reply: the turn is stored a moment
 * after the page has stopped listening, and the next message must not be sent before that.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ stored: false }, { status: 404 });
  try {
    return Response.json({ stored: await supabaseTurnStore(adminClient()).stored(id, gate.user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("turn read failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ code: "service_unavailable", message: "Please try again." }, { status: 500 });
  }
}
