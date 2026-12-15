import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { handleChat, type ChatDeps } from "@/lib/chat/handleChat";
import { TIME_LIMIT } from "@/lib/chat/runTurn";
import { encodeEvent } from "@/lib/chat/sse";
import { fetchUnWpp } from "@/lib/data/unWpp";
import { fetchWbData360 } from "@/lib/data/wbData360";
import { fetchUnicef } from "@/lib/data/unicef";
import { supabaseConversationStore } from "@/lib/db/conversations";
import { supabaseMemoryStore } from "@/lib/db/memories";
import { supabaseMessageStore } from "@/lib/db/messages";
import { supabaseReportStore } from "@/lib/db/reports";
import { supabaseRunStore } from "@/lib/db/runs";
import { supabaseScenarioStore } from "@/lib/db/scenarios";
import { supabaseTurnStore } from "@/lib/db/turns";
import { requireParticipant } from "@/lib/participant.server";
import { supabaseProfileStore } from "@/lib/profiles";
import { createSimClient } from "@/lib/sim/client";
import { adminClient } from "@/lib/supabase/admin";
import { supabaseUsageStore } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 300;
/** A reply is cut off here, with what it had done kept: early enough before maxDuration to store the turn. */
const TURN_TIME_LIMIT_MS = 285_000;

let anthropic: Anthropic | null = null;

/** One turn of the agent, streamed as server-sent events (agent-core spec, section 3.1). */
export async function POST(request: Request): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { user, settings } = gate;

  const rawBody = await request.text();
  anthropic ??= new Anthropic();
  const admin = adminClient();
  // Stops the turn: the participant pressed Stop or closed the page, or the reply ran out of time.
  const stopped = new AbortController();
  const deps: ChatDeps = {
    settings,
    client: anthropic,
    usage: supabaseUsageStore(admin),
    conversations: supabaseConversationStore(admin),
    messages: supabaseMessageStore(admin),
    scenarios: supabaseScenarioStore(admin),
    turns: supabaseTurnStore(admin),
    runs: supabaseRunStore(admin),
    reports: supabaseReportStore(admin),
    profiles: supabaseProfileStore(admin),
    memories: supabaseMemoryStore(admin),
    sim: createSimClient({ baseUrl: settings.simInternalUrl, secret: settings.simSharedSecret, signal: stopped.signal }),
    adapters: {
      unWpp: (query) => fetchUnWpp(query, { apiKey: settings.unApiKey }),
      unicef: (query) => fetchUnicef(query),
      wbData360: (query) => fetchWbData360(query),
    },
    now: () => new Date(),
    newId: () => crypto.randomUUID(),
  };

  // When the participant presses Stop or closes the page, stop writing and stop the model call; what the reply had done is
  // kept. The same shortly before the function's own limit (maxDuration), which would end the turn with nothing stored,
  // a finished simulation included (manual testing, 2026-12-15).
  const timer = setTimeout(() => stopped.abort(TIME_LIMIT), TURN_TIME_LIMIT_MS);
  // A stopped turn is stored after the response has gone: keep the function alive until then.
  let finished = () => {};
  after(new Promise<void>((resolve) => { finished = resolve; }));
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await handleChat(
          deps,
          { id: user.id },
          rawBody,
          (event) => {
            if (open) controller.enqueue(encodeEvent(event));
          },
          stopped.signal,
        );
      } catch (error) {
        // handleChat never throws by contract; if it ever does, the reader sees the failure instead of a hung stream.
        if (open) controller.error(error);
        open = false;
      } finally {
        clearTimeout(timer);
        if (open) controller.close();
        finished();
      }
    },
    cancel() {
      open = false;
      stopped.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
