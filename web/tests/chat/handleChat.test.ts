import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ChatStreamEvent } from "@/lib/chat/events";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TIME_LIMIT } from "@/lib/chat/runTurn";
import { handleChat, type ChatDeps } from "@/lib/chat/handleChat";
import { en } from "@/lib/i18n/catalogue/en";
import type { ReportStore } from "@/lib/db/reports";
import { firstUserMessage, languageBlock, systemBlocks } from "@/lib/chat/prompt";
import { loadSettings } from "@/lib/config";
import type { ConversationRow, ConversationStore } from "@/lib/db/conversations";
import type { MemoryStore } from "@/lib/db/memories";
import type { MessageStore } from "@/lib/db/messages";
import { aboutBlock, type Memory } from "@/lib/profile/about";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import type { ProfileStore } from "@/lib/profiles";
import type { PreviousRun, RunInsert, RunStore } from "@/lib/db/runs";
import { scenarioFromRow, type ScenarioStore } from "@/lib/db/scenarios";
import { NO_DISEASE_NOTE } from "@/lib/tools/configureSimulation";
import type { FinishTurnPayload, TurnStore } from "@/lib/db/turns";
import type { SimClient, SimResult } from "@/lib/sim/client";
import { emptyScenario, type RunPayload, type Scenario } from "@/lib/tools/types";
import type { TurnReservation, UsageDelta, UsageStore } from "@/lib/usage";
import { makeDeps, params } from "../tools/helpers";
import { fakeClient, fetchResult, message, searchError, searchResult, serverSearch, textBlock, toolUse, type Step } from "./helpers";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES, type Locale } from "@/lib/i18n/locales";

const USER = { id: "11111111-1111-1111-1111-111111111111" };
const CONVERSATION = "33333333-3333-4333-8333-333333333333";
const SESSION = "44444444-4444-4444-8444-444444444444";
const TURN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const HISTORY: Anthropic.Beta.BetaMessageParam[] = [
  { role: "user", content: "Today's date: 2026-10-04.\n\nModel measles in Kenya" },
  { role: "assistant", content: [{ type: "text", text: "Configured." }] },
];
const STATS = { peak_infections: 9, peak_day: 40, total_infected: 400, total_deaths: 1, n_agents: 10000, sim_days: 365 };
const SUCCESS: SimResult = {
  ok: true, effective_params: params({}), population: 10000, stats: STATS, stats_agents: STATS, series: { day: [0, 1], n_infected: [1, 2] },
  pop_scale: 1, repairs: [], attempts: 1, duration_ms: 6800, cold_start: false, starsim_version: "3.3.2",
};
const HELLO = { text: "Model measles in Kenya" };
const ANSWER = message([textBlock("Sure.\n\n```next\nConfigure measles\nFetch Kenya data\n```")]);
const CONFIGURE = message([toolUse("tu_1", "configure_simulation", { disease: "measles", model: "sir", r0: 12 })], "tool_use");
const RUN = message([toolUse("tu_2", "run_simulation", {})], "tool_use");
const COMPLETE: ProfileFields = { ...EMPTY_PROFILE, role: "policy_maker", experience: "some", goals: ["deciding"], completedAt: "2026-10-09T10:00:00Z" };
const REMEMBERED: Memory = { id: "m1", kind: "situation", text: "Works at a county health office", source: "agent", createdAt: "2026-10-08T10:00:00Z" };
const REMEMBER = (input: Record<string, unknown>) => message([toolUse("tu_m", "remember", input)], "tool_use");

function clock() {
  let t = Date.parse("2026-10-05T16:00:00Z");
  return () => new Date((t += 1000));
}

function configured(): Scenario {
  return { ...emptyScenario(), id: "s1", params: params({ n_agents: 10000 }), disease: "measles", stage: "configure", stageReached: "configure" };
}

type Over = {
  reservation?: TurnReservation; conversation?: ConversationRow | null; history?: Anthropic.Beta.BetaMessageParam[]; scenario?: Scenario | null;
  texts?: string[]; finishError?: Error; runError?: Error; loadError?: Error; simulate?: SimResult | Error;
  profile?: ProfileFields; profileError?: Error; memories?: Memory[]; memoryCount?: number; evicted?: boolean; memoryAddError?: Error; previous?: PreviousRun | null;
};

function setup(script: Step[], over: Over = {}, env: Record<string, string> = {}) {
  const { client, requests, requestOptions } = fakeClient(script);
  const calls = {
    reservations: [] as unknown[][], records: [] as [string, string, UsageDelta][], created: [] as [string, string][],
    gets: [] as [string, string][], finished: [] as FinishTurnPayload[], runs: [] as RunInsert[], simulated: [] as { popScale: number; contextText: string }[],
    memoriesAdded: [] as [string, string, string, string, string | null][], deactivated: [] as [string, string][], removed: [] as [string, string][],
  };
  const usage: UsageStore = {
    async reserveTurn(userId, day, monthStart, limits) { calls.reservations.push([userId, day, monthStart, limits]); return over.reservation ?? "ok"; },
    async record(userId, day, delta) { calls.records.push([userId, day, delta]); },
  };
  const conversations: ConversationStore = {
    async create(userId, title) { calls.created.push([userId, title]); return CONVERSATION; },
    async get(id, userId) {
      if (over.loadError) throw over.loadError;
      calls.gets.push([id, userId]);
      return over.conversation === undefined ? { id, title: "T", activeScenarioId: over.scenario ? "s1" : null } : over.conversation;
    },
    async softDelete(id, userId) { calls.removed.push([id, userId]); return true; },
  };
  const messages: MessageStore = { async list() { return over.history ?? []; } };
  const scenarios: ScenarioStore = { async get() { return over.scenario ?? null; } };
  const turns: TurnStore = {
    async finishTurn(payload) { if (over.finishError) throw over.finishError; calls.finished.push(structuredClone(payload)); return "s1"; },
    async userTexts() { return over.texts ?? []; },
    async requestStop() {},
    async stopRequested() { return false; },
    async listForReplay() { return []; },
    async lastRecap() { return []; },
  };
  const runs: RunStore = { async insert(run) { if (over.runError) throw over.runError; calls.runs.push(run); return "run-1"; }, async listForReport() { return []; }, async seriesFor() { return new Map(); }, async latest() { return over.previous ?? null; } };
  const reports: ReportStore = { async insert() { return "rep-1"; }, async count() { return 0; }, async get() { return null; }, async latest() { return null; } };
  const sim: SimClient = {
    async simulate(_params, popScale, contextText) {
      calls.simulated.push({ popScale, contextText });
      if (over.simulate instanceof Error) throw over.simulate;
      return over.simulate ?? SUCCESS;
    },
    async demographicsFallback() { return null; },
    async export() { return { ok: false, status: 0, kind: "unavailable", detail: "no export in tests" }; },
    async script() { return { ok: false, status: 0, kind: "unavailable", detail: "no script in tests" }; },
  };
  const profiles: ProfileStore = {
    async get() {
      if (over.profileError) throw over.profileError;
      return { userId: USER.id, email: "student@emory.edu", participantType: "graduate_student", termsVersion: "2026-12-14", termsAgreedAt: "2026-12-14T00:00:00Z", studyChoice: "joined", studyChoiceAt: "2026-12-14T00:00:00Z", consentVersion: "2026-10-10", consentedAt: "2026-10-10T00:00:00Z", tutorialSeenAt: null, fields: over.profile ?? EMPTY_PROFILE };
    },
    async recordFirstSteps() {},
    async touch() {},
    async saveProfile() { return { first: false }; },
    async patchProfile() {},
    async markTutorialSeen() {},
  };
  const memories: MemoryStore = {
    async list() { return over.memories ?? []; },
    async add(userId, kind, text, source, conversationId) {
      if (over.memoryAddError) throw over.memoryAddError;
      calls.memoriesAdded.push([userId, kind, text, source, conversationId]);
      return "m-new";
    },
    async update() { return true; },
    async deactivate(userId, id) { calls.deactivated.push([userId, id]); return true; },
    async deactivateAll() { return 0; },
    async countActive() { return over.memoryCount ?? 0; },
    async evictOldestAgent() { return over.evicted ?? true; },
  };
  const deps: ChatDeps = {
    settings: loadSettings(env), client, usage, conversations, messages, scenarios, turns, runs, reports, sim, profiles, memories,
    adapters: makeDeps().adapters, now: clock(), newId: () => TURN, locale: "en", offered: ["en"],
  };
  const emitted: ChatStreamEvent[] = [];
  /** The stream's first event (the turn's id and its conversation's), kept apart from what follows. */
  const starts: ChatStreamEvent[] = [];
  const run = (body: unknown, signal?: AbortSignal) =>
    handleChat(deps, USER, typeof body === "string" ? body : JSON.stringify(body), (event) => (event.type === "start" ? starts : emitted).push(event), signal);
  return { run, deps, emitted, starts, requests, requestOptions, ...calls };
}

afterEach(() => vi.restoreAllMocks());

describe("handleChat", () => {
  it("puts the About block on a conversation's first message only, and keeps the typed text as the turn's user_text", async () => {
    const first = setup([{ message: ANSWER }], { profile: COMPLETE, memories: [REMEMBERED] });
    await first.run({ ...HELLO, sessionId: SESSION });
    expect(first.requests[0].messages).toEqual([{ role: "user", content: firstUserMessage("2026-10-05", HELLO.text, aboutBlock(COMPLETE, [REMEMBERED])) }]);
    expect(String((first.requests[0].messages as { content: string }[])[0].content)).toContain("- Remembered: Works at a county health office (situation)");
    expect(first.finished[0].turn.user_text).toBe(HELLO.text);
    const resumed = setup([{ message: ANSWER }], { profile: COMPLETE, memories: [REMEMBERED], history: HISTORY });
    await resumed.run({ conversationId: CONVERSATION, sessionId: SESSION, text: "Run it" });
    expect((resumed.requests[0].messages as unknown[]).at(-1)).toEqual({ role: "user", content: "Run it" });
  });

  it("does not give the assistant the profile's institution or organization (2026-12-15)", async () => {
    const { run, requests } = setup([{ message: ANSWER }], { profile: { ...COMPLETE, affiliation: "Zebra Institute of Health" }, memories: [REMEMBERED] });
    await run({ ...HELLO, sessionId: SESSION });
    expect(String((requests[0].messages as { content: string }[])[0].content)).toContain("About this participant");
    expect(JSON.stringify(requests)).not.toMatch(/Zebra|affiliation/i);
  });

  it("withholds remember and the Remembered line when memory is off", async () => {
    const { run, requests } = setup([{ message: ANSWER }], { profile: { ...COMPLETE, memoryEnabled: false }, memories: [REMEMBERED] });
    await run({ ...HELLO, sessionId: SESSION });
    expect((requests[0].tools as { name: string }[]).map((t) => t.name)).not.toContain("remember");
    const content = String((requests[0].messages as { content: string }[])[0].content);
    expect(content).toContain("About this participant");
    expect(content).not.toContain("Remembered");
  });

  it("stores an agent memory from a remember call, deactivating the one it replaces by text, and logs memory_added", async () => {
    const script = [{ message: REMEMBER({ kind: "preference", text: "Prefers tables", replaces: "works at a county health office" }) }, { message: ANSWER }];
    const { run, finished, memoriesAdded, deactivated, requests } = setup(script, { profile: COMPLETE, memories: [REMEMBERED] });
    await run({ ...HELLO, sessionId: SESSION });
    expect(memoriesAdded).toEqual([[USER.id, "preference", "Prefers tables", "agent", CONVERSATION]]);
    expect(deactivated).toEqual([[USER.id, "m1"]]);
    expect((requests[1].messages as { content: { content: string }[] }[]).at(-1)?.content[0].content).toBe("Remembered: Prefers tables");
    expect(finished[0].step_events.find((e) => e.kind === "memory_added")).toMatchObject({ tool: "remember", meta: { memory_id: "m-new", kind: "preference", replaced: true } });
    const unknown = setup([{ message: REMEMBER({ kind: "preference", text: "Prefers tables", replaces: "Likes charts" }) }, { message: ANSWER }], { profile: COMPLETE, memories: [REMEMBERED] });
    await unknown.run({ ...HELLO, sessionId: SESSION });
    expect(unknown.memoriesAdded).toEqual([]);
    expect((unknown.requests[1].messages as { content: { content: string }[] }[]).at(-1)?.content[0].content).toBe("MEMORY NOT FOUND: no such memory to replace.");
  });

  it("keeps the replaced memory when the new one cannot be stored", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const script = [{ message: REMEMBER({ kind: "preference", text: "Prefers tables", replaces: "Works at a county health office" }) }, { message: ANSWER }];
    const { run, deactivated, memoriesAdded, requests } = setup(script, { profile: COMPLETE, memories: [REMEMBERED], memoryAddError: new Error("down") });
    await run({ ...HELLO, sessionId: SESSION });
    expect(memoriesAdded).toEqual([]);
    expect(deactivated).toEqual([]);
    expect((requests[1].messages as { content: { content: string }[] }[]).at(-1)?.content[0].content).toBe("This tool failed. Tell the user this part is temporarily unavailable.");
    logged.mockRestore();
  });

  it("matches replaces with the (kind) suffix the About block shows", async () => {
    const script = [{ message: REMEMBER({ kind: "situation", text: "Works at the state office", replaces: "Works at a county health office (situation)" }) }, { message: ANSWER }];
    const { run, deactivated, memoriesAdded } = setup(script, { profile: COMPLETE, memories: [REMEMBERED] });
    await run({ ...HELLO, sessionId: SESSION });
    expect(deactivated).toEqual([[USER.id, "m1"]]);
    expect(memoriesAdded).toHaveLength(1);
  });

  it("answers MEMORY FULL at the cap when every memory is the participant's own, and evicts the oldest agent memory otherwise", async () => {
    const script = () => [{ message: REMEMBER({ kind: "preference", text: "Prefers tables" }) }, { message: ANSWER }];
    const full = setup(script(), { profile: COMPLETE, memoryCount: 30, evicted: false });
    await full.run({ ...HELLO, sessionId: SESSION });
    expect(full.memoriesAdded).toEqual([]);
    expect((full.requests[1].messages as { content: { content: string }[] }[]).at(-1)?.content[0].content).toBe("MEMORY FULL: ask the participant to tidy their memory list.");
    expect(full.finished[0].step_events.some((e) => e.kind === "memory_added")).toBe(false);
    const evicting = setup(script(), { profile: COMPLETE, memoryCount: 30, evicted: true });
    await evicting.run({ ...HELLO, sessionId: SESSION });
    expect(evicting.memoriesAdded).toHaveLength(1);
  });

  it("answers without a block or the remember tool when the profile cannot be read", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, requests, emitted } = setup([{ message: ANSWER }], { profileError: new Error("down") });
    await run({ ...HELLO, sessionId: SESSION });
    expect((requests[0].tools as { name: string }[]).map((t) => t.name)).not.toContain("remember");
    expect(requests[0].messages).toEqual([{ role: "user", content: "Today's date: 2026-10-05.\n\nModel measles in Kenya" }]);
    expect(emitted.at(-1)).toMatchObject({ type: "done" });
    expect(logged).toHaveBeenCalledWith("profile read failed", "down");
    logged.mockRestore();
  });

  it("counts the web searches of a turn in its cost, at $10 per 1,000, and in the day's usage", async () => {
    const searched = message(ANSWER.content, "end_turn", { usage: { ...ANSWER.usage, server_tool_use: { web_search_requests: 3, web_fetch_requests: 0 } } });
    const { run, finished, records } = setup([{ message: searched }]);
    await run({ ...HELLO, sessionId: SESSION });
    expect(finished[0].turn.api_calls[0]).toMatchObject({ web_searches: 3 });
    expect(finished[0].turn.cost_usd).toBeCloseTo(0.0008 + 0.03, 10);
    expect(records[0][2].costUsd).toBeCloseTo(0.0308, 10);
  });

  it("tells the assistant the interface language and the menu the person has in a second block, and says nothing in English with one language", async () => {
    const english = setup([{ message: ANSWER }]);
    await english.run({ ...HELLO, sessionId: SESSION });
    expect(english.requests[0].system).toEqual(systemBlocks("en", ["en"]));
    expect(english.requests[0].system).toHaveLength(1);
    // the menu, on an English page of an account offered more than English
    const offered = setup([{ message: ANSWER }]);
    offered.deps.offered = ["en", "es"];
    await offered.run({ ...HELLO, sessionId: SESSION });
    expect(offered.requests[0].system).toEqual([systemBlocks("en", ["en"])[0], { type: "text", text: languageBlock("en", ["en", "es"]) }]);
    expect(languageBlock("en", ["en", "es"])).toContain("It lists English, Español.");
    const french = setup([{ message: ANSWER }]);
    french.deps.locale = "fr";
    french.deps.offered = ["en", "fr"];
    await french.run({ ...HELLO, sessionId: SESSION });
    const system = french.requests[0].system as { text: string; cache_control?: unknown }[];
    expect(system).toHaveLength(2);
    expect(system[0]).toEqual(systemBlocks("en", ["en"])[0]);
    expect(system[1]).toEqual({ type: "text", text: languageBlock("fr", ["en", "fr"]) });
    expect(system[1].cache_control).toBeUndefined();
    expect(JSON.stringify(french.requests[0].messages)).not.toContain("Interface language");
  });

  it("gives the tools the catalogue of the request's language: on a Spanish page, \"gripe\" in the conversation is influenza", async () => {
    const UNNAMED = message([toolUse("tu_1", "configure_simulation", { model: "sir", r0: 12 })], "tool_use");
    const toolResult = async (locale: "en" | "es") => {
      const turn = setup([{ message: UNNAMED }, { message: message([textBlock("Configurada.")]) }]);
      turn.deps.locale = locale;
      await turn.run({ text: "Modela una ola de gripe en Kenia", sessionId: SESSION });
      return JSON.stringify((turn.requests[1].messages as unknown[]).at(-1));
    };
    expect(await toolResult("es")).not.toContain(NO_DISEASE_NOTE);
    expect(await toolResult("en")).toContain(NO_DISEASE_NOTE);
  });

  it("answers a first message: creates the conversation, dates the first message, streams, stores the turn, and records usage", async () => {
    const { run, emitted, requests, created, finished, records, reservations } = setup([{ message: ANSWER, text: ["Sure.", "\n\n```next\nConfigure measles\nFetch Kenya data\n```"] }]);
    await run({ ...HELLO, sessionId: SESSION });

    expect(reservations).toEqual([[USER.id, "2026-10-05", "2026-10-01", { dailyTurns: 40, monthlyBudgetUsd: 50 }]]);
    expect(created).toEqual([[USER.id, "Model measles in Kenya"]]);
    const userMessage = { role: "user", content: "Today's date: 2026-10-05.\n\nModel measles in Kenya" };
    expect(requests[0].messages).toEqual([userMessage]);
    expect(requests[0].system).toEqual(systemBlocks("en", ["en"]));
    expect((requests[0].tools as { name: string }[]).map((tool) => tool.name)).toEqual([
      "configure_simulation", "lookup_disease", "fetch_demographics", "fetch_health_system", "fetch_vaccination_coverage", "run_simulation", "write_report", "remember", "describe_parameters", "web_search", "web_fetch",
    ]);
    expect(emitted).toEqual([
      { type: "text", delta: "Sure." },
      { type: "text", delta: "\n\n```next\nConfigure measles\nFetch Kenya data\n```" },
      { type: "suggestions", items: ["Configure measles", "Fetch Kenya data"] },
      { type: "done", turnId: TURN, conversationId: CONVERSATION, notice: null },
    ]);

    expect(finished).toHaveLength(1);
    const payload = finished[0];
    expect(payload).toMatchObject({ user_id: USER.id, conversation_id: CONVERSATION, title: "Model measles in Kenya" });
    expect(payload.turn).toMatchObject({
      id: TURN, session_id: SESSION, user_text: "Model measles in Kenya", stop: "end_turn", refusal_category: null, model: "claude-opus-5-5", effort: "medium",
      input_tokens: 100, output_tokens: 20, cache_read_tokens: 0, cache_write_tokens: 0, stage_before: "understand", stage_after: "understand",
    });
    expect(payload.turn.started_at).toBe("2026-10-05T16:00:01.000Z");
    expect(payload.turn.first_token_at).not.toBeNull();
    expect(payload.turn.cost_usd).toBeCloseTo(0.0008, 10);
    expect(payload.turn.api_calls[0]).toMatchObject({ model: "claude-opus-5-5", input_tokens: 100, stop_reason: "end_turn", served_by: "claude-opus-5-5" });
    expect(payload.events.map((e) => e.kind)).toEqual(["text", "suggestions"]);
    expect(payload.events[0]).toMatchObject({ seq: 1, text: "Sure." });
    expect(payload.messages).toEqual([userMessage, { role: "assistant", content: ANSWER.content }]);
    expect(payload.scenario).toMatchObject({ id: null, seq: 1, params: null, stage: "understand", has_run: false });
    expect(payload.step_events.map((e) => e.kind)).toEqual(["conversation_started", "turn"]);
    expect(payload.step_events[0]).toMatchObject({ session_id: SESSION, stage: "understand" });
    expect(payload.step_events[1].meta).toMatchObject({ stop: "end_turn", api_calls: 1, tool_calls: 0 });

    expect(records).toHaveLength(1);
    expect(records[0][0]).toBe(USER.id);
    expect(records[0][1]).toBe("2026-10-05");
    expect(records[0][2]).toMatchObject({ turns: 0, inputTokens: 100, outputTokens: 20 });
    expect(records[0][2].costUsd).toBeCloseTo(0.0008, 10);
  });

  it("continues a conversation: history first, no date line, no title, no conversation_started", async () => {
    const { run, requests, gets, created, finished } = setup([{ message: message([textBlock("Running.")]) }], { history: HISTORY, texts: ["Model measles in Kenya"] });
    await run({ conversationId: CONVERSATION, text: "Run it" });
    expect(gets).toEqual([[CONVERSATION, USER.id]]);
    expect(created).toEqual([]);
    expect(requests[0].messages).toEqual([...HISTORY, { role: "user", content: "Run it" }]);
    expect(finished[0].title).toBeNull();
    expect(finished[0].step_events.map((e) => e.kind)).toEqual(["turn"]);
  });

  it("treats an empty suggestions block as no suggestions", async () => {
    const { run, emitted, finished } = setup([{ message: message([textBlock("Done.\n\n```next\n\n```")]), text: ["Done.\n\n```next\n\n```"] }]);
    await run(HELLO);
    expect(emitted.some((e) => e.type === "suggestions")).toBe(false);
    expect(finished[0].events.map((e) => e.kind)).toEqual(["text"]);
    expect(finished[0].events[0]).toMatchObject({ text: "Done." });
  });

  it("stops before the model on a cap, a bad request, an unknown or deleted conversation, and a store failure", async () => {
    const budget = setup([{ message: ANSWER }], { reservation: "monthly_budget" });
    await budget.run(HELLO);
    expect(budget.emitted).toEqual([{ type: "error", code: "monthly_budget", message: expect.stringMatching(/this month/) }]);
    expect(budget.requests).toEqual([]);
    expect(budget.records).toEqual([]);
    expect(budget.finished).toEqual([]);

    const daily = setup([{ message: ANSWER }], { reservation: "daily_turns" });
    await daily.run(HELLO);
    expect(daily.emitted[0]).toMatchObject({ type: "error", code: "daily_turns", message: expect.stringMatching(/40/) });

    const bad = setup([{ message: ANSWER }]);
    await bad.run("not json");
    expect(bad.emitted[0]).toMatchObject({ type: "error", code: "bad_request" });
    expect(bad.reservations).toEqual([]);

    const gone = setup([{ message: ANSWER }], { conversation: null });
    await gone.run({ conversationId: CONVERSATION, text: "Run it" });
    expect(gone.emitted).toEqual([{ type: "error", code: "conversation_not_found", message: expect.stringMatching(/no longer available/) }]);
    expect(gone.requests).toEqual([]);

    const noReserve = setup([{ message: ANSWER }]);
    noReserve.deps.usage.reserveTurn = async () => { throw new Error("database down"); };
    await noReserve.run(HELLO);
    expect(noReserve.emitted).toEqual([{ type: "error", code: "service_unavailable", message: en.problems.chat.unavailable }]);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const noLoad = setup([{ message: ANSWER }], { loadError: new Error("database down") });
    await noLoad.run({ conversationId: CONVERSATION, text: "Run it" });
    expect(noLoad.emitted).toEqual([{ type: "error", code: "service_unavailable", message: en.problems.chat.unavailable }]);
    expect(noLoad.requests).toEqual([]);
    expect(logged).toHaveBeenCalled();
  });

  it("runs a tool round: the tool events and the stage change stream in order, the scenario is saved, the steps are counted", async () => {
    const { run, emitted, finished } = setup([{ message: CONFIGURE }, { message: message([textBlock("Configured measles.")]), text: ["Configured measles."] }]);
    await run(HELLO);
    expect(emitted.map((e) => e.type)).toEqual(["tool_use", "tool_result", "stage", "text", "done"]);
    expect(emitted[1]).toMatchObject({ type: "tool_result", id: "tu_1", name: "configure_simulation", ok: true, payload: { kind: "config", approx_r0: 12 } });
    expect(emitted[2]).toEqual({ type: "stage", stage: "configure" });

    const payload = finished[0];
    expect(payload.events.map((e) => e.kind)).toEqual(["tool_use", "tool_result", "stage", "text"]);
    expect((payload.events[1] as { payload: { duration_ms?: number } }).payload.duration_ms).toBe(1000);
    expect(payload.messages).toHaveLength(4);
    expect(payload.scenario).toMatchObject({ id: null, seq: 1, disease: "measles", stage: "configure", stage_reached: "configure", has_run: false });
    expect((payload.scenario.params as { run: { n_agents: number } }).run.n_agents).toBeGreaterThan(0);
    expect(payload.turn).toMatchObject({ stage_before: "understand", stage_after: "configure", input_tokens: 200, output_tokens: 40 });
    expect(payload.step_events.map((e) => [e.kind, e.tool, e.stage])).toEqual([
      ["conversation_started", null, "understand"], ["tool_called", "configure_simulation", "understand"], ["stage_reached", null, "configure"], ["turn", null, "configure"],
    ]);
    expect(payload.step_events[1].meta).toEqual({ duration_ms: 1000 });
    expect(payload.step_events[3].meta).toMatchObject({ tool_calls: 1, api_calls: 2 });
  });

  it("records a failed tool as tool_failed and keeps going", async () => {
    const { run, emitted, finished } = setup([{ message: RUN }, { message: message([textBlock("Configure first.")]) }]);
    await run(HELLO);
    expect(emitted[1]).toMatchObject({ type: "tool_result", ok: false, payload: { kind: "tool_error" } });
    expect(finished[0].step_events.map((e) => e.kind)).toEqual(["conversation_started", "tool_failed", "turn"]);
    expect(emitted.at(-1)?.type).toBe("done");
  });

  it("runs the simulation: the run row carries the turn id, the stage passes through run to interpret, and the context has no date line", async () => {
    const { run, emitted, finished, runs, simulated, records } = setup(
      [{ message: RUN }, { message: message([textBlock("Peak on day 40.")]), text: ["Peak on day 40."] }],
      { history: HISTORY, texts: ["Model measles in Kenya"], scenario: configured() },
    );
    await run({ conversationId: CONVERSATION, sessionId: SESSION, text: "Run it" });
    expect(simulated).toEqual([{ popScale: 1, contextText: "Model measles in Kenya Run it" }]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ conversationId: CONVERSATION, userId: USER.id, turnId: TURN, scenarioId: "s1" });
    expect(runs[0].record.result).toEqual(SUCCESS);
    expect(emitted.map((e) => e.type)).toEqual(["tool_use", "stage", "tool_result", "stage", "text", "done"]);
    expect(emitted[1]).toEqual({ type: "stage", stage: "run" });
    expect(emitted[3]).toEqual({ type: "stage", stage: "interpret" });
    expect(emitted[2]).toMatchObject({ type: "tool_result", ok: true, payload: { kind: "run", run_id: "run-1", series: { day: [0, 1] } } });

    const payload = finished[0];
    const stored = payload.events[2] as { payload: Record<string, unknown> };
    expect(stored.payload.kind).toBe("run");
    expect("series" in stored.payload).toBe(false);
    expect(payload.scenario).toMatchObject({ id: "s1", has_run: true, stage: "interpret", stage_reached: "interpret" });
    expect(payload.turn).toMatchObject({ stage_before: "configure", stage_after: "interpret" });
    expect(payload.step_events.map((e) => e.kind)).toEqual(["stage_reached", "run_completed", "tool_called", "stage_reached", "turn"]);
    expect(payload.step_events[1]).toMatchObject({ tool: "run_simulation", stage: "run", meta: { duration_ms: 6800, cold_start: false, n_agents: 10000, repairs: 0 } });
    expect(records[0][2].costUsd).toBeCloseTo(0.0016, 10);
  });

  it("adds the sim's repair tokens to the cost, and keeps the run when its row cannot be inserted", async () => {
    const repaired: SimResult = { ...SUCCESS, repairs: [{ attempt: 1, error: "beta too high", changes: [], usage: { model: "claude-opus-5-5", input_tokens: 1000, output_tokens: 100 } }] };
    const { run, finished, records } = setup([{ message: RUN }, { message: message([textBlock("Repaired and run.")]) }], { history: HISTORY, scenario: configured(), simulate: repaired });
    await run({ conversationId: CONVERSATION, text: "Run it" });
    // 2 calls at 0.0008 each, plus 1000 × 4 + 100 × 20 per million for the repair.
    expect(records[0][2].costUsd).toBeCloseTo(0.0016 + 0.006, 10);
    expect(finished[0].turn.cost_usd).toBeCloseTo(0.0076, 10);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const noRow = setup([{ message: RUN }, { message: message([textBlock("Ran.")]) }], { history: HISTORY, scenario: configured(), runError: new Error("down") });
    await noRow.run({ conversationId: CONVERSATION, text: "Run it" });
    expect(noRow.emitted.at(-1)?.type).toBe("done");
    expect(noRow.emitted[2]).toMatchObject({ type: "tool_result", ok: true, payload: { run_id: null } });
    expect(logged).toHaveBeenCalled();
  });

  it("records a failed simulation as run_failed with the run row's error", async () => {
    const failure: SimResult = { ok: false, status: 504, kind: "timeout", detail: "The simulation timed out after 120 seconds.", repairs: [], attempts: 1, seconds: 120 };
    const { run, emitted, finished, runs } = setup([{ message: RUN }, { message: message([textBlock("It timed out.")]) }], { history: HISTORY, scenario: configured(), simulate: failure });
    await run({ conversationId: CONVERSATION, text: "Run it" });
    expect(runs[0].record.result).toEqual(failure);
    expect(emitted[2]).toMatchObject({ type: "tool_result", ok: false, payload: { kind: "tool_error", message: expect.stringMatching(/^SIMULATION ERROR: The simulation timed out/) } });
    expect(finished[0].step_events.map((e) => e.kind)).toEqual(["stage_reached", "run_failed", "tool_failed", "turn"]);
    expect(finished[0].step_events[1].meta).toEqual({ kind: "timeout", repairs: 0 });
    expect(finished[0].scenario).toMatchObject({ has_run: false, stage: "configure" });
  });

  it("drops a refused turn with the Python message, counts the refusal, stores the turn without messages, and still bills it", async () => {
    const refusal = message([], "refusal", { stop_details: { type: "refusal", category: "bio", explanation: null } });
    const { run, emitted, finished, records } = setup([{ message: refusal }]);
    await run(HELLO);
    expect(emitted).toEqual([{ type: "discard", message: en.problems.discards.refusal }]);
    expect(en.problems.discards.refusal).toBe("I'm unable to help with that request. Let's get back to epidemic simulations — what would you like to model?");
    expect(finished[0].turn).toMatchObject({ stop: "refusal", refusal_category: "bio" });
    expect(finished[0].messages).toBeNull();
    expect(finished[0].step_events).toContainEqual(expect.objectContaining({ kind: "refusal", meta: { category: "bio" } }));
    expect(records).toHaveLength(1);
  });

  it("shows the paused message when continuations run out, and the other discard messages", async () => {
    const paused = setup([{ message: message([serverSearch("st_1", "q"), searchResult("st_1", 1)], "pause_turn") }], {}, { MAX_PAUSE_CONTINUATIONS: "0" });
    await paused.run(HELLO);
    expect(paused.emitted.at(-1)).toEqual({ type: "discard", message: "That search ran longer than I can continue in one turn. Ask me again and I'll pick it up." });
    expect(paused.finished[0].turn.stop).toBe("paused");
    expect(paused.finished[0].messages).toBeNull();

    const empty = setup([{ message: message([]) }]);
    await empty.run(HELLO);
    expect(empty.emitted).toEqual([{ type: "discard", message: "No reply came back. Please try again." }]);

    const limited = setup([{ message: CONFIGURE }], {}, { MAX_TOOL_ROUNDS: "1" });
    await limited.run(HELLO);
    expect(limited.emitted.at(-1)).toEqual({ type: "discard", message: "That needed more steps than one message allows. Try a narrower question." });
    expect(limited.finished[0].turn.stop).toBe("tool_limit");

    const cut = setup([{ message: message([toolUse("tu_1", "configure_simulation", { disease: "mea" })], "max_tokens") }]);
    await cut.run(HELLO);
    expect(cut.emitted.at(-1)).toEqual({ type: "discard", message: "That reply ran past the length limit before it finished. Try asking for less at once." });
  });

  it("marks a reply that hit the length limit", async () => {
    const { run, emitted } = setup([{ message: message([textBlock("Cut")], "max_tokens") }]);
    await run(HELLO);
    expect(emitted.at(-1)).toEqual({ type: "done", turnId: TURN, conversationId: CONVERSATION, notice: en.problems.cutOff });
  });

  it("keeps what a stopped reply had done: the run, the messages up to there, and a notice under it; and still records usage", async () => {
    // the Stop button (or the page closed) while the summary of a finished run is being written
    const controller = new AbortController();
    const { run, emitted, starts, finished, runs, records } = setup(
      [{ message: RUN }, { partial: ["The run peaked "], before: () => controller.abort(), error: new Anthropic.APIUserAbortError() }],
      { history: HISTORY, scenario: configured() },
    );
    await run({ conversationId: CONVERSATION, text: "Run it" }, controller.signal);
    expect(starts).toEqual([{ type: "start", turnId: TURN, conversationId: CONVERSATION }]);
    expect(runs).toHaveLength(1);
    expect(finished[0].turn.stop).toBe("aborted");
    expect(finished[0].messages).toEqual([
      { role: "user", content: "Run it" },
      { role: "assistant", content: RUN.content },
      { role: "user", content: [expect.objectContaining({ type: "tool_result", tool_use_id: "tu_2" })] },
      { role: "assistant", content: [{ type: "text", text: `The run peaked\n\n${STOPPED_MARK}` }] },
    ]);
    expect(finished[0].events.map((e) => e.kind)).toEqual(["tool_use", "stage", "tool_result", "stage", "text", "notice"]);
    expect(finished[0].events.at(-1)).toMatchObject({ kind: "notice", message: en.problems.notices.stopped, code: "stopped" });
    expect(finished[0].scenario).not.toBeNull();
    expect(finished[0].step_events.find((e) => e.kind === "turn")?.meta).toMatchObject({ stop: "aborted", kept: true, why: "stopped" });
    expect(emitted.at(-1)).toEqual({ type: "done", turnId: TURN, conversationId: CONVERSATION, notice: null });
    expect(records).toHaveLength(1);
    expect(records[0][2].inputTokens).toBe(100);
  });

  it("drops a reply stopped before it had done anything, and tells the page so", async () => {
    const controller = new AbortController();
    const early = setup([{ before: () => controller.abort(), error: new Anthropic.APIUserAbortError() }], { history: HISTORY, scenario: configured() });
    await early.run({ conversationId: CONVERSATION, text: "Run it" }, controller.signal);
    expect(early.finished[0].turn.stop).toBe("aborted");
    expect(early.finished[0].messages).toBeNull();
    expect(early.finished[0].events).toEqual([]);
    expect(early.emitted).toEqual([{ type: "discard", message: en.chat.reply.stoppedNothing, code: "stopped_nothing" }]);
    expect(early.finished[0].step_events.find((e) => e.kind === "turn")?.meta).toMatchObject({ kept: false });
    expect(early.removed).toEqual([]);                                  // the conversation was there before: it stays
    // stopped before the turn began: no model call at all
    const gone = new AbortController();
    gone.abort();
    const before = setup([{ message: ANSWER }], { history: HISTORY });
    await before.run({ conversationId: CONVERSATION, text: "Hello" }, gone.signal);
    expect(before.requests).toHaveLength(0);
    expect(before.finished[0].messages).toBeNull();
    expect(before.emitted).toEqual([{ type: "discard", message: en.chat.reply.stoppedNothing, code: "stopped_nothing" }]);
  });

  it("takes a conversation off the list when its first reply was stopped before anything was done, and only then", async () => {
    const controller = new AbortController();
    const first = setup([{ before: () => controller.abort(), error: new Anthropic.APIUserAbortError() }]);
    await first.run(HELLO, controller.signal);
    expect(first.created).toHaveLength(1);
    expect(first.finished[0].messages).toBeNull();
    expect(first.removed).toEqual([[CONVERSATION, USER.id]]);
    // a first reply that had written something is kept, and so is its conversation
    const later = new AbortController();
    const kept = setup([{ partial: ["Measles "], before: () => later.abort(), error: new Anthropic.APIUserAbortError() }]);
    await kept.run(HELLO, later.signal);
    expect(kept.finished[0].messages).not.toBeNull();
    expect(kept.removed).toEqual([]);
    // a first reply dropped for another reason leaves its conversation as before
    const empty = setup([{ message: message([]) }]);
    await empty.run(HELLO);
    expect(empty.removed).toEqual([]);
  });

  it("does not record a simulation dropped by Stop as a failed run, and tells the model it was not done", async () => {
    const controller = new AbortController();
    const failure: SimResult = { ok: false, status: 0, kind: "unavailable", detail: "This operation was aborted", repairs: [], attempts: null };
    const { run, deps, finished, runs, requests } = setup([{ message: RUN }, { message: ANSWER }], { history: HISTORY, scenario: configured(), simulate: failure });
    const simulate = deps.sim.simulate.bind(deps.sim);
    deps.sim.simulate = async (...args) => {
      controller.abort();           // Stop is pressed while the simulation runs: its request is dropped and comes back failed
      return simulate(...args);
    };
    await run({ conversationId: CONVERSATION, text: "Run it" }, controller.signal);
    expect(runs).toHaveLength(0);
    expect(requests).toHaveLength(1);                                   // no model call after the stop
    expect(finished[0].turn.stop).toBe("aborted");
    const stored = finished[0].messages as Anthropic.Beta.BetaMessageParam[];
    expect(stored[2]).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "tu_2", content: STOPPED_TOOL, is_error: true }] });
    expect(stored[3]).toEqual({ role: "assistant", content: [{ type: "text", text: STOPPED_MARK }] });
    expect(finished[0].events.at(-1)).toMatchObject({ kind: "notice", message: en.problems.notices.stopped, code: "stopped" });
    expect(finished[0].step_events.some((e) => e.kind === "run_failed" || e.kind === "tool_failed")).toBe(false);
  });

  it("cuts a reply off at the time limit with what it had done kept, and tells the page, which is still there", async () => {
    const controller = new AbortController();
    const cut = setup(
      [{ message: RUN }, { partial: ["Run 1 "], before: () => controller.abort(TIME_LIMIT), error: new Anthropic.APIUserAbortError() }],
      { history: HISTORY, scenario: configured() },
    );
    await cut.run({ conversationId: CONVERSATION, text: "Run it" }, controller.signal);
    expect(cut.runs).toHaveLength(1);
    expect((cut.finished[0].messages as Anthropic.Beta.BetaMessageParam[]).at(-1)).toEqual({ role: "assistant", content: [{ type: "text", text: `Run 1\n\n${TIMED_OUT_MARK}` }] });
    expect(cut.emitted.slice(-2)).toEqual([{ type: "notice", message: en.problems.notices.time_limit, code: "time_limit" }, { type: "done", turnId: TURN, conversationId: CONVERSATION, notice: null }]);
    expect(cut.finished[0].step_events.find((e) => e.kind === "turn")?.meta).toMatchObject({ kept: true, why: "time" });
    // nothing done when the time ran out: the page is told so, and nothing is kept
    const late = new AbortController();
    const nothing = setup([{ before: () => late.abort(TIME_LIMIT), error: new Anthropic.APIUserAbortError() }], { history: HISTORY });
    await nothing.run({ conversationId: CONVERSATION, text: "Hello" }, late.signal);
    expect(nothing.emitted).toEqual([{ type: "discard", message: en.problems.timeLimitNothing, code: "time_limit_nothing" }]);
    expect(nothing.finished[0].messages).toBeNull();
  });

  it("asks for a new conversation when the API rejects the history, and reports other failures as unavailable, keeping the turn as an error", async () => {
    const rejected = setup([{ error: new Anthropic.BadRequestError(400, undefined, "invalid history", new Headers()) }], { history: HISTORY });
    await rejected.run({ conversationId: CONVERSATION, text: "Run it" });
    expect(rejected.emitted).toEqual([{ type: "error", code: "conversation_invalid", message: en.problems.chat.conversationInvalid }]);
    expect(rejected.finished[0].turn).toMatchObject({ stop: "error", input_tokens: 0 });
    expect(rejected.finished[0].messages).toBeNull();
    expect(rejected.records).toHaveLength(1);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = setup([{ message: CONFIGURE }, { error: new Anthropic.APIError(529, undefined, "overloaded", new Headers()) }]);
    await down.run(HELLO);
    expect(down.emitted.at(-1)).toEqual({ type: "error", code: "service_unavailable", message: en.problems.chat.unavailable });
    expect(down.finished[0].turn).toMatchObject({ stop: "error", input_tokens: 100 });
    expect(down.finished[0].events.map((e) => e.kind)).toEqual(["tool_use", "tool_result", "stage"]);
    expect(down.finished[0].scenario).toMatchObject({ disease: "measles" });
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain("measles");
  });

  it("answers service_unavailable when the turn cannot be stored, and still records usage", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, emitted, records } = setup([{ message: ANSWER }], { finishError: new Error("db down") });
    await run(HELLO);
    expect(emitted.at(-1)).toEqual({ type: "error", code: "service_unavailable", message: en.problems.chat.unavailable });
    expect(records).toHaveLength(1);
  });

  it("records a fetched page once, and web events as steps", async () => {
    const content = [
      serverSearch("st_1", "measles Kenya"), searchResult("st_1", 2),
      fetchResult("st_2", "https://www.who.int/measles", "Measles"), fetchResult("st_3", "https://www.who.int/measles", null),
      textBlock("Found it."),
    ];
    const { run, emitted, finished } = setup([{ message: message(content), text: ["Found it."] }]);
    await run(HELLO);
    expect(emitted.filter((e) => e.type === "web_search" || e.type === "web_fetch")).toHaveLength(3);
    // disease scope: the pages a search returned are kept too (kind "search"), as the addresses a web value may cite
    const sources = finished[0].scenario.web_sources as { title: string; url: string; kind?: string }[];
    expect(sources.filter((source) => source.kind !== "search")).toEqual([{ title: "Measles", url: "https://www.who.int/measles" }]);
    expect(sources.filter((source) => source.kind === "search")).toHaveLength(2);
    expect(finished[0].step_events.map((e) => e.kind)).toEqual(["conversation_started", "web_search", "web_fetch", "web_fetch", "turn"]);
  });

  it("still answers when usage cannot be recorded, and leaves a text-free log line", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, deps, emitted } = setup([{ message: ANSWER }]);
    deps.usage.record = async () => { throw new Error("database down"); };
    await expect(run(HELLO)).resolves.toBeUndefined();
    expect(emitted.at(-1)?.type).toBe("done");
    expect(logged).toHaveBeenCalledWith("usage record failed");
  });

  it("finishes quietly and stores the turn when the participant has gone away", async () => {
    const { client, requests } = fakeClient([{ message: ANSWER, text: ["Sure."] }]);
    const base = setup([{ message: ANSWER }]);
    const deps: ChatDeps = { ...base.deps, client };
    const closed = () => { throw new Error("Invalid state: Controller is already closed"); };
    await expect(handleChat(deps, USER, JSON.stringify(HELLO), closed)).resolves.toBeUndefined();
    expect(requests).toHaveLength(1);
    expect(base.finished).toHaveLength(1);
    expect(base.records[0][2]).toMatchObject({ inputTokens: 100, outputTokens: 20 });
  });

  it("passes the abort signal through to the model call", async () => {
    const controller = new AbortController();
    const { run, requestOptions } = setup([{ message: ANSWER }]);
    await run(HELLO, controller.signal);
    expect(requestOptions).toEqual([{ signal: controller.signal }]);
  });

  it("emits and stores the recap before the suggestions, and neither when the reply has none", async () => {
    const text = "Sure.\n\n```recap\nMeasles in Kenya\n- Population 2 million\n```\n\n```next\nRun it\n```";
    const { run, emitted, finished } = setup([{ message: message([textBlock(text)]), text: [text] }]);
    await run(HELLO);
    expect(emitted.map((e) => e.type)).toEqual(["text", "recap", "suggestions", "done"]);
    expect(emitted[1]).toEqual({ type: "recap", items: ["Measles in Kenya", "Population 2 million"] });
    expect(finished[0].events.map((e) => e.kind)).toEqual(["text", "recap", "suggestions"]);
    expect(finished[0].events[0]).toMatchObject({ text: "Sure." });
    expect(finished[0].events[1]).toMatchObject({ kind: "recap", items: ["Measles in Kenya", "Population 2 million"] });

    const plain = setup([{ message: message([textBlock("Plain.")]), text: ["Plain."] }]);
    await plain.run(HELLO);
    expect(plain.emitted.map((e) => e.type)).toEqual(["text", "done"]);
  });
  it("records diagnostic_shown with the run id and option_chosen when the next configuration applies a lever", async () => {
    const diagnostics = [{ id: "unfinished", severity: "warning" as const, title: "t", evidence: {}, levers: [{ patch: { "run.sim_dur_years": 2 }, current: { "run.sim_dur_years": 1 }, direction: "increase" as const, rationale: "r", basis: "rule" as const }] }];
    const withDiagnostics: SimResult = { ...SUCCESS, diagnostics };
    const { run, finished, emitted } = setup([{ message: RUN }, { message: message([textBlock("Still going at the end.")]) }], { history: HISTORY, scenario: configured(), simulate: withDiagnostics });
    await run({ conversationId: CONVERSATION, text: "Run it" });
    expect(finished[0].step_events.map((e) => e.kind)).toEqual(["stage_reached", "run_completed", "diagnostic_shown", "tool_called", "stage_reached", "turn"]);
    expect(finished[0].step_events[2]).toMatchObject({ tool: "run_simulation", stage: "run", meta: { run_id: "run-1", ids: "unfinished" } });
    expect(emitted[2]).toMatchObject({ type: "tool_result", payload: { kind: "run", diagnostics, compare: null } });

    const previous: PreviousRun = { id: "run-1", effectiveParams: params({ n_agents: 10000 }), stats: STATS, statsAgents: STATS, popScale: 1, diagnostics };
    const option = setup(
      [{ message: message([toolUse("tu_3", "configure_simulation", { sim_dur_years: 2 })], "tool_use") }, { message: message([textBlock("Two years it is.")]) }],
      { history: HISTORY, scenario: { ...configured(), hasRun: true, stage: "interpret", stageReached: "interpret" }, previous },
    );
    await option.run({ conversationId: CONVERSATION, text: "Run it for two years" });
    const chosen = option.finished[0].step_events.find((e) => e.kind === "option_chosen");
    expect(chosen).toMatchObject({ tool: "configure_simulation", meta: { run_id: "run-1", diagnostic_id: "unfinished", patch: JSON.stringify({ "run.sim_dur_years": 2 }) } });
  });
});

describe("golden flows: the sim-parameters cases of spec section 1 (evals/golden/cases/parameters.yaml, pending the API harness)", () => {
  it("parameters-describe: 'What can I change?' lists the active model's parameters with their values and sources", async () => {
    const scenario: Scenario = { ...configured(), params: params({ disease_type: "seir", dur_exp: 11, dur_inf: 8, beta: 253.1 }) };
    const { run, emitted, requests, finished } = setup(
      [{ message: message([toolUse("tu_d", "describe_parameters", {})], "tool_use") }, { message: message([textBlock("You can change…")]), text: ["You can change…"] }],
      { history: HISTORY, scenario },
    );
    await run({ conversationId: CONVERSATION, text: "What can I change?" });
    expect(emitted.map((e) => e.type)).toEqual(["tool_use", "tool_result", "text", "done"]);
    expect(emitted[1]).toMatchObject({ type: "tool_result", ok: true, payload: { kind: "parameters", model: "seir", disease: "measles" } });
    const toolResult = (requests[1].messages as { content: { content: string }[] }[]).at(-1)!.content[0];
    const listed = JSON.parse(toolResult.content) as { model: string; parameters: { path: string; current: unknown; source: string }[] };
    const byPath = Object.fromEntries(listed.parameters.map((p) => [p.path, p]));
    expect(byPath["disease.dur_inf.mean_days"]).toMatchObject({ current: 8, source: "database" });
    expect(byPath["disease.dur_exp.mean_days"]).toMatchObject({ current: 11, source: "user" });
    expect(byPath["run.n_agents"]).toMatchObject({ current: 10000, source: "default" });
    expect(byPath["disease.p_asymp"]).toBeUndefined(); // not a seir parameter
    expect(finished[0].step_events.map((e) => [e.kind, e.tool])).toContainEqual(["tool_called", "describe_parameters"]);
    expect(finished[0].scenario).toMatchObject({ stage: "configure" });
  });

  it("parameters-diagnostic-rerun: an early fade-out returns a diagnostic, the chosen option is recorded, and the rerun compares with the previous run", async () => {
    const seeds = { patch: { "disease.seed.mode": "count", "disease.seed.value": 25 }, current: { "disease.seed.mode": "fraction", "disease.seed.value": 0.0005 }, direction: "increase" as const, rationale: "More seeds make an early fade-out less likely: 25 instead of 5.", basis: "rule" as const };
    const replicates = { patch: { "run.n_replicates": 5 }, current: { "run.n_replicates": 1 }, direction: "increase" as const, rationale: "Several replicates show how often the outbreak takes off at all.", basis: "rule" as const };
    const diagnostics = [{ id: "early_fadeout", severity: "warning" as const, title: "The outbreak died out early", evidence: { r_eff: 1.2, seeds: 5, total_infected: 15, last_infectious: 0 }, levers: [seeds, replicates] }];
    const fadedStats = { ...STATS, total_infected: 15, peak_infections: 10, peak_day: 0 };
    const faded: SimResult = { ...SUCCESS, stats: fadedStats, stats_agents: fadedStats, diagnostics };

    // Turn 1: the run comes back with the diagnostic.
    const first = setup([{ message: RUN }, { message: message([textBlock("It died out early. Options: …")]), text: ["It died out early. Options: …"] }], { history: HISTORY, scenario: configured(), simulate: faded });
    await first.run({ conversationId: CONVERSATION, text: "Yes, run it." });
    expect(first.emitted[2]).toMatchObject({ type: "tool_result", payload: { kind: "run", diagnostics, compare: null } });
    expect(first.finished[0].step_events.find((e) => e.kind === "diagnostic_shown")).toMatchObject({ meta: { run_id: "run-1", ids: "early_fadeout" } });
    const previous: PreviousRun = { id: "run-1", effectiveParams: params({ schema_version: 2 }), stats: fadedStats, statsAgents: fadedStats, popScale: 1, diagnostics };   // a v2 row: the default seeding, not a v1 row's 1%

    // Turn 2: the user takes the first option; the model applies the lever's patch through the seed field, not through advanced.
    const after1 = scenarioFromRow(first.finished[0].scenario);
    const second = setup([{ message: message([toolUse("tu_c", "configure_simulation", { seed_count: 25 })], "tool_use") }, { message: message([textBlock("Set to 25 seeds.")]) }], { history: HISTORY, scenario: after1, previous });
    await second.run({ conversationId: CONVERSATION, text: "Take the first option and rerun." });
    expect(second.finished[0].step_events.find((e) => e.kind === "option_chosen")).toMatchObject({ meta: { run_id: "run-1", diagnostic_id: "early_fadeout", patch: JSON.stringify(seeds.patch) } });
    expect(second.finished[0].scenario).toMatchObject({ params: { disease: { seed: { mode: "count", value: 25 } } } });

    // Turn 3: the rerun compares with the previous run.
    const after2 = scenarioFromRow(second.finished[0].scenario);
    const rerun: SimResult = { ...SUCCESS, effective_params: params({ schema_version: 2, disease: { seed: { mode: "count", value: 25 } } }) };
    const third = setup([{ message: RUN }, { message: message([textBlock("Compared with the previous run…")]) }], { history: HISTORY, scenario: after2, previous, simulate: rerun });
    await third.run({ conversationId: CONVERSATION, text: "Run it" });
    const payload = (third.emitted[2] as { payload: RunPayload }).payload;
    expect(payload.compare).toMatchObject({ previous_run_id: "run-1", pop_scale: { from: 1, to: 1 } });
    expect(payload.compare?.changed).toEqual(expect.arrayContaining([{ path: "disease.seed.mode", from: "fraction", to: "count" }, { path: "disease.seed.value", from: 0.0005, to: 25 }]));   // the default 0.05%
    expect(payload.compare?.stats_delta.total_infected).toBe(STATS.total_infected - 15);
  });

  it("a what_if lever taken through the interventions field is recorded with its entries (follow-up spec 7.5)", async () => {
    const masks = { type: "transmission_reduction", scale: 0.2, start_day: 20, end_day: 110 };
    const label = "Add masks (20% less transmission) from day 20 for 90 days and rerun";
    const diagnostics = [{ id: "what_if", severity: "info" as const, title: "Interventions to try", evidence: { anchor_day: 20, attack_rate: 0.86 }, levers: [
      { patch: {}, current: {}, direction: "change" as const, rationale: "Masks; the size is illustrative.", basis: "rule" as const, interventions: [masks], label }] }];
    const previous: PreviousRun = { id: "run-1", effectiveParams: params({ n_agents: 10000 }), stats: STATS, statsAgents: STATS, popScale: 1, diagnostics };
    const h = setup([{ message: message([toolUse("tu_c", "configure_simulation", { interventions: [masks] })], "tool_use") }, { message: message([textBlock("Masks added.")]) }],
      { history: HISTORY, scenario: { ...configured(), hasRun: true, stage: "interpret", stageReached: "interpret" }, previous });
    await h.run({ conversationId: CONVERSATION, text: label });
    expect(h.finished[0].step_events.find((e) => e.kind === "option_chosen")).toMatchObject({ meta: { run_id: "run-1", diagnostic_id: "what_if", patch: "{}", interventions: JSON.stringify([masks]) } });
    expect(h.finished[0].scenario).toMatchObject({ params: { interventions: [{ type: "transmission_reduction", scale: 0.2, start_day: 20, end_day: 110 }] } });
  });
});

describe("handleChat in the person's language", () => {
  // What the person is told when a reply fails or is cut short is in their language (deps.locale, read by the route);
  // what the model reads back stays English (the marks of tests above). A notice says which language it is in, when not English.
  const language = (locale: Locale) => (locale === "en" ? {} : { language: locale });
  const inLanguage = (locale: Locale, script: Step[], over: Over = {}, env: Record<string, string> = {}) => {
    const h = setup(script, over, env);
    h.deps.locale = locale;
    return h;
  };

  it.each(LOCALES)("in %s, refuses a request it cannot take: unreadable, empty, too long, over a limit, a conversation gone", async (locale) => {
    const t = catalogueFor(locale);
    const told = async (body: unknown, over: Over = {}, env: Record<string, string> = {}) => {
      const h = inLanguage(locale, [{ message: ANSWER }], over, env);
      await h.run(body);
      return h.emitted;
    };
    expect(await told("not json")).toEqual([{ type: "error", code: "bad_request", message: t.problems.chat.unreadable }]);
    expect(await told({ text: "   " })).toEqual([{ type: "error", code: "bad_request", message: t.problems.chat.empty }]);
    const long = await told({ text: "x".repeat(12_346) }, {}, { MAX_MESSAGE_CHARS: "12345" });
    expect(long).toEqual([{ type: "error", code: "message_too_long", message: t.chat.composer.tooLong(12_345) }]);
    expect(long[0]).toMatchObject({ message: expect.stringContaining("12,345") });
    const daily = await told(HELLO, { reservation: "daily_turns" }, { DAILY_TURNS_PER_USER: "12345" });
    expect(daily).toEqual([{ type: "error", code: "daily_turns", message: t.problems.limits.daily(12_345) }]);
    expect(daily[0]).toMatchObject({ message: expect.stringContaining("12,345") });
    expect(await told(HELLO, { reservation: "monthly_budget" })).toEqual([{ type: "error", code: "monthly_budget", message: t.problems.limits.monthlyBudget }]);
    expect(await told({ conversationId: CONVERSATION, text: "Run it" }, { conversation: null })).toEqual([{ type: "error", code: "conversation_not_found", message: t.problems.chat.conversationNotFound }]);
  });

  it.each(LOCALES)("in %s, says when the service failed or refused the history", async (locale) => {
    const t = catalogueFor(locale);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const noReserve = inLanguage(locale, [{ message: ANSWER }]);
    noReserve.deps.usage.reserveTurn = async () => {
      throw new Error("database down");
    };
    await noReserve.run(HELLO);
    expect(noReserve.emitted).toEqual([{ type: "error", code: "service_unavailable", message: t.problems.chat.unavailable }]);
    const noStore = inLanguage(locale, [{ message: ANSWER }], { finishError: new Error("db down") });
    await noStore.run(HELLO);
    expect(noStore.emitted.at(-1)).toEqual({ type: "error", code: "service_unavailable", message: t.problems.chat.unavailable });
    const rejected = inLanguage(locale, [{ error: new Anthropic.BadRequestError(400, undefined, "invalid history", new Headers()) }], { history: HISTORY });
    await rejected.run({ conversationId: CONVERSATION, text: "Run it" });
    expect(rejected.emitted).toEqual([{ type: "error", code: "conversation_invalid", message: t.problems.chat.conversationInvalid }]);
  });

  it.each(LOCALES)("in %s, says why a reply was dropped", async (locale) => {
    const t = catalogueFor(locale).problems.discards;
    const dropped = async (script: Step[], env: Record<string, string> = {}) => {
      const h = inLanguage(locale, script, {}, env);
      await h.run(HELLO);
      return h.emitted.at(-1);
    };
    expect(await dropped([{ message: message([], "refusal", { stop_details: { type: "refusal", category: "bio", explanation: null } }) }])).toEqual({ type: "discard", message: t.refusal });
    expect(await dropped([{ message: message([serverSearch("st_1", "q"), searchResult("st_1", 1)], "pause_turn") }], { MAX_PAUSE_CONTINUATIONS: "0" })).toEqual({ type: "discard", message: t.paused });
    expect(await dropped([{ message: message([]) }])).toEqual({ type: "discard", message: t.empty });
    expect(await dropped([{ message: CONFIGURE }], { MAX_TOOL_ROUNDS: "1" })).toEqual({ type: "discard", message: t.tool_limit });
    expect(await dropped([{ message: message([toolUse("tu_1", "configure_simulation", { disease: "mea" })], "max_tokens") }])).toEqual({ type: "discard", message: t.max_tokens });
  });

  it.each(LOCALES)("in %s, marks a reply cut off by the length limit, the notice saying its language", async (locale) => {
    const { run, emitted } = inLanguage(locale, [{ message: message([textBlock("Cut")], "max_tokens") }]);
    await run(HELLO);
    const { problems } = catalogueFor(locale);
    expect(emitted.at(-1)).toEqual({ type: "done", turnId: TURN, conversationId: CONVERSATION, notice: problems.cutOff, ...(locale === "en" ? {} : { noticeLanguage: locale }) });
  });

  it.each(LOCALES)("in %s, keeps a stopped reply with a notice coded and in the person's language, and drops one with nothing done", async (locale) => {
    const t = catalogueFor(locale);
    const stopped = new AbortController();
    const kept = inLanguage(locale, [{ message: RUN }, { partial: ["The run peaked "], before: () => stopped.abort(), error: new Anthropic.APIUserAbortError() }], { history: HISTORY, scenario: configured() });
    await kept.run({ conversationId: CONVERSATION, text: "Run it" }, stopped.signal);
    expect(kept.finished[0].events.at(-1)).toMatchObject({ kind: "notice", message: t.problems.notices.stopped, code: "stopped", ...language(locale) });
    expect(kept.emitted.slice(-2)).toEqual([{ type: "notice", message: t.problems.notices.stopped, code: "stopped", ...language(locale) }, { type: "done", turnId: TURN, conversationId: CONVERSATION, notice: null }]);
    // the model reads the mark in English
    expect((kept.finished[0].messages as Anthropic.Beta.BetaMessageParam[]).at(-1)).toEqual({ role: "assistant", content: [{ type: "text", text: `The run peaked\n\n${STOPPED_MARK}` }] });

    const late = new AbortController();
    const cut = inLanguage(locale, [{ message: RUN }, { partial: ["Run 1 "], before: () => late.abort(TIME_LIMIT), error: new Anthropic.APIUserAbortError() }], { history: HISTORY, scenario: configured() });
    await cut.run({ conversationId: CONVERSATION, text: "Run it" }, late.signal);
    expect(cut.emitted.slice(-2)).toEqual([{ type: "notice", message: t.problems.notices.time_limit, code: "time_limit", ...language(locale) }, { type: "done", turnId: TURN, conversationId: CONVERSATION, notice: null }]);

    const early = new AbortController();
    const nothing = inLanguage(locale, [{ before: () => early.abort(), error: new Anthropic.APIUserAbortError() }], { history: HISTORY });
    await nothing.run({ conversationId: CONVERSATION, text: "Hello" }, early.signal);
    expect(nothing.emitted).toEqual([{ type: "discard", message: t.chat.reply.stoppedNothing, code: "stopped_nothing" }]);
    const timed = new AbortController();
    const timedOut = inLanguage(locale, [{ before: () => timed.abort(TIME_LIMIT), error: new Anthropic.APIUserAbortError() }], { history: HISTORY });
    await timedOut.run({ conversationId: CONVERSATION, text: "Hello" }, timed.signal);
    expect(timedOut.emitted).toEqual([{ type: "discard", message: t.problems.timeLimitNothing, code: "time_limit_nothing" }]);
  });

  it.each(LOCALES)("in %s, words a failed web search in the person's language, its code as it came", async (locale) => {
    const { run, emitted, finished } = inLanguage(locale, [{ message: message([searchError("st_1", "max_uses_exceeded"), textBlock("Here.")]), text: ["Here."] }]);
    await run(HELLO);
    const notice = { message: catalogueFor(locale).problems.webError("max_uses_exceeded"), ...language(locale) };
    expect(notice.message).toContain("max_uses_exceeded");
    expect(emitted).toContainEqual({ type: "notice", ...notice });
    expect(finished[0].events).toContainEqual(expect.objectContaining({ kind: "notice", ...notice }));
  });
});
