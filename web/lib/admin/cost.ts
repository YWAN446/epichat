/**
 * What EpiChat's model calls cost, for the researcher page: this month against the budget, by day, by kind and by
 * conversation. Amounts and counts only: no message text, titles or addresses.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiCall } from "@/lib/db/turns";
import type { ModelId } from "@/lib/enums";
import { MODEL_PROFILES, WEB_SEARCH_USD, isModelId } from "@/lib/models";
import { easternDay } from "@/lib/time";

const PAGE = 1000;
const ID_CHUNK = 100;
/** turns.cost_usd keeps six decimals; a real repair call costs thousands of times this. */
const ROUNDING_USD = 1e-6;

/** One row of usage_daily: what one account used on one Eastern-time day. The monthly budget is checked against these. */
export type UsageDay = { userId: string; day: string; turns: number; costUsd: number };
/** One finished turn, with its model calls. */
export type TurnCost = { id: string; conversationId: string; userId: string | null; startedAt: string; model: string | null; costUsd: number; apiCalls: ApiCall[] };

/** Dollars by what was paid for. `other` is what a turn cost beyond its own model calls: the simulation service's repair calls. */
export type CostKinds = { input: number; output: number; cacheRead: number; cacheWrite: number; webSearch: number; other: number };

export type ConversationCost = {
  /** The first eight characters of the conversation's id. */
  id: string;
  /** The Eastern-time day of its latest turn this month. */
  day: string;
  researcher: boolean;
  turns: number;
  modelCalls: number;
  webSearches: number;
  costUsd: number;
};

export type CostSummary = {
  /** "2026-12" */
  month: string;
  budgetUsd: number;
  /** What the budget is checked against: every account's recorded cost since the first of the month. */
  spentUsd: number;
  leftUsd: number;
  /** Turns counted this month, the ones that failed included. */
  turns: number;
  researcherUsd: number;
  participantUsd: number;
  previous: { month: string; spentUsd: number; turns: number } | null;
  days: { day: string; turns: number; accounts: number; costUsd: number }[];
  /** Of the month's finished turns. */
  kinds: CostKinds;
  /** Newest first. */
  conversations: ConversationCost[];
  perConversation: { n: number; medianUsd: number; meanUsd: number; maxUsd: number };
};

/** The first day of the month before the one that starts on `monthStart` ("2026-01-01" gives "2025-12-01"). */
export function previousMonthStart(monthStart: string): string {
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7));
  return month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, "0")}-01`;
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

/** A turn's cost by kind, its calls priced at the turn's model (the configured one when the turn names none it knows). */
function kindsOf(turn: TurnCost, fallbackModel: ModelId): CostKinds {
  const p = MODEL_PROFILES[turn.model !== null && isModelId(turn.model) ? turn.model : fallbackModel];
  const kinds: CostKinds = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, webSearch: 0, other: 0 };
  for (const call of turn.apiCalls) {
    const hour = call.cache_write_1h_tokens ?? 0;
    kinds.input += (call.input_tokens * p.inputPerMTok) / 1e6;
    kinds.output += (call.output_tokens * p.outputPerMTok) / 1e6;
    kinds.cacheRead += (call.cache_read_tokens * p.cacheReadPerMTok) / 1e6;
    kinds.cacheWrite += ((call.cache_write_tokens - hour) * p.cacheWritePerMTok + hour * p.cacheWrite1hPerMTok) / 1e6;
    kinds.webSearch += (call.web_searches ?? 0) * WEB_SEARCH_USD;
  }
  // The stored cost is rounded to a millionth of a dollar, so a remainder that small is rounding, not a repair (review, 2026-12-11).
  const rest = turn.costUsd - (kinds.input + kinds.output + kinds.cacheRead + kinds.cacheWrite + kinds.webSearch);
  kinds.other = rest > ROUNDING_USD ? rest : 0;
  return kinds;
}

/**
 * The month that starts on `monthStart` (Eastern time). `days` may reach back into the month before, which is then
 * summed as `previous`; `turns` outside the month are left out.
 */
export function summarizeCost(
  days: UsageDay[],
  turns: TurnCost[],
  options: { monthStart: string; budgetUsd: number; model: ModelId; researcherIds?: ReadonlySet<string> },
): CostSummary {
  const { monthStart, budgetUsd, model } = options;
  const researchers = options.researcherIds ?? new Set<string>();
  const current = days.filter((row) => row.day >= monthStart);
  const before = days.filter((row) => row.day < monthStart && row.day >= previousMonthStart(monthStart));
  const spentUsd = sum(current.map((row) => row.costUsd));
  const researcherUsd = sum(current.filter((row) => researchers.has(row.userId)).map((row) => row.costUsd));

  const byDay = new Map<string, { turns: number; accounts: Set<string>; costUsd: number }>();
  for (const row of current) {
    const day = byDay.get(row.day) ?? { turns: 0, accounts: new Set<string>(), costUsd: 0 };
    day.turns += row.turns;
    day.costUsd += row.costUsd;
    if (row.turns > 0 || row.costUsd > 0) day.accounts.add(row.userId);
    byDay.set(row.day, day);
  }

  const kinds: CostKinds = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, webSearch: 0, other: 0 };
  const byConversation = new Map<string, ConversationCost & { latest: string }>();
  for (const turn of turns) {
    const day = easternDay(new Date(turn.startedAt));
    if (day < monthStart) continue;
    const own = kindsOf(turn, model);
    for (const key of Object.keys(kinds) as (keyof CostKinds)[]) kinds[key] += own[key];
    const row = byConversation.get(turn.conversationId) ?? {
      id: turn.conversationId.slice(0, 8), day, latest: turn.startedAt, researcher: turn.userId !== null && researchers.has(turn.userId), turns: 0, modelCalls: 0, webSearches: 0, costUsd: 0,
    };
    row.turns += 1;
    row.modelCalls += turn.apiCalls.length;
    row.webSearches += sum(turn.apiCalls.map((call) => call.web_searches ?? 0));
    row.costUsd += turn.costUsd;
    if (turn.startedAt >= row.latest) {
      row.latest = turn.startedAt;
      row.day = day;
    }
    byConversation.set(turn.conversationId, row);
  }
  const conversations = [...byConversation.values()]
    .sort((a, b) => (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0))
    .map((row) => ({ id: row.id, day: row.day, researcher: row.researcher, turns: row.turns, modelCalls: row.modelCalls, webSearches: row.webSearches, costUsd: row.costUsd }));
  const costs = conversations.map((row) => row.costUsd).sort((a, b) => a - b);
  const middle = Math.floor(costs.length / 2);
  const medianUsd = costs.length === 0 ? 0 : costs.length % 2 === 1 ? costs[middle] : (costs[middle - 1] + costs[middle]) / 2;

  return {
    month: monthStart.slice(0, 7),
    budgetUsd,
    spentUsd,
    leftUsd: Math.max(0, budgetUsd - spentUsd),
    turns: sum(current.map((row) => row.turns)),
    researcherUsd,
    participantUsd: spentUsd - researcherUsd,
    previous: before.length > 0 ? { month: previousMonthStart(monthStart).slice(0, 7), spentUsd: sum(before.map((row) => row.costUsd)), turns: sum(before.map((row) => row.turns)) } : null,
    days: [...byDay.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, row]) => ({ day, turns: row.turns, accounts: row.accounts.size, costUsd: row.costUsd })),
    kinds,
    conversations,
    perConversation: { n: costs.length, medianUsd, meanUsd: costs.length === 0 ? 0 : sum(costs) / costs.length, maxUsd: costs.length === 0 ? 0 : costs[costs.length - 1] },
  };
}

/**
 * Every page of a read, a thousand rows at a time until an empty one (the server may cap a page below what was asked for).
 * A row stored between two pages shifts the ones after it, so a row can come twice: each key is kept once.
 */
async function pages<Row>(what: string, key: (row: Row) => string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const rows = new Map<string, Row>();
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`${what} read failed: ${error.message}`);
    const batch = (data ?? []) as Row[];
    for (const row of batch) rows.set(key(row), row);
    if (batch.length === 0) return [...rows.values()];
    from += batch.length;
  }
}

/** usage_daily from `sinceDay` (YYYY-MM-DD) on, every account. */
export async function loadUsageDays(admin: SupabaseClient, sinceDay: string): Promise<UsageDay[]> {
  type Row = { user_id: string; day: string; turns: number; cost_usd: number | string };
  const rows = await pages<Row>("usage_daily", (row) => `${row.day} ${row.user_id}`, (from, to) =>
    admin.from("usage_daily").select("user_id, day, turns, cost_usd").gte("day", sinceDay).order("day").order("user_id").range(from, to),
  );
  return rows.map((row) => ({ userId: row.user_id, day: row.day, turns: row.turns, costUsd: Number(row.cost_usd) }));
}

/**
 * The turns started since `monthStart`, with the account each conversation belongs to. The read starts at midnight UTC,
 * which is before the Eastern-time month begins; summarizeCost leaves out the few hours before it.
 */
export async function loadTurnCosts(admin: SupabaseClient, monthStart: string): Promise<TurnCost[]> {
  type Row = { id: string; conversation_id: string; started_at: string; model: string | null; cost_usd: number | string; api_calls: ApiCall[] | null };
  const rows = await pages<Row>("turns", (row) => row.id, (from, to) =>
    admin.from("turns").select("id, conversation_id, started_at, model, cost_usd, api_calls").gte("started_at", `${monthStart}T00:00:00Z`).order("started_at").order("id").range(from, to),
  );
  const ids = [...new Set(rows.map((row) => row.conversation_id))];
  const owner = new Map<string, string>();
  for (let at = 0; at < ids.length; at += ID_CHUNK) {
    const { data, error } = await admin.from("conversations").select("id, user_id").in("id", ids.slice(at, at + ID_CHUNK));
    if (error) throw new Error(`conversations read failed: ${error.message}`);
    for (const row of (data ?? []) as { id: string; user_id: string }[]) owner.set(row.id, row.user_id);
  }
  return rows.map((row) => ({
    id: row.id,
    conversationId: row.conversation_id,
    userId: owner.get(row.conversation_id) ?? null,
    startedAt: row.started_at,
    model: row.model,
    costUsd: Number(row.cost_usd),
    apiCalls: Array.isArray(row.api_calls) ? row.api_calls : [],
  }));
}
