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
import { KEPT_NOTICES, STOPPED_NOTICE, TIME_LIMIT_NOTICE, type Block, type TurnEvent } from "@/lib/chat/events";
import { systemBlocks } from "@/lib/chat/prompt";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TIME_LIMIT, WEB_TOOLS, runTurn, type TurnArgs } from "@/lib/chat/runTurn";
import { STOPPED_EARLY, STOPPING, applyEvent, startTurn, stoppedBlocks, waitStored } from "@/lib/client/turn";
import { loadSettings } from "@/lib/config";
import { supabaseTurnStore, type ApiCall } from "@/lib/db/turns";
import { requireParticipant } from "@/lib/participant.server";
import { createSimClient } from "@/lib/sim/client";
import { adminClient } from "@/lib/supabase/admin";
import { callOn, fakeAdmin } from "../helpers/fakeAdmin";
import { fakeClient, message, textBlock, thinkingBlock, toolUse, type Step } from "./helpers";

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

  it("marks a reply that ran out of time differently, and leaves a paused message as the last word", async () => {
    const stop = new AbortController();
    const timed = setup([{ partial: ["So far"], before: () => stop.abort(TIME_LIMIT), error: ABORT() }], stop.signal);
    expect((await timed.run()).appended).toEqual([{ role: "assistant", content: [{ type: "text", text: `So far\n\n${TIMED_OUT_MARK}` }] }]);
    const later = new AbortController();
    const paused = message([textBlock("Searching")], "pause_turn");
    const resumed = setup([{ message: paused }, { before: () => later.abort(), error: ABORT() }], later.signal);
    expect((await resumed.run()).appended).toEqual([{ role: "assistant", content: paused.content }]);     // two assistant messages in a row would not be a conversation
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
  const run: Block = { kind: "tool_result", id: "tu_1", name: "run_simulation", ok: true, payload: { kind: "tool_error", message: "x" } };

  it("learns the turn's id from the stream's first event", () => {
    const progress = applyEvent(startTurn(), { type: "start", turnId: "t1", conversationId: "c1" });
    expect(progress.started).toEqual({ turnId: "t1", conversationId: "c1" });
    expect(progress.blocks).toEqual([]);
    expect(startTurn().started).toBeNull();
  });

  it("keeps a reply that wrote something or finished a tool call, with the notice the server stores, and gives back one that had done nothing", () => {
    expect(stoppedBlocks([])).toBeNull();
    expect(stoppedBlocks([{ kind: "tool_use", id: "tu_1", name: "run_simulation", input: {} }, { kind: "stage", stage: "run" }])).toBeNull();
    expect(stoppedBlocks([{ kind: "text", text: "  " }])).toBeNull();
    expect(stoppedBlocks([{ kind: "text", text: "So far" }])).toEqual([{ kind: "text", text: "So far" }, { kind: "notice", message: STOPPED_NOTICE }]);
    // a tool call still running is left out; a finished one stays
    const blocks: Block[] = [{ kind: "tool_use", id: "tu_1", name: "run_simulation", input: {} }, run, { kind: "tool_use", id: "tu_2", name: "export_report", input: {} }];
    expect(stoppedBlocks(blocks)).toEqual([blocks[0], run, { kind: "notice", message: STOPPED_NOTICE }]);
    expect(KEPT_NOTICES).toEqual([STOPPED_NOTICE, TIME_LIMIT_NOTICE]);
  });

  it("waits until the server has stored the turn, and gives up after its tries", async () => {
    let asked = 0;
    expect(await waitStored("t1", async () => ++asked >= 3, 10, 1)).toBe(true);
    expect(asked).toBe(3);
    expect(await waitStored("t1", async () => false, 3, 1)).toBe(false);
    expect(await waitStored("t1", async () => { throw new Error("offline"); }, 2, 1)).toBe(false);
  });

  it("shows Stop in place of Send while a reply is in progress", () => {
    const box = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(Composer, { value: "", onChange: () => {}, onSubmit: () => {}, onKeyDown: () => {}, disabled: true, maxLength: 100, inputRef: createRef<HTMLTextAreaElement>(), ...props } as never));
    const stop = box({ onStop: () => {} });
    expect(stop).toMatch(/<button type="button"[^>]*aria-label="Stop the reply"[^>]*>.*Stop<\/button>/);
    expect(stop).not.toContain(">Send<");
    expect(box({ onStop: () => {}, stopping: true })).toMatch(/<button type="button" disabled=""[^>]*aria-label="Stopping the reply"/);
    expect(box({})).toContain("Send");
    expect(box({})).not.toContain("Stop");
    const chat = readFileSync("components/Chat.tsx", "utf8");
    for (const piece of ["onStop={live ? stop : undefined}", "stopAsked.current = true", "inFlight.current?.abort()", "await waitStored(started.turnId", "stoppedBlocks(progress.blocks)", "setAttachNote(STOPPED_EARLY)", "status: STOPPING"]) expect(chat).toContain(piece);
    expect(chat.match(/onStop=\{live \? stop : undefined\}/g)).toHaveLength(2);       // the welcome's box and the footer's
    expect(STOPPING).toBe("Stopping…");
    expect(STOPPED_EARLY).toContain("Your message is back in the box");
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
  });

  it("can be asked after, by the participant whose turn it is", async () => {
    const USER = { id: "22222222-2222-4222-8222-222222222222", email: "a@example.org" };
    const TURN = "33333333-3333-4333-8333-333333333333";
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
    const found = fakeAdmin({ turns: [{ data: { id: TURN } }, { data: null }] });
    vi.mocked(adminClient).mockReturnValue(found.client);
    const ask = async (id: string) => GET(new Request(`http://localhost/api/turns/${id}`), { params: Promise.resolve({ id }) });
    const yes = await ask(TURN);
    expect([yes.status, await yes.json()]).toEqual([200, { stored: true }]);
    expect(callOn(found.recorded, "turns", "select")).toEqual(["id, conversations!inner(user_id)"]);
    expect(found.recorded[0].calls.filter(([method]) => method === "eq").map(([, args]) => args)).toEqual([["id", TURN], ["conversations.user_id", USER.id]]);
    expect(await (await ask(TURN)).json()).toEqual({ stored: false });
    expect((await ask("not-an-id")).status).toBe(404);
    vi.mocked(adminClient).mockReturnValue(fakeAdmin({ turns: [{ error: { message: "down" } }] }).client);
    expect((await ask(TURN)).status).toBe(500);
  });
});
