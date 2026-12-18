import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { IMAGE_TYPES, MAX_IMAGE_BASE64_CHARS, readCountsImage } from "@/lib/counts/readImage";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { requestLocale } from "@/lib/i18n/server";
import { requireParticipant } from "@/lib/participant.server";
import { adminClient } from "@/lib/supabase/admin";
import { easternDay, easternMonthStart } from "@/lib/time";
import { capMessage, supabaseUsageStore } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.strictObject({
  mediaType: z.enum(IMAGE_TYPES),
  data: z.string().min(1).max(MAX_IMAGE_BASE64_CHARS).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

let anthropic: Anthropic | null = null;

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * A picture of a table of counts, read into a table for the message box (the owner, 2026-12-14). It counts as one of the
 * person's messages for the day and against the month's budget, since it is a model call; the picture and the reading are not
 * stored, and nothing of either is logged.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await requireParticipant();
  if (!gate.ok) return gate.response;
  const { user, settings } = gate;
  // what the person is told when the picture is not read, in their language
  const t = catalogueFor(await requestLocale(user));
  const said = t.problems.picture;

  let body: z.infer<typeof Body>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_IMAGE_BASE64_CHARS + 1000) return answer(413, { message: said.unreadable });
    const parsed = Body.safeParse(JSON.parse(raw));
    if (!parsed.success) return answer(400, { message: said.unreadable });
    body = parsed.data;
  } catch {
    return answer(400, { message: said.unreadable });
  }

  const usage = supabaseUsageStore(adminClient());
  const now = new Date();
  const day = easternDay(now);
  try {
    const reservation = await usage.reserveTurn(user.id, day, easternMonthStart(now), { dailyTurns: settings.dailyTurnsPerUser, monthlyBudgetUsd: settings.monthlyBudgetUsd });
    if (reservation !== "ok") return answer(429, { message: capMessage(t, reservation, settings) });
  } catch (error) {
    console.error("counts read could not reserve", error instanceof Error ? error.message : error);
    return answer(503, { message: said.unavailable });
  }

  try {
    anthropic ??= new Anthropic();
    const result = await readCountsImage({ client: anthropic, model: settings.model, refusalFallback: settings.refusalFallback, mediaType: body.mediaType, data: body.data });
    // the message was counted when it was reserved; a failure to record the cost must not lose the person their reading
    await usage.record(user.id, day, { turns: 0, inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: result.costUsd }).catch((error: unknown) => {
      console.error("counts read could not record its cost", error instanceof Error ? error.message : error);
    });
    if (result.reading.kind === "table") return answer(200, { table: result.reading.table });
    return answer(422, { message: result.reading.kind === "none" ? said.noTable : said.notRead });
  } catch (error) {
    // no request content in the log line: the kind of failure and its HTTP status
    const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : null;
    console.error("counts read failed", error instanceof Error ? error.name : "error", status ?? "");
    // the API refused this picture itself (its format or its size): trying again would not help
    if (status === 400 || status === 413) return answer(422, { message: said.notRead });
    return answer(502, { message: said.unavailable });
  }
}
