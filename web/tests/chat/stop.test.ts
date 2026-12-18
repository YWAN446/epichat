/** Stopping a reply (manual testing, 2026-12-15: "there is no way to stop"): the Stop button, and what is kept of a reply that was stopped or ran out of time. */
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/participant.server", () => ({ requireParticipant: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));

import { POST } from "@/app/api/turns/[id]/stop/route";
import { Composer } from "@/components/Composer";
import { KEPT_CODES, type TurnEvent } from "@/lib/chat/events";
import { systemBlocks } from "@/lib/chat/prompt";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TIME_LIMIT, WEB_TOOLS, runTurn, type TurnArgs } from "@/lib/chat/runTurn";
import { STOP_WAIT_MS, applyEvent, startTurn } from "@/lib/client/turn";
import { en } from "@/lib/i18n/catalogue/en";
import { loadSettings } from "@/lib/config";
import { KEPT_NOTICES, supabaseTurnStore, type ApiCall } from "@/lib/db/turns";
import { es } from "@/lib/i18n/catalogue/es";
import { requireParticipant } from "@/lib/participant.server";
import { createSimClient } from "@/lib/sim/client";
import { adminClient } from "@/lib/supabase/admin";
import { createTestDb } from "../db/helpers";
import { fakeAdmin } from "../helpers/fakeAdmin";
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
    onEvent: (event) => events.push(event), texts: en,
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
    const prompt = systemBlocks("en", ["en"]).map((block) => block.text).join("\n");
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
  it("shows nothing for the stream's first event, which only names the turn", () => {
    const before = startTurn();
    expect(applyEvent(before, { type: "start", turnId: "t1", conversationId: "c1" })).toEqual(before);
  });

  it("shows Stop in place of Send while a reply is in progress", () => {
    const box = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(Composer, { value: "", onChange: () => {}, onSubmit: () => {}, onKeyDown: () => {}, disabled: true, maxLength: 100, inputRef: createRef<HTMLTextAreaElement>(), ...props } as never));
    const stop = box({ onStop: () => {} });
    expect(stop).toMatch(/<button type="button"[^>]*aria-label="Stop the reply"[^>]*>.*Stop<\/button>/);
    expect(stop).not.toContain(">Send<");
    expect(box({ onStop: () => {}, stopping: true })).toMatch(/<button type="button" disabled=""[^>]*aria-label="Stopping the reply"/);
    expect(box({})).toContain("Send");
    expect(box({})).not.toContain("Stop");
  });

  it("asks the server to stop, and lets the reply end through its own stream", () => {
    const chat = readFileSync("components/Chat.tsx", "utf8");
    const stop = /function stop\(\) \{[\s\S]*?\n  \}/.exec(chat)?.[0] ?? "";
    const ask = /async function askToStop\(turnId: string\) \{[\s\S]*?\n  \}/.exec(chat)?.[0] ?? "";
    // the request names the reply; pressed before the stream has named it, it is made when the name comes
    expect(stop).toContain("if (liveTurn.current) void askToStop(liveTurn.current);");
    expect(chat).toContain("if (stopAsked.current) void askToStop(event.turnId);");
    expect(ask).toContain("fetch(`/api/turns/${turnId}/stop`, { method: \"POST\" })");
    // the page does not drop the reply's stream: on Vercel the server would not notice, and the reply would run to its end
    expect(stop).not.toContain("abort");
    expect(ask.replace(/setTimeout\(\(\) => \{[\s\S]*?\}, STOP_WAIT_MS\);/, "")).not.toContain("abort");      // only the fallback below lets go of it
    // a request that did not get through says so, and Stop can be pressed again
    expect(ask).toContain('setAttachNote({ kind: "stop_failed", text: t.reply.stopFailed });');
    expect(ask).toContain("setStopping(false)");
    expect(en.chat.reply.stopFailed).toContain("could not be stopped");
    // that note belongs to one reply: gone when Stop is pressed again, and when the reply ends; told apart by its kind, not its words
    expect(stop).toContain('setAttachNote((note) => (note?.kind === "stop_failed" ? null : note));');
    expect(chat.match(/setAttachNote\(\(note\) => \(note\?\.kind === "stop_failed" \? null : note\)\);/g)).toHaveLength(2);
    // a reply that was asked to stop and does not end (a stalled connection) is let go of, and the page says so
    expect(ask).toContain("stopWait.current.timer ??= setTimeout(");
    expect(ask).toContain("}, STOP_WAIT_MS);");
    expect(chat.match(/if \(stopWait\.current\.ranOut\) fail\(ownProblem\(t\.reply\.stopSlow\)\);/g)).toHaveLength(2);     // the stream ended, or broke
    expect(chat).toContain("if (stopWait.current.timer) clearTimeout(stopWait.current.timer);");
    expect(STOP_WAIT_MS).toBe(45_000);
    expect(en.chat.reply.stopSlow).toContain("Reload the page");
    // nothing kept: not shown as a failure; a typed message goes back, a pressed suggestion has none to give back
    expect(chat).toContain('progress.result?.code === "stopped_nothing"');
    expect(chat).toContain('setAttachNote({ kind: "stopped", text: suggested ? t.reply.stoppedNothing : t.reply.backInTheBox(t.reply.stoppedNothing) });');
    expect(en.chat.reply.backInTheBox(en.chat.reply.stoppedNothing)).toBe("Stopped before anything was done. Your message is back in the box.");
    expect(chat.match(/onStop=\{live \? stop : undefined\}/g)).toHaveLength(2);       // the welcome's box and the footer's
  });
});

describe("a stopped reply, stored", () => {
  // the notices' English sentences, as turns stored before notices had codes hold them
  const STOPPED_NOTICE = en.problems.notices.stopped;
  const TIME_LIMIT_NOTICE = en.problems.notices.time_limit;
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

  it("shows a stopped turn stored with a code, whatever its sentence says; one stored before codes still counts by its sentence", async () => {
    const shown = async (events: { kind: string; payload: Record<string, unknown> }[]) => {
      const { client } = fakeAdmin({ turns: [{ data: [row("t1", "aborted", events)] }] });
      return (await supabaseTurnStore(client).listForReplay(CONVERSATION)).map((turn) => turn.id);
    };
    const notice = (payload: Record<string, unknown>) => [{ kind: "notice", payload }];
    expect(await shown(notice({ message: "Se detuvo esta respuesta.", code: "stopped" }))).toEqual(["t1"]);
    expect(await shown(notice({ message: "Se acabó el tiempo.", code: "time_limit" }))).toEqual(["t1"]);
    expect(await shown(notice({ message: STOPPED_NOTICE, code: "something_else" }))).toEqual([]);      // a code decides, not the sentence beside it
    expect(await shown(notice({ message: STOPPED_NOTICE }))).toEqual(["t1"]);
    expect(await shown(notice({ message: STOPPED_NOTICE, code: null }))).toEqual(["t1"]);      // a stored null is no code: the sentence decides
    expect(await shown(notice({ message: TIME_LIMIT_NOTICE }))).toEqual(["t1"]);
    expect(await shown(notice({ message: "Something else." }))).toEqual([]);
    expect(KEPT_CODES).toEqual(["stopped", "time_limit"]);
  });

  it("knows a notice stored in Spanish by its code, and one stored in English without a code by its sentence; each keeps its language", async () => {
    const { client } = fakeAdmin({
      turns: [{
        data: [
          row("t1", "aborted", [{ kind: "text", payload: { text: "Hasta aquí" } }, { kind: "notice", payload: { message: es.problems.notices.stopped, code: "stopped", language: "es" } }]),
          row("t2", "aborted", [{ kind: "text", payload: { text: "So far" } }, { kind: "notice", payload: { message: "This reply was stopped before it finished. What it had done up to here is kept." } }]),
          row("t3", "aborted", [{ kind: "notice", payload: { message: es.problems.notices.stopped, language: "es" } }]),       // a Spanish sentence without its code: not known
        ],
      }],
    });
    const turns = await supabaseTurnStore(client).listForReplay(CONVERSATION);
    expect(turns.map((turn) => turn.id)).toEqual(["t1", "t2"]);
    expect(turns[0].blocks.at(-1)).toEqual({ kind: "notice", message: es.problems.notices.stopped, code: "stopped", language: "es" });
    expect(turns[1].blocks.at(-1)).toEqual({ kind: "notice", message: STOPPED_NOTICE });
  });

  it("is asked for by its participant, and heeded only for them", async () => {
    const USER = { id: "22222222-2222-4222-8222-222222222222", email: "a@example.org" };
    const TURN = "33333333-3333-4333-8333-333333333333";
    vi.mocked(requireParticipant).mockResolvedValue({ ok: true, user: USER, settings: loadSettings({}) });
    const admin = fakeAdmin({ turn_stops: [{ data: null }, { error: { message: "relation \"turn_stops\" does not exist" } }, { data: { turn_id: TURN } }, { data: null }] });
    vi.mocked(adminClient).mockReturnValue(admin.client);
    const ask = async (id: string) => POST(new Request(`http://localhost/api/turns/${id}/stop`, { method: "POST" }), { params: Promise.resolve({ id }) });
    expect((await ask(TURN)).status).toBe(204);
    expect(admin.recorded[0].calls).toEqual([["upsert", [{ turn_id: TURN, user_id: USER.id }, { onConflict: "turn_id", ignoreDuplicates: true }]]]);
    // the table is not there yet (the migration was not run): the page is told the reply could not be stopped
    const failed = await ask(TURN);
    expect([failed.status, (await failed.json()).message]).toEqual([503, "The reply could not be stopped."]);
    expect((await ask("not-an-id")).status).toBe(404);
    // the reply's function reads the request by the turn and the participant
    const store = supabaseTurnStore(admin.client);
    expect(await store.stopRequested(TURN, USER.id)).toBe(true);
    expect(admin.recorded.at(-1)!.calls.filter(([method]) => method === "eq").map(([, args]) => args)).toEqual([["turn_id", TURN], ["user_id", USER.id]]);
    expect(await store.stopRequested(TURN, "someone-else")).toBe(false);
    // signed out, or not a participant: the gate answers
    vi.mocked(requireParticipant).mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await ask(TURN)).status).toBe(401);
  });

  it("is asked for in a table of its own (0012), which the deploy notes name", async () => {
    const db = await createTestDb();
    const TURN = "33333333-3333-4333-8333-333333333333";
    const USER = "22222222-2222-4222-8222-222222222222";
    await db.query("insert into turn_stops (turn_id, user_id) values ($1, $2)", [TURN, USER]);
    await db.query("insert into turn_stops (turn_id, user_id) values ($1, $2) on conflict (turn_id) do nothing", [TURN, USER]);     // asked twice: one request
    const { rows } = await db.query<{ n: number; at: string | null }>("select count(*)::int as n, min(at)::text as at from turn_stops where turn_id = $1 and user_id = $2", [TURN, USER]);
    expect(rows[0].n).toBe(1);
    expect(rows[0].at).not.toBeNull();
    await db.exec(readFileSync("supabase/migrations/0012_turn_stops.sql", "utf8"));        // can be applied twice
    expect((await db.query<{ n: number }>("select count(*)::int as n from turn_stops")).rows[0].n).toBe(1);
    expect(readFileSync("docs/DEPLOY.md", "utf8")).toContain("0012_turn_stops.sql");
    // the reply's function does not stop a turn that has ended while it was looking
    expect(readFileSync("app/api/chat/route.ts", "utf8")).toContain("stopRequested(turnId, user.id).catch(() => false)) && working) stopped.abort();");
  });

  it("is told to the page when nothing was kept", () => {
    expect(en.chat.reply.stoppedNothing).toBe("Stopped before anything was done.");      // the page says it in its own language (chat.reply)
  });
});
