/** Stopping a reply (manual testing, 2026-12-15: "there is no way to stop"): the Stop button, and what is kept of a reply that was stopped or ran out of time. */
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));

import { GET } from "@/app/api/turns/[id]/route";
import { Composer } from "@/components/Composer";
import { KEPT_NOTICES, STOPPED_NOTICE, TIME_LIMIT_NOTICE, type TurnEvent } from "@/lib/chat/events";
import { CUT_OFF_NOTICE } from "@/lib/chat/handleChat";
import { systemBlocks } from "@/lib/chat/prompt";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TIME_LIMIT, WEB_TOOLS, runTurn, type TurnArgs } from "@/lib/chat/runTurn";
import { STOPPED_EARLY, STOPPED_EARLY_TYPED, STOPPING, STOP_UNCONFIRMED, applyEvent, startTurn, waitSettled } from "@/lib/client/turn";
import { loadSettings } from "@/lib/config";
import { supabaseTurnStore, type ApiCall } from "@/lib/db/turns";
import { requireParticipant } from "@/lib/participant.server";
import { createSimClient } from "@/lib/sim/client";
import { adminClient } from "@/lib/supabase/admin";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";
import { USAGE, fakeClient, message, searchResult, serverSearch, textBlock, thinkingBlock, toolUse, type Step } from "./helpers";

const HISTORY: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: "Model measles in Kenya" }];
const TOOLS = [{ name: "configure_simulation", input_schema: { type: "object" } }, ...WEB_TOOLS] as unknown as Anthropic.Beta.BetaToolUnion[];
const TWO_CALLS = message([thinkingBlock(), textBlock("Setting it up."), toolUse("tu_1", "configure_simulation", {}), toolUse("tu_2", "run_simulation", {})], "tool_use");
const ABORT = () => new Anthropic.APIUserAbortError();

function setup(script: Step[], signal: AbortSignal, onTool?: (name: string) => void) {
  const { client, requests } = fakeClient(script);
  const events: TurnEvent[] = [];
  const tools: string[] = [];
  const apiCalls: ApiCall[] = [];
  const args: TurnArgs = {
    client, model: "claude-opus-5-5", effort: "medium", thinkingDisplay: "summarized", refusalFallback: true,
    system: [{ type: "text", text: "SYSTEM" }], tools: TOOLS, messages: HISTORY, maxOutputTokens: 4000, maxToolRounds: 5, maxPauseContinuations: 2,
    executeTool: async (name) => {
      tools.push(name);
      onTool?.(name);
      return { content: "RESULT" };
    },
    onEvent: (event) => events.push(event),
    apiCalls, signal,
  };
  return { run: () => runTurn(args), requests, events, tools, apiCalls };
}

describe("a turn that is stopped", () => {
  it("keeps the text written so far and says where it was stopped", async () => {
    const stop = new AbortController();
    const { run } = setup([{ partial: ["Measles spreads ", "fast. "], before: () => stop.abort(), error: ABORT() }], stop.signal);
    expect(await run()).toMatchObject({ stop: "aborted", appended: [{ role: "assistant", content: [{ type: "text", text: `Measles spreads fast.\n\n${STOPPED_MARK}` }] }] });
  });

  it("keeps nothing when nothing was done, and makes no model call once stopped", async () => {
    const stop = new AbortController();
    const early = setup([{ before: () => stop.abort(), error: ABORT() }], stop.signal);
    expect(await early.run()).toMatchObject({ stop: "aborted", appended: [] });
    const gone = new AbortController();
    gone.abort();
    const before = setup([{ message: message([textBlock("Hi")]) }], gone.signal);
    expect(await before.run()).toMatchObject({ stop: "aborted", appended: [] });
    expect(before.requests).toHaveLength(0);
  });

  it("keeps the rounds that finished, verbatim, and drops the unfinished call's text of an earlier call", async () => {
    const stop = new AbortController();
    const { run, apiCalls } = setup([{ message: TWO_CALLS, text: ["Setting it up."] }, { before: () => stop.abort(), error: ABORT() }], stop.signal);
    const result = await run();
    expect(result.stop).toBe("aborted");
    expect(result.appended).toEqual([
      { role: "assistant", content: TWO_CALLS.content },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1", content: "RESULT" }, { type: "tool_result", tool_use_id: "tu_2", content: "RESULT" }] },
      { role: "assistant", content: [{ type: "text", text: STOPPED_MARK }] },         // the first call's text is in its own message, not here again
    ]);
    expect(apiCalls).toHaveLength(1);                                                 // the call that finished is billed
  });

  it("does not run the tool calls after the stop, answers each as not done, and calls the model no more", async () => {
    const stop = new AbortController();
    const { run, tools, requests, events } = setup([{ message: TWO_CALLS }, { message: message([textBlock("Done")]) }], stop.signal, (name) => {
      if (name === "configure_simulation") stop.abort();          // Stop is pressed while the first tool runs; it finishes
    });
    const result = await run();
    expect(tools).toEqual(["configure_simulation"]);
    expect(requests).toHaveLength(1);
    expect(result.appended.slice(1)).toEqual([
      { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1", content: "RESULT" }, { type: "tool_result", tool_use_id: "tu_2", content: STOPPED_TOOL, is_error: true }] },
      { role: "assistant", content: [{ type: "text", text: STOPPED_MARK }] },
    ]);
    expect(events.filter((event) => event.type === "tool_result").map((event) => event.type === "tool_result" && event.ok)).toEqual([true, false]);
  });

  it("marks a reply that ran out of time differently", async () => {
    const stop = new AbortController();
    const timed = setup([{ partial: ["So far"], before: () => stop.abort(TIME_LIMIT), error: ABORT() }], stop.signal);
    expect((await timed.run()).appended).toEqual([{ role: "assistant", content: [{ type: "text", text: `So far\n\n${TIMED_OUT_MARK}` }] }]);
  });

  it("stopped while a paused search is continued: ends with the line all the same, and keeps no search without its result", async () => {
    const closing = (text: string) => ({ role: "assistant", content: [{ type: "text", text }] });
    // a paused message that is whole stays as it is; what the continuation had written follows with the line
    const whole = message([thinkingBlock(), serverSearch("s1", "measles"), searchResult("s1", 2), textBlock("Found two.")], "pause_turn");
    const one = new AbortController();
    const kept = setup([{ message: whole }, { partial: ["And then "], before: () => one.abort(), error: ABORT() }], one.signal);
    expect((await kept.run()).appended).toEqual([{ role: "assistant", content: whole.content }, closing(`And then\n\n${STOPPED_MARK}`)]);
    // one that paused in the middle of a search is kept as its text: the next message could not follow an unanswered search
    const open = message([textBlock("Searching for it."), serverSearch("s2", "measles kenya")], "pause_turn");
    const two = new AbortController();
    const flat = setup([{ message: open }, { before: () => two.abort(), error: ABORT() }], two.signal);
    expect((await flat.run()).appended).toEqual([closing(`Searching for it.\n\n${STOPPED_MARK}`)]);
    // the result may open the next paused message: read together they are whole, and both stay
    const answer = message([searchResult("s2", 1), textBlock("One hit.")], "pause_turn");
    const three = new AbortController();
    const joined = setup([{ message: open }, { message: answer }, { before: () => three.abort(), error: ABORT() }], three.signal);
    expect((await joined.run()).appended).toEqual([{ role: "assistant", content: open.content }, { role: "assistant", content: answer.content }, closing(STOPPED_MARK)]);
    // after a tool round, an open search is dropped back to the round that finished
    const four = new AbortController();
    const silent = message([serverSearch("s3", "x")], "pause_turn");
    const after = setup([{ message: TWO_CALLS }, { message: silent }, { before: () => four.abort(), error: ABORT() }], four.signal);
    const result = await after.run();
    expect(result.appended.map((m) => m.role)).toEqual(["assistant", "user", "assistant"]);
    expect(result.appended.at(-1)).toEqual(closing(STOPPED_MARK));
    // and with nothing else done, nothing is kept
    const five = new AbortController();
    const nothing = setup([{ message: silent }, { before: () => five.abort(), error: ABORT() }], five.signal);
    expect((await nothing.run()).appended).toEqual([]);
  });

  it("bills the call that was stopped: its input as the stream reported it, its output from the text written", async () => {
    const stop = new AbortController();
    const snapshot = message([], null as never, { usage: { ...USAGE, input_tokens: 900, output_tokens: 1, cache_read_input_tokens: 5000 } });
    const { run, apiCalls } = setup([{ partial: ["x".repeat(400)], snapshot, before: () => stop.abort(), error: ABORT() }], stop.signal);
    await run();
    expect(apiCalls).toHaveLength(1);
    expect(apiCalls[0]).toMatchObject({ input_tokens: 900, cache_read_tokens: 5000, output_tokens: 100, stop_reason: "aborted" });
    // a stream that broke off before it reported anything bills nothing
    const early = new AbortController();
    const none = setup([{ before: () => early.abort(), error: ABORT() }], early.signal);
    await none.run();
    expect(none.apiCalls).toEqual([]);
  });

  it("is explained to the assistant in the words the conversation carries", () => {
    const prompt = systemBlocks().map((block) => block.text).join("\n");
    for (const mark of [STOPPED_MARK, TIMED_OUT_MARK]) expect(prompt).toContain(mark);
    expect(prompt).toContain("Do not take up a stopped reply again unless the participant asks");
  });

  it("drops the simulation's request", async () => {
    const stop = new AbortController();
    let seen: AbortSignal | undefined;
    const client = createSimClient({ baseUrl: "http://sim.internal", secret: "s", signal: stop.signal, fetchImpl: (async (_url: string, init: RequestInit) => {
      seen = init.signal ?? undefined;
      stop.abort();
      throw new DOMException("This operation was aborted", "AbortError");
    }) as never });
    const result = await client.simulate({} as never, 1, "");
    expect(seen?.aborted).toBe(true);
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});

describe("what the page does with a stopped reply", () => {
  it("learns the turn's id from the stream's first event", () => {
    const progress = applyEvent(startTurn(), { type: "start", turnId: "t1", conversationId: "c1" });
    expect(progress.started).toEqual({ turnId: "t1", conversationId: "c1" });
    expect(progress.blocks).toEqual([]);
    expect(startTurn().started).toBeNull();
  });

  it("asks until the server has stored the turn and takes its answer, and gives up after its tries", async () => {
    let asked = 0;
    expect(await waitSettled("t1", async () => (++asked >= 3 ? { blocks: null } : null), 10, 1)).toEqual({ blocks: null });
    expect(asked).toBe(3);
    expect(await waitSettled("t1", async () => null, 3, 1)).toBeNull();
    expect(await waitSettled("t1", async () => { throw new Error("offline"); }, 2, 1)).toBeNull();
  });

  it("shows Stop in place of Send while a reply is in progress", () => {
    const box = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(Composer, { value: "", onChange: () => {}, onSubmit: () => {}, onKeyDown: () => {}, disabled: true, maxLength: 100, inputRef: createRef<HTMLTextAreaElement>(), ...props } as never));
    const stop = box({ onStop: () => {} });
    expect(stop).toMatch(/<button type="button"[^>]*aria-label="Stop the reply"[^>]*>.*Stop<\/button>/);
    expect(stop).not.toContain(">Send<");
    expect(box({ onStop: () => {}, stopping: true })).toMatch(/<button type="button" disabled=""[^>]*aria-label="Stopping the reply"/);
    expect(box({})).toContain("Send");
    expect(box({})).not.toContain("Stop");
    expect(STOPPING).toBe("Stopping…");
  });

  it("settles a stopped reply by what the server kept, in the conversation it was sent in", () => {
    const chat = readFileSync("components/Chat.tsx", "utf8");
    const settle = /const settleStopped = async \(\) => \{[\s\S]*?\n    \};/.exec(chat)?.[0] ?? "";
    // the server's answer decides, never what the page had seen of the reply
    expect(settle).toContain("await waitSettled<Kept>(started.turnId");
    expect(settle).toContain("blocks: answer.blocks ?? null");
    expect(settle).toContain("{ id: started.turnId, userText, blocks, notice: kept.notice }");
    expect(settle).not.toContain("progress.blocks");
    // not into another conversation: the wait ends and nothing is shown once the participant has left this one
    expect(settle).toContain("if (left()) return { blocks: null, notice: null };");
    expect(settle.indexOf("if (left()) return;")).toBeLessThan(settle.indexOf("setTurns("));
    expect(chat).toContain("const left = () => shown.current !== sentIn;");
    expect(chat.match(/shown\.current\+\+/g)).toHaveLength(2);                     // a new or deleted conversation, and leaving the page
    // the wait gave up: say so; nothing kept: the typed message goes back, a pressed suggestion has none to give back
    expect(settle).toContain("fail(STOP_UNCONFIRMED)");
    expect(settle).toContain("setAttachNote(suggested ? STOPPED_EARLY : STOPPED_EARLY_TYPED)");
    expect(STOPPED_EARLY).not.toContain("box");
    expect(STOPPED_EARLY_TYPED).toContain("Your message is back in the box");
    expect(STOP_UNCONFIRMED).toContain("Reload the page");
    for (const piece of ["stopAsked.current = true", "inFlight.current?.abort()", "status: STOPPING"]) expect(chat).toContain(piece);
    expect(chat.match(/onStop=\{live \? stop : undefined\}/g)).toHaveLength(2);       // the welcome's box and the footer's
  });
});

describe("a stopped reply, stored", () => {
  const CONVERSATION = "11111111-1111-4111-8111-111111111111";
  const row = (id: string, stop: string, events: { kind: string; payload: Record<string, unknown> }[]) => ({ id, seq: 1, user_text: "Run it", stop, turn_events: events.map((event, seq) => ({ seq, ...event })) });

  it("is shown again when what it had done was kept, and not otherwise", async () => {
    const rows = [
      row("t1", "end_turn", [{ kind: "text", payload: { text: "Done." } }]),
      row("t2", "aborted", [{ kind: "text", payload: { text: "So far" } }, { kind: "notice", payload: { message: STOPPED_NOTICE } }]),
      row("t3", "aborted", [{ kind: "tool_use", payload: { id: "tu", name: "run_simulation", input: {} } }]),          // stored before a stopped reply was kept: the model never saw it
      row("t4", "aborted", [{ kind: "notice", payload: { message: "WEB ERROR: unavailable" } }]),
      row("t5", "aborted", [{ kind: "text", payload: { text: "Run 1" } }, { kind: "notice", payload: { message: TIME_LIMIT_NOTICE } }]),
    ];
    const { client } = fakeAdmin({ turns: [{ data: rows }] });
    const turns = await supabaseTurnStore(client).listForReplay(CONVERSATION);
    expect(turns.map((turn) => turn.id)).toEqual(["t1", "t2", "t5"]);
    expect(turns[1].blocks.at(-1)).toEqual({ kind: "notice", message: STOPPED_NOTICE });
    expect(KEPT_NOTICES).toEqual([STOPPED_NOTICE, TIME_LIMIT_NOTICE]);
  });

  it("can be asked after, by the participant whose turn it is: not stored yet, kept with its blocks, or dropped", async () => {
    const USER = { id: "22222222-2222-4222-8222-222222222222", email: "a@example.org" };
    const TURN = "33333333-3333-4333-8333-333333333333";
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
    const events = (list: { kind: string; payload: Record<string, unknown> }[]) => list.map((event, seq) => ({ seq, ...event }));
    const found = fakeAdmin({ turns: [
      { data: null },
      { data: { stop: "aborted", turn_events: events([{ kind: "thinking", payload: { summary: "secret" } }, { kind: "text", payload: { text: "So far" } }, { kind: "notice", payload: { message: STOPPED_NOTICE } }]) } },
      { data: { stop: "aborted", turn_events: events([{ kind: "tool_use", payload: { id: "tu", name: "run_simulation", input: {} } }]) } },
      { data: { stop: "max_tokens", turn_events: events([{ kind: "text", payload: { text: "Long" } }]) } },
      { data: { stop: "refusal", turn_events: [] } },
    ] });
    vi.mocked(adminClient).mockReturnValue(found.client);
    const ask = async (id: string) => GET(new Request(`http://localhost/api/turns/${id}`), { params: Promise.resolve({ id }) });
    const first = await ask(TURN);
    expect([first.status, first.headers.get("cache-control"), await first.json()]).toEqual([200, "no-store", { stored: false }]);
    expect(callOn(found.recorded, "turns", "select")).toEqual(["stop, turn_events(seq, kind, payload), conversations!inner(user_id)"]);
    expect(found.recorded[0].calls.filter(([method]) => method === "eq").map(([, args]) => args)).toEqual([["id", TURN], ["conversations.user_id", USER.id]]);
    // kept: the blocks the conversation's page would show, the thinking left out
    expect(await (await ask(TURN)).json()).toEqual({ stored: true, blocks: [{ kind: "text", text: "So far" }, { kind: "notice", message: STOPPED_NOTICE }], notice: null });
    // stopped with nothing kept, and a turn that was dropped: stored, nothing to show
    expect(await (await ask(TURN)).json()).toEqual({ stored: true, blocks: null, notice: null });
    // Stop pressed as the reply ended: the turn stands as it ended
    expect(await (await ask(TURN)).json()).toEqual({ stored: true, blocks: [{ kind: "text", text: "Long" }], notice: CUT_OFF_NOTICE });
    expect(await (await ask(TURN)).json()).toEqual({ stored: true, blocks: null, notice: null });
    expect((await ask("not-an-id")).status).toBe(404);
    vi.mocked(adminClient).mockReturnValue(fakeAdmin({ turns: [{ error: { message: "down" } }] }).client);
    expect((await ask(TURN)).status).toBe(500);
  });
});
