import { z } from "zod";
import type { Settings } from "@/lib/config";
import type { Catalogue } from "@/lib/i18n/catalogue/en";

// Only the three fields the spec names. Anything else is refused, so no stray
// text can ride in on the request. sessionId may be missing: a visit that
// could not be opened (tracking is best-effort) must not stop a participant
// from chatting.
const ChatRequest = z.strictObject({
  conversationId: z.uuid().optional(),
  sessionId: z.uuid().nullable().optional(),
  text: z.string(),
});

export type ChatRequestData = { conversationId: string | null; sessionId: string | null; text: string };
export type RequestProblem = { code: "bad_request" | "message_too_long"; message: string };
export type ParseResult = { ok: true; request: ChatRequestData } | { ok: false; problem: RequestProblem };

function problem(code: RequestProblem["code"], message: string): ParseResult {
  return { ok: false, problem: { code, message } };
}

/**
 * Read one chat request; what is wrong with it is said in `t`'s language. The raw body is bounded before parsing: JSON escapes
 * can inflate a message sixfold. A message too long is told as the box tells it (chat.composer.tooLong).
 */
export function parseChatRequest(t: Catalogue, raw: string, limits: Pick<Settings, "maxMessageChars">): ParseResult {
  const tooLong = () => problem("message_too_long", t.chat.composer.tooLong(limits.maxMessageChars));
  if (raw.length > limits.maxMessageChars * 6 + 1000) return tooLong();
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return problem("bad_request", t.problems.chat.unreadable);
  }
  const parsed = ChatRequest.safeParse(json);
  if (!parsed.success) return problem("bad_request", t.problems.chat.unreadable);
  const text = parsed.data.text.trim();
  if (text === "") return problem("bad_request", t.problems.chat.empty);
  if (text.length > limits.maxMessageChars) return tooLong();
  return { ok: true, request: { conversationId: parsed.data.conversationId ?? null, sessionId: parsed.data.sessionId ?? null, text } };
}
