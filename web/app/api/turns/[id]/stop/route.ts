import { z } from "zod";
import { supabaseTurnStore } from "@/lib/db/turns";
import { problemsFor } from "@/lib/i18n/routeProblems";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Ask for the reply in progress to be stopped (the Stop button). The function writing the reply is another
 * invocation, and on Vercel it is not told when the page stops listening: it looks for this request while it
 * works (app/api/chat/route.ts), stops the model call, and ends the reply's stream with what was kept.
 * The request names the participant, and only their own reply heeds it.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ code: "not_found", message: (await problemsFor(gate.user)).routes.noSuchReply }, { status: 404 });
  try {
    await supabaseTurnStore(adminClient()).requestStop(id, gate.user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("stop request failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ code: "service_unavailable", message: (await problemsFor(gate.user)).routes.notStopped }, { status: 503 });
  }
}
