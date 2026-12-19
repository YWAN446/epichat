import { readFileSync, readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Turn } from "@/components/Turn";
import { DetailsPanel, type DetailsSection } from "@/components/panel/DetailsPanel";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { chipsFor, draftsOf } from "@/lib/client/drafts";
import { tryNextLabels } from "@/lib/client/tryNext";
import { lastStage, lastSuggestions } from "@/lib/client/turn";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import { INITIAL, advance, completedStep, currentPart } from "@/lib/tutorial/machine";
import { tutorialEntry } from "@/lib/tutorial/entry";
import { RECORDED } from "@/lib/tutorial/recorded";
import { loadRecording, readRecording, recordingProblem, type Recording } from "@/lib/tutorial/recording";
import { RECORDINGS, recordingFor } from "@/lib/tutorial/recordings";
import { STEPS, pressText, stepsFor } from "@/lib/tutorial/steps";
import { LANGUAGES, checkReportLanguage, recordingFileName, toRecording } from "../../scripts/recordingLib.mjs";
import { recordedIn, withOption } from "../helpers/recordings";

const FILE = "data/tutorial/recording.json";
const raw = (): Recording => JSON.parse(readFileSync(FILE, "utf8")) as Recording;
const ALL_OPEN: Record<DetailsSection, boolean> = { scenario: true, data: true, parameters: true, runs: true, report: true, activity: true };
const isRun = (block: Block) => block.kind === "tool_result" && block.payload.kind === "run";
/** The chips the practice page shows once `turns` are on show, as TutorialWorkspace computes them. */
const chipsAfter = (turns: Recording["turns"]) => chipsFor(en, lastStage(turns), lastSuggestions(turns)).items;

/** Replies to questions the assistant might ask between the data and the run. */
const ANSWERS = ["Assume none of them is immune", "Assume half of them are immune"];
/**
 * The English recording with `n` questions between the data and the run, as a recording in another language may have
 * them: the data turn offers the first question's reply among its chips, each question's turn the next one, the last
 * question's turn the replies that run.
 */
function withQuestions(good: Recording, n: number): Recording {
  const [example, data, ...rest] = good.turns;
  const runReplies = lastSuggestions([data]);
  const chips = (items: string[]): Block => ({ kind: "suggestions", items });
  const questions = ANSWERS.slice(0, n).map((answer, i) => ({
    id: `practice-question-${i + 1}`, userText: answer, notice: null,
    blocks: [{ kind: "stage", stage: "ground" }, { kind: "text", text: "Noted. One more thing before the run." }, chips(i + 1 < n ? [ANSWERS[i + 1]] : runReplies)] as Block[],
  }));
  const asking = { ...data, blocks: data.blocks.map((block) => (block.kind === "suggestions" ? chips([ANSWERS[0], ...runReplies]) : block)) };
  return { ...good, press: { ...good.press, questions: ANSWERS.slice(0, n) }, turns: [example, asking, ...questions, ...rest] };
}

/** The rows the export reads for a recording: each run without its series and with an id, the report with an id. */
/** The export's input for a conversation that gave `recording`: its rows, and `language`, the language the export is given. */
function rowsOf(recording: Recording, language = "en") {
  const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
  const series: Record<string, unknown> = {};
  let n = 0;
  const turns = recording.turns.map((turn) => ({
    userText: turn.userText,
    blocks: turn.blocks.map((block) => {
      if (block.kind === "tool_result" && block.payload.kind === "run") {
        const id = ids[n++];
        series[id] = block.payload.series;
        return { ...block, payload: { ...block.payload, series: undefined, run_id: id } };
      }
      if (block.kind === "tool_result" && block.payload.kind === "report") return { ...block, payload: { ...block.payload, report_id: "33333333-3333-4333-8333-333333333333" } };
      return block;
    }),
  }));
  return { title: recording.title, turns, series, report: recording.report, language, forbidden: ["owner@example.org", "owner"] };
}

const panel = (turns: Recording["turns"]) =>
  createElement(DetailsPanel, {
    artifacts: deriveArtifacts(turns), onSectionOpen: () => {}, onChartView: () => {}, onReferencesOpen: () => {}, onUseReference: () => {}, busy: false, onExport: () => {}, preferredFormat: "pdf",
    practice: { open: ALL_OPEN, onToggle: () => {}, report: null },
  });

describe("the tutorial's recording", () => {
  it("can be played by today's components, turn by turn", () => {
    const recording = loadRecording();
    expect(recording).not.toBeNull();
    for (let shown = 1; shown <= recording!.turns.length; shown++) {
      const turns = recording!.turns.slice(0, shown);
      const conversation = renderToStaticMarkup(createElement("div", null, turns.map((turn) => createElement(Turn, { key: turn.id, turn, status: null, practice: true }))));
      expect(conversation).toContain(turns[shown - 1].userText.replace(/&/g, "&amp;"));
      expect(conversation).not.toContain("/api/");
      expect(renderToStaticMarkup(panel(turns))).toContain("Scenario");
    }
    const artifacts = deriveArtifacts(recording!.turns);
    expect(artifacts.config).not.toBeNull();
    expect(artifacts.data.length).toBeGreaterThan(0);
    expect(artifacts.runs).toHaveLength(2);
    expect(artifacts.params).not.toBeNull();
    expect(artifacts.report).not.toBeNull();
    const dashboard = renderToStaticMarkup(panel(recording!.turns));
    for (const piece of ["Kenya", "Run 1", "Run 2", "Currently infected", "<svg"]) expect(dashboard).toContain(piece);
    expect(dashboard).not.toContain("Loading the curve");
    expect(renderHtml(recording!.report)).toContain("<h2>Summary</h2>");
    expect(renderMarkdown(recording!.report)).toContain("## Summary");
  });

  it("offers, at each step, the chip the step asks the participant to press", () => {
    const recording = loadRecording()!;
    const keys = STEPS.flatMap((step) => step.parts).map((part) => part.press).filter(Boolean);
    expect(keys).toEqual(Object.keys(recording.press));
    expect(recording.turns.map((turn) => turn.userText)).toEqual(Object.values(recording.press));
    expect(lastSuggestions(recording.turns.slice(0, 1))).toContain(recording.press.dataReply);
    expect(lastSuggestions(recording.turns.slice(0, 2))).toContain(recording.press.runReply);
    expect(lastSuggestions(recording.turns.slice(0, 4))).toContain(recording.press.reportReply);
    const shown = STEPS.flatMap((step) => step.parts).map((part) => part.showTurns).filter((n) => n !== undefined);
    expect(shown).toEqual([1, 2, 3, 4, 5]);
  });

  it("holds no database id, no email address and no run that would be fetched", () => {
    const text = readFileSync(FILE, "utf8");
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    for (const turn of raw().turns) {
      for (const block of turn.blocks) {
        if (block.kind === "tool_result" && block.payload.kind === "run") {
          expect(block.payload.run_id).toBeNull();
          expect(block.payload.series).toBeTruthy();
        }
      }
    }
  });

  it("refuses a recording the steps cannot play", () => {
    const good = raw();
    expect(readRecording(good, en)).not.toBeNull();
    const broken: unknown[] = [
      null,
      {},
      { ...good, version: 2 },
      { ...good, turns: good.turns.slice(0, 4) },
      { ...good, press: { ...good.press, runReply: "A reply nobody suggested" } },
      { ...good, press: { ...good.press, example: "Not an example" } },
      { ...good, press: { ...good.press, option: "An option the run never offered" } },
      { ...good, report: {} },
      { ...good, turns: good.turns.map((turn) => ({ ...turn, blocks: turn.blocks.filter((block) => !(block.kind === "tool_result" && block.payload.kind === "report")) })) },
      { ...good, turns: good.turns.map((turn) => ({ ...turn, blocks: turn.blocks.map((block) => (block.kind === "tool_result" && block.payload.kind === "run" ? { ...block, payload: { ...block.payload, series: undefined } } : block)) })) },
    ];
    for (const value of broken) expect(readRecording(value, en)).toBeNull();
  });

  it("is built from database rows: ids removed, each run's series embedded, leftovers refused", () => {
    const good = raw();
    const input = rowsOf(good);
    const made = toRecording(input) as Recording;
    expect(readRecording(made, en)).not.toBeNull();
    expect(JSON.stringify(made)).not.toMatch(/11111111-|22222222-|33333333-/);
    expect(made.turns.map((turn) => turn.id)).toEqual(["practice-1", "practice-2", "practice-3", "practice-4", "practice-5"]);
    expect(() => toRecording({ ...input, title: "Asked by Owner@Example.org" })).toThrow(/owner@example.org/);
    expect(() => toRecording({ ...input, series: {} })).toThrow(/no chart series/);
  });

  it("reads the chips it presses from the turns by position: an export of the English conversation is the file as it is", () => {
    const good = raw();
    const made = toRecording(rowsOf(good)) as Recording;
    expect(JSON.stringify(made.press)).toBe(JSON.stringify(good.press)); // the same keys in the same order, and no questions
    expect(`${JSON.stringify(made, null, 1)}\n`).toBe(readFileSync(FILE, "utf8").replaceAll("\r\n", "\n"));
  });

  it("reads each reply between the data and the run as a question's", () => {
    const one = withQuestions(raw(), 1);
    const made = toRecording(rowsOf(one)) as Recording;
    expect(made.press).toEqual({ example: one.press.example, dataReply: one.press.dataReply, questions: [ANSWERS[0]], runReply: one.press.runReply, option: one.press.option, reportReply: one.press.reportReply });
    expect(Object.keys(made.press)).toEqual(["example", "dataReply", "questions", "runReply", "option", "reportReply"]);
    expect(made.turns).toHaveLength(6);
    expect(readRecording(made, en)).not.toBeNull();
    expect((toRecording(rowsOf(withQuestions(raw(), 2))) as Recording).press.questions).toEqual(ANSWERS);
    const rows = rowsOf(raw());
    expect(() => toRecording({ ...rows, turns: rows.turns.slice(0, 4) })).toThrow(/five turns/);
    // a confirmation after the Try next run: by position the run reply would be a question's, so the export refuses it
    const confirmed = [...rows.turns.slice(0, 4), { userText: "Yes, go ahead", blocks: [{ kind: "text", text: "Done." }] }, rows.turns[4]];
    expect(() => toRecording({ ...rows, turns: confirmed })).toThrow(/first run/);
    // no run in the reply that runs
    expect(() => toRecording({ ...rows, turns: rows.turns.map((turn, i) => (i === 2 ? { ...turn, blocks: turn.blocks.filter((block) => !isRun(block as Block)) } : turn)) })).toThrow(/first run/);
  });
});

describe("a recording with questions before the run", () => {
  it.each([1, 2])("with %i question(s), reads and plays from the first card to the last by its presses alone", (n) => {
    const recording = readRecording(withQuestions(raw(), n), en)!;
    expect(recording).not.toBeNull();
    const steps = stepsFor(recording.press.questions?.length ?? 0);
    let state = INITIAL;
    const completed: number[] = [];
    for (let guard = 0; guard < 100 && !state.finished; guard++) {
      const part = currentPart(steps, state, false);
      const shown = recording.turns.slice(0, state.turnsShown);
      if (part.press !== undefined) {
        // the chip the card points at is on the screen: the welcome's example, the option under the run, or a reply among the chips
        const text = pressText(recording, part.press);
        if (part.target === "example") expect(draftsOf(en).understand).toContain(text);
        else if (part.target === "option") expect(tryNextLabels(en, deriveArtifacts(shown).runs.at(-1)!.payload).map((option) => option.label)).toContain(text);
        else expect(chipsAfter(shown)).toContain(text);
      }
      const next = advance(steps, state, part.completes, false);
      expect(next).not.toBe(state);
      if (part.press !== undefined) expect(recording.turns[next.turnsShown - 1].userText).toBe(pressText(recording, part.press));
      const step = completedStep(steps, state, next);
      if (step !== null) completed.push(step);
      state = next;
    }
    expect(state.finished).toBe(true);
    expect(completed).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(state.turnsShown).toBe(5 + n);
    expect(recording.turns).toHaveLength(5 + n);
  });

  it("compares each reply with the chips the practice page shows, the drafts where the assistant suggested none", () => {
    const one = withQuestions(raw(), 1);
    const draft = draftsOf(en).ground[0];
    // the question's turn suggests nothing: the page shows the stage's drafts, and the run reply is one of them
    const drafted = {
      ...one, press: { ...one.press, runReply: draft },
      turns: one.turns.map((turn, i) => (i === 2 ? { ...turn, blocks: turn.blocks.filter((block) => block.kind !== "suggestions") } : i === 3 ? { ...turn, userText: draft } : turn)),
    };
    expect(lastSuggestions(drafted.turns.slice(0, 3))).toEqual([]);
    expect(chipsAfter(drafted.turns.slice(0, 3))).toContain(draft);
    expect(readRecording(drafted, en)).not.toBeNull();
  });

  it("refuses one whose questions the steps cannot play", () => {
    const one = withQuestions(raw(), 1);
    expect(readRecording(one, en)).not.toBeNull();
    expect(readRecording({ ...raw(), press: { ...raw().press, questions: [] } }, en)).not.toBeNull(); // none, written as an empty list
    const nobody = "A reply nobody suggested";
    const firstRun = one.turns[3].blocks.find(isRun)!;
    const broken: unknown[] = [
      // a question's reply that is not among the chips
      { ...one, press: { ...one.press, questions: [nobody] }, turns: one.turns.map((turn, i) => (i === 2 ? { ...turn, userText: nobody } : turn)) },
      // a run inside a question's turn (the option's run taken away, so there are still two runs)
      { ...one, turns: one.turns.map((turn, i) => (i === 2 ? { ...turn, blocks: [...turn.blocks, firstRun] } : i === 4 ? { ...turn, blocks: turn.blocks.filter((block) => !isRun(block)) } : turn)) },
      // the run in the question's turn, none in the run reply's
      { ...one, turns: one.turns.map((turn, i) => (i === 2 ? { ...turn, blocks: [...turn.blocks, firstRun] } : i === 3 ? { ...turn, blocks: turn.blocks.filter((block) => !isRun(block)) } : turn)) },
      // turn counts that do not match the questions
      { ...one, turns: raw().turns },
      { ...one, press: { ...one.press, questions: ANSWERS } },
      { ...withQuestions(raw(), 2), press: one.press },
      { ...one, press: { ...one.press, questions: [""] } },
    ];
    for (const value of broken) expect(readRecording(value, en)).toBeNull();
  });
});

describe("a recording per language", () => {
  const es = catalogueFor("es");
  const spanish = () => recordedIn("es", raw());

  it("reads against the catalogue of the language it is recorded in, and not against another", () => {
    expect(readRecording(spanish(), es)).not.toBeNull();
    expect(readRecording(spanish(), en)).toBeNull();
    expect(readRecording(raw(), es)).toBeNull();
    // English's buttons, and a report written in English, against the Spanish catalogue
    expect(recordingProblem(raw(), es)).toBe('its report is written in "en", not in "es"');
    expect(recordingProblem({ ...raw(), report: spanish().report }, es)).toBe(`the example "${raw().press.example}" is not one the welcome shows`);
    expect(recordingProblem(spanish(), en)).toBe('its report is written in "es", not in "en"');
  });

  it("is the page's own language's when there is one, else English's", () => {
    const files = { en: raw(), es: spanish() };
    expect(recordingFor("es", files)).toEqual({ recording: spanish(), language: "es" });
    expect(recordingFor("fr", files)).toEqual({ recording: raw(), language: "en" });
    expect(recordingFor("zh", files)).toEqual({ recording: raw(), language: "en" });
    expect(recordingFor("en", files)).toEqual({ recording: raw(), language: "en" });
    // what the repository holds: English's only, for every language, until each language's own is exported
    for (const locale of LOCALES) expect(recordingFor(locale)).toEqual({ recording: loadRecording(), language: "en" });
  });

  it("falls back to English when one of its buttons no longer reads as the page shows it, and names that text", () => {
    const changed = withOption(spanish(), "Vacuna al 70 % de la población y vuelve a simular");
    expect(readRecording(changed, es)).toBeNull();
    expect(recordingProblem(changed, es)).toBe('the option "Vacuna al 70 % de la población y vuelve a simular" is not among those shown under the first run');
    expect(recordingFor("es", { en: raw(), es: changed })).toEqual({ recording: raw(), language: "en" });
    // and the welcome's example, as after a reader corrects it in the catalogue
    const example = { ...spanish(), press: { ...spanish().press, example: "Modela un brote de sarampión en Kenia, por favor" } };
    example.turns = example.turns.map((turn, index) => (index === 0 ? { ...turn, userText: example.press.example } : turn));
    expect(recordingProblem(example, es)).toBe('the example "Modela un brote de sarampión en Kenia, por favor" is not one the welcome shows');
    expect(recordingFor("es", { en: raw(), es: example })).toEqual({ recording: raw(), language: "en" });
    // the chat's start page still sends a newcomer in: the tutorial plays English's
    expect(tutorialEntry(null, 0, { playable: recordingFor("es", { en: raw(), es: changed }) !== null })).toBe("redirect");
  });

  it("gives none when neither the language's own nor English's can be played", () => {
    expect(recordingFor("es", { en: {}, es: {} })).toBeNull();
    expect(recordingFor("fr", {})).toBeNull();
    expect(recordingFor("en", { es: spanish() })).toBeNull();
  });

  it("is one file of data/tutorial per language of RECORDINGS and RECORDED, each read against its own language's catalogue", () => {
    expect([...RECORDED].sort()).toEqual(Object.keys(RECORDINGS).sort());
    const files = readdirSync("data/tutorial").filter((file) => /^recording(\..+)?\.json$/.test(file)).sort();
    expect(files).toEqual(Object.keys(RECORDINGS).map((language) => recordingFileName(language)).sort());
    for (const [language, recording] of Object.entries(RECORDINGS)) {
      const file = `data/tutorial/${recordingFileName(language)}`;
      expect(recording, file).toEqual(JSON.parse(readFileSync(file, "utf8")));
      // a wording change that breaks a recording names it here, and what no longer matches: record it again, never edit it
      expect(recordingProblem(recording, catalogueFor(language as (typeof LOCALES)[number])), file).toBeNull();
    }
  });
});

describe("the export, per language", () => {
  it("writes English's recording to recording.json and another language's to its own file", () => {
    expect([...LANGUAGES]).toEqual([...LOCALES]);
    expect(recordingFileName("en")).toBe("recording.json");
    expect(recordingFileName("es")).toBe("recording.es.json");
    expect(recordingFileName("fr")).toBe("recording.fr.json");
    expect(recordingFileName("zh")).toBe("recording.zh.json");
  });

  it("refuses a code that is not one of the app's languages", () => {
    for (const code of ["de", "EN", "", "es-MX", "zh-Hans", "../es", ".env.local", undefined]) expect(() => recordingFileName(code as string), String(code)).toThrow(/is not a language of the app/);
  });

  it("takes the language after the conversation and the owner, English when none is given, and writes the file it names", () => {
    const script = readFileSync("scripts/export-recording.mjs", "utf8");
    for (const piece of [
      "node scripts/export-recording.mjs <conversation id> <owner email> [language] [folder holding .env.local]",
      'const [conversationId, email, language = "en", envDir = process.cwd()] = process.argv.slice(2);',
      "recordingFileName(language)",
      'path.join(process.cwd(), "data", "tutorial", file)',
    ]) expect(script).toContain(piece);
    // the language is checked before anything is read
    expect(script.indexOf("recordingFileName(language)")).toBeLessThan(script.indexOf("loadEnvConfig("));
  });

  it("refuses a conversation whose report is written in another language than the one given, naming the two codes and nothing of the conversation", () => {
    const english = raw();
    const spanish = recordedIn("es", english);
    const refusal = (written: string, given: string) => `the report is written in "${written}", not in "${given}": give the language of the page the conversation was made on`;
    // a Spanish conversation with the language left out: nothing for recording.json
    expect(() => toRecording(rowsOf(spanish))).toThrow(refusal("es", "en"));
    expect(() => toRecording(rowsOf(english, "es"))).toThrow(refusal("en", "es"));
    expect(() => toRecording(rowsOf(english, "fr"))).toThrow(refusal("en", "fr"));
    // given its language, the Spanish conversation is Spanish's recording
    expect(readRecording(toRecording(rowsOf(spanish, "es")), catalogueFor("es"))).not.toBeNull();
    // a document that names no language counts as English
    const unnamed: Record<string, unknown> = { ...english.report };
    delete unnamed.language;
    expect(() => toRecording({ ...rowsOf(english), report: unnamed })).not.toThrow();
    expect(() => toRecording({ ...rowsOf(english, "zh"), report: unnamed })).toThrow(refusal("en", "zh"));
    // the message holds the two codes only: never a message of the conversation, its title or the report's words
    let message = "";
    try {
      toRecording(rowsOf(spanish));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe(refusal("es", "en"));
    for (const text of [spanish.title, spanish.report.title, ...spanish.turns.map((turn) => turn.userText)]) expect(message).not.toContain(text);
    expect(() => checkReportLanguage({ language: spanish.report.title }, "en")).toThrow(refusal("(not a language code)", "en"));
    expect(() => checkReportLanguage({ language: 3 }, "en")).toThrow(refusal("(not a language code)", "en"));
    // the script passes the language it was given, and writes only once the recording is made
    const script = readFileSync("scripts/export-recording.mjs", "utf8");
    expect(script).toMatch(/report: reportRows\[0\]\.document,\s+language,\s+forbidden:/);
    expect(script.indexOf("toRecording({")).toBeLessThan(script.indexOf("writeFileSync(out"));
  });
});
