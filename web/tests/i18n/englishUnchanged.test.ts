import { readdirSync, readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { COUNTS_CALLS, COUNTS_CASES, FIT_BRANCHES, FIT_RUNS, FULL_PROFILE, MEMORIES, REFERENCE_CASES, TOOL_STEPS, WHAT_IF_PAYLOADS, conversation, markup, recorded, screens } from "../helpers/screens";
import { fakeAdmin } from "../helpers/fakeAdmin";
import { BARE_NUMBERS, NARROW_COUNTS, leaves } from "../helpers/i18n";
import { searchError } from "../chat/helpers";
import { FIXTURE } from "../report/fixture";
import { POST as readCounts } from "@/app/api/counts/read/route";
import { GET as diseaseReferences } from "@/app/api/diseases/[key]/references/route";
import { DELETE as removeMemory } from "@/app/api/memories/[id]/route";
import { GET as listMemories, POST as addMemory } from "@/app/api/memories/route";
import { GET as readProfile } from "@/app/api/profile/route";
import { POST as setUpProfile } from "@/app/api/profile/setup/route";
import { GET as readReport } from "@/app/api/reports/[id]/route";
import { GET as readRun } from "@/app/api/runs/[id]/route";
import { GET as readScript } from "@/app/api/runs/[id]/script/route";
import { POST as share } from "@/app/api/shares/route";
import { POST as stopTurn } from "@/app/api/turns/[id]/stop/route";
import { STOPPED_NOTHING, STOPPED_NOTICE, TIME_LIMIT_NOTHING, TIME_LIMIT_NOTICE } from "@/lib/chat/events";
import { CONVERSATION_INVALID, CONVERSATION_NOT_FOUND, CUT_OFF_NOTICE, DISCARD_MESSAGES, UNAVAILABLE } from "@/lib/chat/handleChat";
import { systemBlocks } from "@/lib/chat/prompt";
import { parseChatRequest } from "@/lib/chat/request";
import { STOPPED_MARK, STOPPED_TOOL, TIMED_OUT_MARK, TOOL_LIMIT_RESULT, eventOfBlock } from "@/lib/chat/runTurn";
import { draftsOf } from "@/lib/client/drafts";
import { referenceMessage } from "@/lib/client/references";
import { tryNextLabels } from "@/lib/client/tryNext";
import { statusText } from "@/lib/client/turn";
import { introQuestions } from "@/lib/client/welcome";
import { loadSettings } from "@/lib/config";
import { readCountsImage } from "@/lib/counts/readImage";
import { countsBlock, parseTable, type CountsSource } from "@/lib/counts/table";
import { en } from "@/lib/i18n/catalogue/en";
import { examplesFor } from "@/lib/i18n/examples";
import { MARK_OPEN } from "@/lib/i18n/marks";
import { apiRefusal } from "@/lib/participant";
import { aboutBlock } from "@/lib/profile/about";
import { composeReport } from "@/lib/report/compose";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import { calibrationNotes, type CalibrationResult } from "@/lib/sim/calibration";
import { createSimClient, type SimSuccess } from "@/lib/sim/client";
import { validateParams, withR0, type SimParams } from "@/lib/sim/params";
import { scriptSources } from "@/lib/sim/scriptSources";
import { adminClient } from "@/lib/supabase/admin";
import { rateNotInCounts } from "@/lib/tools/shared";
import type { RunPayload, ToolOutcome } from "@/lib/tools/types";
import { capMessage } from "@/lib/usage";

// the routes' database, simulation service and picture reader are fakes (as in tests/api/); the participant is screens.ts's
vi.mock("@/lib/supabase/admin", () => ({ adminClient: vi.fn() }));
vi.mock("@/lib/sim/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/sim/client")>()), createSimClient: vi.fn() }));
vi.mock("@/lib/counts/readImage", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/counts/readImage")>()), readCountsImage: vi.fn() }));

// The builders the catalogue will take over, each called in one place only.
const notesOf = (c: CalibrationResult) => calibrationNotes(en, c);
const rateWarning = (p: SimParams) => rateNotInCounts(en, p);
const referenceOf = (r: (typeof REFERENCE_CASES)[number]) => referenceMessage(en, r.parameter, r.index, r.ref, r.unit, r.disease);
const countsOf = (raw: string, from: { name: string; source: CountsSource }) => countsBlock(en, parseTable(raw)!, from);

/** What the assistant reads of a tool's result; a held run also shows the person a message of its own, which is added. */
function toolText(outcome: ToolOutcome): string {
  const shown = outcome.payload?.kind === "tool_error" ? outcome.payload.message : null;
  return shown !== null && shown !== outcome.content ? `${outcome.content}\n\n${shown}` : outcome.content;
}

// Each tool, at each place it uses a builder the catalogue will take over, in a conversation made once (tests/helpers/screens.ts).
const TOOL_CALLS: [string, () => Promise<ToolOutcome>][] = TOOL_STEPS.map((label) => [label, async () => (await conversation()).steps.find((step) => step.label === label)!.outcome]);

const SCREENS = await screens("en");
/** The recordings besides the tools' and the screens'. */
const OTHERS = ["system.txt", "about.txt", "status.txt", "report.md.txt", "report.html.txt", "report-conversation.md.txt", "report-conversation.html.txt", "report-library.md.txt", "report-library.html.txt", "script.txt", "notes.txt", "warnings-built-directly.txt", "messages.txt", "buttons.txt"];

/** The static pieces of the string literals and templates in a stretch of TypeScript, comments left out. */
function literalPieces(source: string): string[] {
  const pieces: string[] = [];
  let i = 0;
  const template = () => {
    let piece = "";
    while (i < source.length) {
      if (source[i] === "`") break;
      if (source[i] === "$" && source[i + 1] === "{") {
        pieces.push(piece);
        piece = "";
        i += 2;
        code("}");
        continue;
      }
      piece += source[i] === "\\" ? source[++i] : source[i];
      i += 1;
    }
    i += 1;
    pieces.push(piece);
  };
  function code(close?: string) {
    let depth = 0;
    while (i < source.length) {
      const ch = source[i];
      if (ch === "/" && source[i + 1] === "/") i = source.indexOf("\n", i);
      else if (ch === "/" && source[i + 1] === "*") i = source.indexOf("*/", i) + 2;
      else if (ch === '"' || ch === "'") {
        let end = i + 1;
        while (source[end] !== ch) end += source[end] === "\\" ? 2 : 1;
        pieces.push(source.slice(i + 1, end));
        i = end + 1;
      } else if (ch === "`") {
        i += 1;
        template();
      } else {
        if (close && ch === "{") depth += 1;
        if (close && ch === "}" && depth-- === 0) {
          i += 1;
          return;
        }
        i += 1;
      }
    }
  }
  code();
  return pieces;
}

const CALIBRATION_SOURCE = readFileSync(new URL("../../lib/sim/calibration.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
/** calibrationNotes: from its comment to calibrationTold's (each found, checked below). */
const NOTES_FROM = CALIBRATION_SOURCE.indexOf("/** What a reader needs beside the fitted numbers");
const NOTES_TO = CALIBRATION_SOURCE.indexOf("/** What the assistant reads after a run");
const NOTES_SOURCE = CALIBRATION_SOURCE.slice(NOTES_FROM, NOTES_TO);

/**
 * The forms an entry of a fit's notes writes: a text as it is, a function called with each of its examples
 * (lib/i18n/examples.ts), every value a mark but an entry of the same notes, which stays as it is. So each option, setting
 * and name is reached in the lists that hold it, one, two or three of them joined. A form a number chooses (a day or days)
 * is in COUNTED. Each form is labelled by its key, and a function's by the first example that writes it (#1 is the first).
 */
function formsOf(key: string, entry: unknown, examples: unknown, own: ReadonlySet<string>): [label: string, form: string][] {
  if (typeof entry === "string") return [[key, entry]];
  const write = entry as (...values: unknown[]) => string;
  const mark = (value: unknown) => (typeof value === "string" && own.has(value) ? value : MARK_OPEN);
  const forms = new Map<string, string>();
  (examples as unknown[][]).forEach((args, i) => {
    const form = write(...args.map((value) => (Array.isArray(value) ? value.map(mark) : mark(value))));
    if (!forms.has(form)) forms.set(form, `${key}#${i + 1}`);
  });
  return [...forms].map(([form, label]) => [label, form]);
}

/** Lists of numbers by entry and place, read at any key. */
type Places = Record<string, Record<number, string> | undefined>;

/**
 * The forms of an entry of a fit's notes with each number it counts at 1, the other values marks as in formsOf: the singular
 * of the noun after it ("1 day"), which a mark does not write. A number of NARROW_COUNTS (never 1) or BARE_NUMBERS (no noun)
 * has none. Each form is labelled by its key and the place of the number.
 */
function onesOf(key: string, entry: unknown, examples: unknown, own: ReadonlySet<string>): [label: string, form: string][] {
  if (typeof entry === "string") return [];
  const write = entry as (...values: unknown[]) => string;
  const mark = (value: unknown) => (typeof value === "string" && own.has(value) ? value : MARK_OPEN);
  const at = `notes.fit.${key}`;
  const forms = new Map<string, string>();
  for (const args of examples as unknown[][]) {
    args.forEach((value, place) => {
      if (typeof value !== "number" || (NARROW_COUNTS as Places)[at]?.[place] !== undefined || (BARE_NUMBERS as Places)[at]?.[place] !== undefined) return;
      const form = write(...args.map((other, i) => (i === place ? 1 : Array.isArray(other) ? other.map(mark) : mark(other))));
      if (!forms.has(form)) forms.set(form, `${key}(${place})`);
    });
  }
  return [...forms].map(([form, label]) => [label, form]);
}

/** A form as a pattern: its words in order, a value anywhere between them within one note (a line of notes.txt, a string of the JSON the assistant reads). */
const asPattern = (form: string) => new RegExp(form.split(new RegExp(`${MARK_OPEN}|NaN`)).map((words) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join('[^"\\n]+?'));

/**
 * The forms of a fit's notes that what the assistant reads after the fitted runs (FIT_RUNS) does not reach, each a
 * combination of choices that notes.txt records (FIT_BRANCHES). Checked to be missing from the runs, so that the list
 * follows them.
 */
const NOTES_ONLY = [
  // the options of a curve far from its counts, but the cases' two, the deaths' shares and the case counts with none
  ...["far.counts#2", "far.counts#3", "far.counts#4", "far.counts#5", "far.counts#6", "far.caseCounts#1", "far.caseCounts#3", "far.caseCounts#4"],
  ...["consider#3", "consider#4", "consider#5"],
  // the first periods left out, by series and period, but a week of the cases, 3-day periods and days
  ...["leftOut.cases.day", "leftOut.cases.ofDays#1", "leftOut.cases.weeks#1", "leftOut.deaths.day", "leftOut.deaths.week", "leftOut.deaths.weeks#1", "leftOut.deaths.ofDaysPlural#1"],
  // the deaths' shares taken as set, but the infections' alone and the symptomatic infections' beside a share reported
  ...["deaths.taken.symptomatic", "deaths.takenReported.infections#1"],
  // the values at an edge, but the seed alone and the R₀ with the reporting rate
  ...["edge.text#3", "edge.text#4"],
  // a sampler's interval, by whether it held the scatter and how approximate it was, and the settings it does not cover
  ...["sampler.covers.fewerDraws", "sampler.coversHeld.unsettled", "sampler.notCovered#1", "sampler.notCovered#4"],
];

/** The numbers the fit's notes count, each recorded at 1 in notes.txt (onesOf). */
const COUNTED_AT_ONE = [
  "caseDelay.mean(0)", "caseDelay.spread(0)", "deaths.delayFitted.mean(0)", "deaths.delayFitted.spread(0)", "deaths.delaySet.mean(0)", "deaths.delaySet.spread(0)",
  "generation(0)", "normal.widened(0)",
];

/** The forms of a counted noun the English entries choose between, each as the notes write it. */
const COUNTED = ["for 1 count beyond", "for 4 counts beyond", "the deaths: 1 day, a spread", "the deaths: 30 days, a spread"];

describe("what English says today, word for word", () => {
  it.each(TOOL_CALLS)("the assistant reads the same result of %s", async (name, call) => recorded(`tool-${name}.txt`, toolText(await call())));

  // each combination of the choices in the counts' warnings is in the call made for it, so a recording cannot lose one unnoticed
  it.each(COUNTS_CALLS)("%s says the variant it is for", async (label, _input, says) => {
    const { content } = (await conversation()).steps.find((step) => step.label === label)!.outcome;
    for (const words of says) expect(content, words).toContain(words);
  });

  it("the assistant's instructions and the About block", () => {
    recorded("system.txt", systemBlocks("en").map((block) => block.text).join("\n\n"));
    recorded("about.txt", aboutBlock(FULL_PROFILE, MEMORIES)!);
  });

  it("the report, as Markdown and as HTML", async () => {
    const report = composeReport(FIXTURE, new Date("2026-10-09T15:00:00Z"));
    recorded("report.md.txt", renderMarkdown(report));
    recorded("report.html.txt", renderHtml(report));
    // the conversations' reports: a calibration, every measure, replicates; a library model, fitted start and delay, infections per person, a run unfinished
    const { report: written, libraryReport } = await conversation();
    recorded("report-conversation.md.txt", renderMarkdown(written));
    recorded("report-conversation.html.txt", renderHtml(written));
    recorded("report-library.md.txt", renderMarkdown(libraryReport));
    recorded("report-library.html.txt", renderHtml(libraryReport));
  });

  it("the sources written into the downloaded script", async () => {
    const run = (await conversation()).runs[1];
    // measles as the database has it: each value still the database's names its source
    const valid = validateParams({ schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 12 }, dur_inf: { mean_days: 8 }, p_death: 0.015 } });
    if (!valid.ok) throw new Error(valid.error);
    const measles = withR0(valid.params, 15);
    const sources = [...scriptSources(run.dataSources, (run.result as SimSuccess).effective_params, "measles"), ...scriptSources([], measles, "measles")];
    recorded("script.txt", JSON.stringify(sources, null, 2));
  });

  // the status line and the reply's own messages show only while a reply runs or after it fails, where a static render does not reach
  it("the status line while a reply runs, and what is said when a reply fails or will not stop", () => {
    const statuses = Object.keys(en.activity.status.tools).map((tool) => `${tool}: ${statusText(en, { tool })}`);
    recorded("status.txt", [statusText(en, "thinking"), ...statuses, `an unknown tool: ${statusText(en, { tool: "something_new" })}`, en.chat.reply.interrupted, en.chat.reply.stopFailed, en.chat.reply.stopSlow].join("\n"));
  });

  describe("a fit's notes (calibrationNotes), one result per branch", () => {
    it("reads the same", () => {
      recorded("notes.txt", FIT_BRANCHES.map(([name, fit]) => [`== ${name}`, ...notesOf(fit).map((note) => `- ${note}`)].join("\n")).join("\n\n"));
    });

    // every entry of the fit's notes (notes.fit) in each of its forms, both in notes.txt and, but NOTES_ONLY, in what the
    // assistant reads after a fitted run; calibrationNotes itself writes no text, only the keys it compares and picks (caseCounts),
    // and pushes its notes in 23 places, so a new place (a new condition, even for entries already reached) needs its count here
    // and a result in notes.txt
    it("reaches every entry in each of its forms, both in notes.txt and in what the assistant reads after a fitted run", async () => {
      expect(NOTES_FROM).toBeGreaterThan(0);
      expect(NOTES_TO).toBeGreaterThan(NOTES_FROM);
      expect(NOTES_SOURCE).toContain("export function calibrationNotes(t: Catalogue, c: CalibrationResult): string[] {");
      expect(NOTES_SOURCE.match(/notes\.push\(/g)).toHaveLength(23);
      expect(literalPieces(NOTES_SOURCE).filter((piece) => !/^[a-z][A-Za-z0-9_]*$/.test(piece))).toEqual([]);
      const entries = leaves(en.notes.fit);
      const own = new Set(entries.flatMap(([, entry]) => (typeof entry === "string" ? [entry] : [])));
      const examples = examplesFor(en).notes.fit as Record<string, unknown>;
      const examplesOf = (key: string) => key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], examples);
      const forms = entries.flatMap(([key, entry]) => formsOf(key, entry, examplesOf(key), own));
      expect(entries).toHaveLength(90);
      expect(forms.length).toBeGreaterThan(entries.length);
      const notes = readFileSync(new URL("../fixtures/english/notes.txt", import.meta.url), "utf8");
      const { steps } = await conversation();
      const told = FIT_RUNS.map(([label]) => steps.find((step) => step.label === label)!.outcome.content).join("\n");
      expect(forms.filter(([, form]) => !asPattern(form).test(notes)).map(([label, form]) => `${label}: ${form}`)).toEqual([]);
      expect(forms.filter(([, form]) => !asPattern(form).test(told)).map(([label]) => label)).toEqual(NOTES_ONLY);
      for (const words of COUNTED) {
        expect(notes, words).toContain(words);
        expect(told, words).toContain(words);
      }
      const ones = entries.flatMap(([key, entry]) => onesOf(key, entry, examplesOf(key), own));
      expect(ones.map(([label]) => label)).toEqual(COUNTED_AT_ONE);
      expect(ones.filter(([, form]) => !asPattern(form).test(notes)).map(([label, form]) => `${label}: ${form}`)).toEqual([]);
    });
  });

  // a day counted as one, which no recording shows in these entries (the fit's notes have theirs in notes.txt); the
  // literature's notes write "1 days" as Python's check_params does, which tests/sim/parity.test.ts holds them to
  it("a delay and a measure's start of one day", () => {
    const late = "after a person becomes infectious, but the infectious period is 1 day on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.";
    expect([
      en.parameters.calibration.caseDelay(1),
      en.parameters.calibration.deathDelay(1),
      en.data.calibration.caseDelay(1),
      en.data.calibration.caseDelaySpread(1, 0.5),
      en.data.calibration.deathDelaySpread(1, 0.5),
      en.notes.late.treatment(1, 1),
      en.notes.late.isolation(1, 1),
    ]).toEqual([
      "cases 1 day after infection",
      "deaths 1 day after the infectious period",
      "cases reported 1 day after infection",
      "cases reported 1 day after infection (sd 0.5)",
      "deaths 1 day after the infectious period (sd 0.5)",
      `The treatment starts 1 day ${late}`,
      `The isolation starts 1 day ${late}`,
    ]);
  });

  // no configure_simulation reaches this ending of rateNotInCounts: a calibration needs at least four counts, and weekly counts give a step each
  it("the warnings no tool call reaches, built directly", () => {
    const valid = validateParams({ schema_version: 2, disease: { model: "sir" }, run: { calibration: { cases: [12, 30, 75, 160], period_days: 7, fit_reporting_rate: true } } });
    if (!valid.ok) throw new Error(valid.error);
    const weekly = valid.params;
    const lines = (["fit_seed", "fit_start"] as const).map((free) => {
      const one = { ...weekly, run: { ...weekly.run, calibration: { ...weekly.run.calibration!, cases: [12], [free]: true } } };
      return `== rateNotInCounts (lib/tools/shared.ts), weekly counts fewer than two, ${free}\n${rateWarning(one)}`;
    });
    recorded("warnings-built-directly.txt", lines.join("\n\n"));
  });

  describe("what a route or the chat answers with", () => {
    const ID = "66666666-6666-4666-8666-666666666666";
    const CONVERSATION = "44444444-4444-4444-8444-444444444444";
    const RUN_ROW = {
      user_id: "u-1", conversation_id: CONVERSATION, created_at: "2026-12-14T15:04:05.123Z", pop_scale: 1,
      effective_params: { schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 3 } }, run: { n_agents: 20000, solver: "abm" } },
      stats: { peak_infections: 9, peak_day: 3, total_infected: 40, total_deaths: 0, n_agents: 20000, sim_days: 30, solver: "abm" },
    };
    const PICTURE = { mediaType: "image/png", data: "iVBORw0KGgo=" };
    const settings = loadSettings({});
    const withId = (id: string) => ({ params: Promise.resolve({ id }) });
    const at = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
    const posted = (path: string, body: unknown) => at(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
    /** A database that answers every query with an error. */
    const down = (): SupabaseClient => {
      const failure = { data: null, error: { message: "down" }, count: null };
      const chain: object = new Proxy({}, { get: (_, key) => (key === "then" ? (resolve: (value: unknown) => void) => resolve(failure) : () => chain) });
      return { from: () => chain, rpc: async () => failure } as unknown as SupabaseClient;
    };
    const database = (client: SupabaseClient) => vi.mocked(adminClient).mockReturnValue(client);
    const service = (kind: "invalid_params" | "unavailable") => {
      const failed = async () => ({ ok: false, status: 503, kind, detail: "down" });
      vi.mocked(createSimClient).mockReturnValue({ export: failed, script: failed } as never);
    };
    const said = async (file: string, response: Response) => {
      const { message } = (await response.json()) as { message?: unknown };
      expect(typeof message, file).toBe("string");
      return `${file}: ${message}`;
    };

    beforeAll(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterAll(() => {
      vi.mocked(console.error).mockRestore();
    });

    it("reads the same", async () => {
      const lines: string[] = [];
      const add = (file: string, ...sentences: string[]) => lines.push(...sentences.map((sentence) => `${file}: ${sentence}`));
      add("lib/chat/events.ts", STOPPED_NOTICE, TIME_LIMIT_NOTICE, STOPPED_NOTHING, TIME_LIMIT_NOTHING);
      add("lib/chat/handleChat.ts", UNAVAILABLE, CONVERSATION_INVALID, CONVERSATION_NOT_FOUND, CUT_OFF_NOTICE, ...Object.values(DISCARD_MESSAGES));
      const request = (raw: string) => {
        const result = parseChatRequest(raw, settings);
        return result.ok ? "" : result.problem.message;
      };
      add("lib/chat/request.ts", request("not json"), request(JSON.stringify({ text: "   " })), request(JSON.stringify({ text: "x".repeat(settings.maxMessageChars + 1) })));
      // the marks and notices a reply leaves in the conversation; the first and the last are read by the model only
      const notice = eventOfBlock(searchError("st_1", "max_uses_exceeded") as never) as { message: string };
      add("lib/chat/runTurn.ts", TOOL_LIMIT_RESULT, STOPPED_MARK, TIMED_OUT_MARK, notice.message, STOPPED_TOOL);
      add("lib/usage.ts", capMessage("daily_turns", settings), capMessage("monthly_budget", settings));
      add("lib/participant.ts", ...(["sign_in", "forbidden", "consent", "profile"] as const).map((status) => apiRefusal(status)!.message));

      const routes: string[] = [];
      const route = async (file: string, call: () => Promise<Response>) => routes.push(await said(`app/api/${file}/route.ts`, await call()));
      // a picture of counts: a request that cannot be read; no message left today or the month's budget used is capMessage's
      // (above); a reservation that fails; nothing found; a table that cannot be read
      await route("counts/read", () => readCounts(posted("/api/counts/read", "not json")));
      database(down());
      await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
      database(fakeAdmin({ "rpc:reserve_turn": [{ data: "ok" }, { data: "ok" }] }).client);
      vi.mocked(readCountsImage).mockResolvedValueOnce({ reading: { kind: "none" }, inputTokens: 0, outputTokens: 0, costUsd: 0 } as never);
      await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
      vi.mocked(readCountsImage).mockResolvedValueOnce({ reading: { kind: "unreadable" }, inputTokens: 0, outputTokens: 0, costUsd: 0 } as never);
      await route("counts/read", () => readCounts(posted("/api/counts/read", PICTURE)));
      await route("diseases/[key]/references", () => diseaseReferences(at("/api/diseases/nothing/references"), { params: Promise.resolve({ key: "nothing" }) }));
      database(down());
      await route("memories", () => listMemories());
      database(fakeAdmin({ memories: [{ count: 30 }] }).client);
      await route("memories", () => addMemory(posted("/api/memories", { kind: "preference", text: "Plain language, please." })));
      database(fakeAdmin().client);
      await route("memories/[id]", () => removeMemory(at(`/api/memories/${ID}`, { method: "DELETE" }), withId(ID)));
      database(down());
      await route("memories/[id]", () => removeMemory(at(`/api/memories/${ID}`, { method: "DELETE" }), withId(ID)));
      await route("profile", () => readProfile());
      await route("profile/setup", () => setUpProfile(posted("/api/profile/setup", { role: "student", experience: "none", goals: ["learning"] })));
      await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=odt`), withId(ID)));
      await route("reports/[id]", () => readReport(at("/api/reports/nope?format=md"), withId("nope")));
      await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=md`), withId(ID)));
      database(fakeAdmin({ reports: [{ data: { id: ID, user_id: "u-1", conversation_id: CONVERSATION, version: 1, title: "Measles", document: {} } }] }).client);
      service("unavailable");
      await route("reports/[id]", () => readReport(at(`/api/reports/${ID}?format=pdf`), withId(ID)));
      await route("runs/[id]", () => readRun(at("/api/runs/nope"), withId("nope")));
      database(down());
      await route("runs/[id]", () => readRun(at(`/api/runs/${ID}`), withId(ID)));
      await route("runs/[id]/script", () => readScript(at("/api/runs/nope/script"), withId("nope")));
      await route("runs/[id]/script", () => readScript(at(`/api/runs/${ID}/script`), withId(ID)));
      for (const kind of ["invalid_params", "unavailable"] as const) {
        database(fakeAdmin({ runs: [{ data: RUN_ROW }, { data: [{ id: ID }] }] }).client);
        service(kind);
        await route("runs/[id]/script", () => readScript(at(`/api/runs/${ID}/script`), withId(ID)));
      }
      await route("shares", () => share(posted("/api/shares", {})));
      database(fakeAdmin().client);
      await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
      database(fakeAdmin({ conversations: [{ data: { id: CONVERSATION, title: "Measles", active_scenario_id: null } }], turns: [{ data: [] }] }).client);
      await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
      database(down());
      await route("shares", () => share(posted("/api/shares", { conversationId: CONVERSATION })));
      await route("turns/[id]/stop", () => stopTurn(posted("/api/turns/nope/stop", {}), withId("nope")));
      await route("turns/[id]/stop", () => stopTurn(posted(`/api/turns/${ID}/stop`, {}), withId(ID)));

      recorded("messages.txt", [...lines, ...new Set(routes)].join("\n"));
    });

    it("has every message written in a route", () => {
      const messages = readFileSync(new URL("../fixtures/english/messages.txt", import.meta.url), "utf8");
      const files = readdirSync(new URL("../../app/api/", import.meta.url), { recursive: true }).map(String).filter((file) => file.endsWith("route.ts"));
      let found = 0;
      for (const file of files) {
        const source = readFileSync(new URL(`../../app/api/${file.replace(/\\/g, "/")}`, import.meta.url), "utf8");
        const name = `app/api/${file.replace(/\\/g, "/")}`;
        // a message (`message: "..."`) or a sentence kept in a constant (`const NOT_READ = "The picture..."`)
        for (const match of source.matchAll(/message: (["`])((?:(?!\1).)*)\1|const [A-Z_]+ = (["`])([A-Z](?:(?!\3).)*)\3/g)) {
          const text = match[2] ?? match[4];
          found += 1;
          // a template's sentence is checked by its static pieces
          for (const piece of text.split(/\$\{[^}]*\}/).filter(Boolean)) expect(messages.split("\n").some((line) => line.startsWith(`${name}: `) && line.includes(piece)), `${name}: ${piece}`).toBe(true);
        }
      }
      expect(found).toBeGreaterThan(20);
    });
  });

  it("what the buttons send", () => {
    const sections: string[] = [];
    const section = (title: string, lines: string[]) => sections.push([`== ${title}`, ...lines].join("\n"));
    section("the questions on the welcome screen", introQuestions(en));
    for (const [stage, drafts] of Object.entries(draftsOf(en))) section(`the drafts offered at the stage ${stage}`, drafts.length > 0 ? drafts : ["(none)"]);
    for (const r of REFERENCE_CASES) section(`"Use this value" on a reference: ${r.name}`, [referenceOf(r)]);
    for (const c of COUNTS_CASES) {
      const block = countsOf(c.raw, c.from);
      section(`counts attached from ${c.name}`, [block.ok ? block.text : `(refused: ${block.reason})`]);
    }
    for (const [name, diagnostic] of WHAT_IF_PAYLOADS) {
      const offered = diagnostic.levers.map((lever) => `- ${lever.label}\n  ${lever.rationale}`);
      const buttons = tryNextLabels(en, { diagnostics: [diagnostic] } as RunPayload).map(({ label }) => `[${label}]`);
      section(`the interventions to try after a run (epichat/sim/diagnostics.py _what_if), ${name}`, [...offered, `buttons: ${buttons.join(" ")}`]);
    }
    recorded("buttons.txt", sections.join("\n\n"));
  });

  it.each(Object.keys(SCREENS))("the page reads the same: %s", (name) => recorded(`screen-${name}.html`, markup(SCREENS[name])));

  it("keeps a recording of each of these and nothing else", () => {
    const expected = [...TOOL_STEPS.map((label) => `tool-${label}.txt`), ...OTHERS, ...Object.keys(SCREENS).map((name) => `screen-${name}.html`)].sort();
    expect(readdirSync(new URL("../fixtures/english/", import.meta.url)).sort()).toEqual(expected);
  });
});
