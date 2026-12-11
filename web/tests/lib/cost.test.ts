import type { SupabaseClient } from "@supabase/supabase-js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CONVERSATIONS_SHOWN, CostTable, usd } from "@/components/admin/CostTable";
import { loadTurnCosts, loadUsageDays, previousMonthStart, summarizeCost, type TurnCost, type UsageDay } from "@/lib/admin/cost";
import type { ApiCall } from "@/lib/db/turns";

const day = (userId: string, date: string, turns: number, costUsd: number): UsageDay => ({ userId, day: date, turns, costUsd });
const call = (parts: Partial<ApiCall> = {}): ApiCall => ({ model: "claude-opus-5-5", input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, stop_reason: "end_turn", latency_ms: 1, served_by: "claude-opus-5-5", ...parts });
let turnSeq = 0;
const turn = (conversationId: string, startedAt: string, costUsd: number, apiCalls: ApiCall[] = [call()], userId: string | null = "p", model: string | null = "claude-opus-5-5"): TurnCost => ({ id: `t${(turnSeq += 1)}`, conversationId, userId, startedAt, model, costUsd, apiCalls });
const OPTIONS = { monthStart: "2026-12-01", budgetUsd: 50, model: "claude-opus-5-5" as const, researcherIds: new Set(["r"]) };

describe("the cost of the model calls for researchers", () => {
  it("sums the month the budget is checked against, apart from the month before", () => {
    const s = summarizeCost(
      [day("r", "2026-10-30", 9, 9), day("p", "2026-11-03", 4, 1.5), day("r", "2026-11-30", 2, 0.5), day("r", "2026-12-01", 3, 2), day("p", "2026-12-01", 2, 1), day("r", "2026-12-04", 5, 4.25), day("q", "2026-12-04", 1, 0)],
      [],
      OPTIONS,
    );
    expect(s).toMatchObject({ month: "2026-12", budgetUsd: 50, spentUsd: 7.25, leftUsd: 42.75, turns: 11, researcherUsd: 6.25, participantUsd: 1 });
    expect(s.previous).toEqual({ month: "2026-11", spentUsd: 2, turns: 6 }); // October is left out
    expect(s.days).toEqual([{ day: "2026-12-04", turns: 6, accounts: 2, costUsd: 4.25 }, { day: "2026-12-01", turns: 5, accounts: 2, costUsd: 3 }]);
    expect(summarizeCost([day("p", "2026-12-02", 1, 60)], [], OPTIONS)).toMatchObject({ spentUsd: 60, leftUsd: 0, previous: null });
    expect(previousMonthStart("2026-01-01")).toBe("2025-12-01");
    expect(previousMonthStart("2026-12-01")).toBe("2026-11-01");
  });

  it("splits what the turns cost by kind, at the turn's model, with the rest as repairs", () => {
    const calls = [
      call({ input_tokens: 1_000_000, output_tokens: 100_000, cache_read_tokens: 2_000_000, cache_write_tokens: 500_000, cache_write_1h_tokens: 200_000, web_searches: 3 }),
      call({ output_tokens: 50_000 }),
    ];
    const s = summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 12, calls)], OPTIONS);
    expect(s.kinds.input).toBeCloseTo(4, 9);
    expect(s.kinds.output).toBeCloseTo(3, 9);
    expect(s.kinds.cacheRead).toBeCloseTo(0.4, 9);
    expect(s.kinds.cacheWrite).toBeCloseTo(0.3 * 5 + 0.2 * 8, 9);
    expect(s.kinds.webSearch).toBeCloseTo(0.03, 9);
    expect(s.kinds.other).toBeCloseTo(12 - (4 + 3 + 0.4 + 3.1 + 0.03), 9);
    // a turn stored at another model is priced at that one; one that names none the table knows, at the configured model
    const sonnet = summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 1, [call({ output_tokens: 100_000 })], "p", "claude-sonnet-5-5")], OPTIONS);
    expect(sonnet.kinds).toMatchObject({ output: 1, other: 0 });
    const unknown = summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 2, [call({ output_tokens: 100_000 })], "p", null)], OPTIONS);
    expect(unknown.kinds.output).toBeCloseTo(2, 9);
    // the stored cost is rounded to six decimals: neither direction of that is a repair (review: "Simulation repairs under $0.01" on a month with none)
    expect(summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 0.999999, [call({ output_tokens: 50_000 })])], OPTIONS).kinds.other).toBe(0);
    const roundedUp = summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 0.002001, [call({ output_tokens: 100, cache_read_tokens: 3 })])], OPTIONS);    // exactly $0.0020006
    expect(roundedUp.kinds.other).toBe(0);
    expect(renderToStaticMarkup(createElement(CostTable, { summary: roundedUp }))).not.toContain("Simulation repairs");
    expect(summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 0.012, [call({ output_tokens: 100 })])], OPTIONS).kinds.other).toBeCloseTo(0.01, 9);       // a repair is far larger
    // a call stored before the one-hour split was priced at the five-minute rate, and is split that way
    expect(summarizeCost([], [turn("c1", "2026-12-05T15:00:00Z", 5, [call({ cache_write_tokens: 1_000_000 })])], OPTIONS).kinds).toMatchObject({ cacheWrite: 5, other: 0 });
  });

  it("lists the month's conversations newest first, by the start of their id, and leaves out turns before the Eastern month", () => {
    const s = summarizeCost(
      [],
      [
        turn("aaaaaaaa-1111", "2026-12-01T03:30:00Z", 9), // still November in Eastern time
        turn("aaaaaaaa-1111", "2026-12-01T05:30:00Z", 0.25, [call(), call({ web_searches: 2 })]),
        turn("bbbbbbbb-2222", "2026-12-03T15:00:00Z", 0.5, [call()], "r"),
        turn("aaaaaaaa-1111", "2026-12-04T02:00:00Z", 0.5, [call()]), // the evening of the 3rd in Eastern time, after b's turn
        turn("cccccccc-3333", "2026-12-02T12:00:00Z", 1, [], null),
      ],
      OPTIONS,
    );
    expect(s.conversations).toEqual([
      { id: "aaaaaaaa", day: "2026-12-03", researcher: false, turns: 2, modelCalls: 3, webSearches: 2, costUsd: 0.75 },
      { id: "bbbbbbbb", day: "2026-12-03", researcher: true, turns: 1, modelCalls: 1, webSearches: 0, costUsd: 0.5 },
      { id: "cccccccc", day: "2026-12-02", researcher: false, turns: 1, modelCalls: 0, webSearches: 0, costUsd: 1 },
    ]);
    expect(s.perConversation).toEqual({ n: 3, medianUsd: 0.75, meanUsd: 0.75, maxUsd: 1 });
    expect(summarizeCost([], [turn("a", "2026-12-02T12:00:00Z", 1), turn("b", "2026-12-02T13:00:00Z", 2)], OPTIONS).perConversation).toEqual({ n: 2, medianUsd: 1.5, meanUsd: 1.5, maxUsd: 2 });
    expect(summarizeCost([], [], OPTIONS)).toMatchObject({ spentUsd: 0, turns: 0, days: [], conversations: [], perConversation: { n: 0, medianUsd: 0, meanUsd: 0, maxUsd: 0 } });
  });

  it("reads usage and turns in pages until an empty one, and the account of each conversation", async () => {
    const seen: Record<string, unknown[]> = {};
    const table = (name: string, pages: Record<number, unknown[]>, inRows?: (ids: string[]) => unknown[]) => {
      const builder: Record<string, unknown> = {};
      const note = (key: string) => (...args: unknown[]) => { (seen[`${name}.${key}`] ??= []).push(args); return builder; };
      for (const key of ["select", "gte", "order"]) builder[key] = note(key);
      builder.range = async (from: number, to: number) => { expect(to).toBe(from + 999); return { data: pages[from] ?? [], error: null }; };
      builder.in = async (column: string, ids: string[]) => { expect(column).toBe("id"); (seen[`${name}.in`] ??= []).push(ids.length); return { data: inRows ? inRows(ids) : [], error: null }; };
      return builder;
    };
    // the second page repeats the first page's last row, as when a row is stored between the two reads: it is kept once
    const usage = table("usage_daily", { 0: Array.from({ length: 1000 }, (_, i) => ({ user_id: `u${i}`, day: "2026-11-02", turns: 1, cost_usd: "0.125000" })), 1000: [{ user_id: "u999", day: "2026-11-02", turns: 1, cost_usd: "0.125000" }, { user_id: "x", day: "2026-12-01", turns: 2, cost_usd: 0.5 }] });
    const turnRows = Array.from({ length: 250 }, (_, i) => ({ id: `t${i}`, conversation_id: `c${i}`, started_at: "2026-12-02T12:00:00Z", model: "claude-opus-5-5", cost_usd: "0.100000", api_calls: i === 0 ? null : [call()] }));
    const turns = table("turns", { 0: turnRows, 250: [turnRows[249]] });
    const conversations = table("conversations", {}, (ids) => ids.filter((id) => id !== "c1").map((id) => ({ id, user_id: `owner-${id}` })));
    const admin = { from: (name: string) => ({ usage_daily: usage, turns, conversations })[name] } as unknown as SupabaseClient;

    const days = await loadUsageDays(admin, "2026-11-01");
    expect(days).toHaveLength(1001);
    expect(days[0]).toEqual({ userId: "u0", day: "2026-11-02", turns: 1, costUsd: 0.125 });
    expect(days[1000]).toEqual({ userId: "x", day: "2026-12-01", turns: 2, costUsd: 0.5 });
    expect(seen["usage_daily.select"]).toEqual([["user_id, day, turns, cost_usd"], ["user_id, day, turns, cost_usd"], ["user_id, day, turns, cost_usd"]]);
    expect(seen["usage_daily.gte"]![0]).toEqual(["day", "2026-11-01"]);
    expect(seen["usage_daily.order"]!.slice(0, 2)).toEqual([["day"], ["user_id"]]); // the paging rests on a fixed order

    const costs = await loadTurnCosts(admin, "2026-12-01");
    expect(costs).toHaveLength(250);
    expect(costs[0]).toEqual({ id: "t0", conversationId: "c0", userId: "owner-c0", startedAt: "2026-12-02T12:00:00Z", model: "claude-opus-5-5", costUsd: 0.1, apiCalls: [] });
    expect(costs[1].userId).toBeNull(); // a conversation that is gone
    expect(seen["turns.select"]![0]).toEqual(["id, conversation_id, started_at, model, cost_usd, api_calls"]); // no message text
    expect(seen["turns.gte"]![0]).toEqual(["started_at", "2026-12-01T00:00:00Z"]);
    expect(seen["turns.order"]!.slice(0, 2)).toEqual([["started_at"], ["id"]]);
    expect(seen["conversations.select"]![0]).toEqual(["id, user_id"]); // no titles
    expect(seen["conversations.in"]).toEqual([100, 100, 50]);
  });

  it("fails loudly when a read fails", async () => {
    const builder: Record<string, unknown> = {};
    for (const key of ["select", "gte", "order"]) builder[key] = () => builder;
    builder.range = async () => ({ data: null, error: { message: "boom" } });
    await expect(loadUsageDays({ from: () => builder } as unknown as SupabaseClient, "2026-11-01")).rejects.toThrow("usage_daily read failed: boom");
    await expect(loadTurnCosts({ from: () => builder } as unknown as SupabaseClient, "2026-12-01")).rejects.toThrow("turns read failed: boom");
  });

  it("shows the totals, what it went to, the days and the conversations", () => {
    const calls = [call({ output_tokens: 100_000, cache_write_tokens: 100_000, cache_write_1h_tokens: 100_000, cache_read_tokens: 1_000_000, web_searches: 1 })];
    const summary = summarizeCost(
      [day("p", "2026-11-20", 3, 6.2), day("r", "2026-12-04", 5, 2.57), day("p", "2026-12-04", 1, 0.444)],
      [turn("aaaaaaaa-1111", "2026-12-04T15:00:00Z", 3.014, calls, "r")],
      OPTIONS,
    );
    const html = renderToStaticMarkup(createElement(CostTable, { summary }));
    for (const piece of ["Spent", "$3.01", "Budget", "$50.00", "Left", "$46.99", "Researcher accounts", "$2.57", "Participants", "$0.44", "Month before (2026-11)", "$6.20, 3 turns"]) expect(html).toContain(piece);
    for (const piece of ["What it went to", "Writing to the prompt cache", "$0.80 (27%)", "Output", "$2.00 (66%)", "Reading from the prompt cache", "$0.20 (7%)", "Web searches", "$0.01 (0%)"]) expect(html).toContain(piece);
    expect(html).not.toContain("Input not cached"); // nothing was paid for it
    for (const piece of ["By day", "2026-12-04", "By conversation", "1 this month: median $3.01, mean $3.01, highest $3.01.", "aaaaaaaa", "researcher", "Model calls", "Web searches"]) expect(html).toContain(piece);
    expect(html).not.toContain("aaaaaaaa-1111");
    expect(html).not.toMatch(/role="status"|email|user_text|title/);
  });

  it("says when the budget is nearly or fully used, and lists the latest conversations only", () => {
    const render = (spent: number, budgetUsd = 50) => renderToStaticMarkup(createElement(CostTable, { summary: summarizeCost([day("p", "2026-12-04", 1, spent)], [], { ...OPTIONS, budgetUsd }) }));
    expect(render(39.9)).not.toContain('role="status"');
    expect(render(41)).toContain("82% of the monthly budget is used. When it is used up, EpiChat closes to everyone until the 1st.");
    expect(render(50)).toContain("The monthly budget is used up: EpiChat is closed to everyone until the 1st, or until the budget (MONTHLY_BUDGET_USD) is raised.");
    expect(render(5, 0)).not.toContain('role="status"');
    expect(render(0)).toContain("No finished turns this month.");
    expect(render(0)).toContain("No conversations this month.");

    const many = Array.from({ length: CONVERSATIONS_SHOWN + 5 }, (_, i) => turn(`${String(i).padStart(8, "0")}-x`, `2026-12-${String(2 + (i % 20)).padStart(2, "0")}T12:00:${String(i).padStart(2, "0")}Z`, 0.1));
    const html = renderToStaticMarkup(createElement(CostTable, { summary: summarizeCost([], many, OPTIONS) }));
    expect(html).toContain(`${CONVERSATIONS_SHOWN + 5} this month: median $0.10, mean $0.10, highest $0.10. The latest ${CONVERSATIONS_SHOWN} are listed.`);
    expect(html.match(/<tr/g)).toHaveLength(1 + 1 + CONVERSATIONS_SHOWN); // the two header rows (no days) and the listed conversations
    expect(usd(0.004)).toBe("under $0.01");
    expect(usd(0)).toBe("$0.00");
  });
});
