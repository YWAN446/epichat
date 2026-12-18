import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { OwnRunsProvider } from "@/components/RunCode";
import { ToolLine } from "@/components/ToolLine";
import { ActivitySection } from "@/components/panel/ActivitySection";
import { DetailsPanel, type DetailsSection } from "@/components/panel/DetailsPanel";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import type { Locale } from "@/lib/i18n/locales";
import { SMALL_SEED_HELD } from "@/lib/tools/runSimulation";
import type { CardPayload, ToolOutcome } from "@/lib/tools/types";
import { renderIn } from "../helpers/i18n";
import { TOOL_STEPS, conversation, type Conversation } from "../helpers/screens";

// The notes and warnings of scenarios, data and runs (stage 3, task 4): the assistant reads the English of
// tests/fixtures/english, byte for byte, in every language; the person reads them in the page's language, under the
// Scenario, Data and Runs sections, each marked with the language it was written in.

const OTHERS = ["es", "fr", "zh"] as const;
const FOLDER = new URL("../fixtures/english/", import.meta.url);

const outcomeOf = (made: Conversation, label: string): ToolOutcome => made.steps.find((step) => step.label === label)!.outcome;
/** The payload's notes and warnings for the person: its warnings, and a data step's note on the contact matrix. */
function notesOf(payload: CardPayload | undefined): string[] {
  if (payload?.kind !== "config" && payload?.kind !== "data" && payload?.kind !== "run") return [];
  const note = payload.kind === "data" ? payload.applied.contact_matrix_note : undefined;
  return [...(payload.warnings ?? []), ...(typeof note === "string" ? [note] : [])];
}
/** A run held for the person's choice shows a message of its own, besides what the assistant reads. */
const heldMessage = (outcome: ToolOutcome): string | null => (outcome.payload?.kind === "tool_error" && outcome.payload.message !== outcome.content ? outcome.payload.message : null);

/** The numbers a text holds, sorted: digits in a name (R0, covid19, COVID-19, PMC8992231) belong to the name, and a sentence's full stop or comma is not the number's. */
const numbersIn = (text: string) => [...text.matchAll(/(?<![\p{L}\p{N}_-])\d[\d,.]*/gu)].map(([n]) => n.replace(/[.,]+$/, "")).sort();

const ENGLISH = await conversation("en");
/** The tool calls recorded in English whose result has a note or a warning for the person. */
const NOTED = TOOL_STEPS.filter((label) => {
  const outcome = outcomeOf(ENGLISH, label);
  return notesOf(outcome.payload).length > 0 || heldMessage(outcome) !== null;
});

/** The recording of what the assistant reads, less the held run's own message (the recording adds it after a blank line). */
function recordedContent(label: string): string {
  const file = readFileSync(new URL(`tool-${label}.txt`, FOLDER), "utf8").replaceAll("\r\n", "\n");
  const held = heldMessage(outcomeOf(ENGLISH, label));
  const tail = held === null ? "" : `\n\n${held}`;
  expect(file.endsWith(tail), label).toBe(true);
  return file.slice(0, file.length - tail.length);
}

describe("the notes and warnings of the tools, in English", () => {
  it("cover the recorded calls of every kind", () => {
    // literature, interventions that act late, references and web values that keep beta, a fit ended, the counts' warnings,
    // the place's data and the run's own note, and the held run
    expect(NOTED.length).toBeGreaterThan(60);
    for (const label of ["configure_simulation-literature", "configure_simulation-fit-ended", "fetch_demographics-matrix-dropped", "fetch_demographics-area-larger", "run_simulation-small-seed", "run_simulation-baseline"]) expect(NOTED, label).toContain(label);
  });

  it("are stored with no language: English, as every payload stored before", () => {
    for (const { label, outcome } of ENGLISH.steps) expect(outcome.payload && "language" in outcome.payload, label).toBeFalsy();
  });
});

describe.each(OTHERS)("the notes and warnings of the tools in %s", (locale) => {
  const made = conversation(locale);

  it.each(NOTED)("%s: the assistant reads the English, the person their language", async (label) => {
    const outcome = outcomeOf(await made, label);
    const english = outcomeOf(ENGLISH, label);
    expect(outcome.content).toBe(recordedContent(label));
    const held = heldMessage(english);
    if (held !== null) {
      const shown = heldMessage(outcome);
      expect(shown).not.toBeNull();
      expect(shown).not.toBe(held);
      expect(numbersIn(shown!)).toEqual(numbersIn(held));
      expect((outcome.payload as { language?: Locale }).language).toBe(locale);
      return;
    }
    const told = notesOf(english.payload);
    const shown = notesOf(outcome.payload);
    expect(shown).toHaveLength(told.length);
    shown.forEach((note, i) => {
      expect(told, note).not.toContain(note);
      expect(numbersIn(note), `${note}\n${told[i]}`).toEqual(numbersIn(told[i]));
      // a note closes as a sentence does, never on a source's bare address, which would run into what follows it
      expect(note.at(-1), note).toBe(locale === "zh" ? "。" : ".");
    });
    expect((outcome.payload as { language?: Locale }).language).toBe(locale);
  });

  it("stores the runs' warnings in English, as the report and the Researcher view read them (the run's card reads its payload)", async () => {
    const { runs } = await made;
    expect(runs.flatMap((run) => run.warnings).length).toBeGreaterThan(0);
    expect(runs.map((run) => run.warnings)).toEqual(ENGLISH.runs.map((run) => run.warnings));
  });
});

const ALL_OPEN: Record<DetailsSection, boolean> = { scenario: true, data: true, parameters: true, runs: true, report: true, activity: true };
const NOTHING = () => {};
/** The steps whose notes the Dashboard shows, as one turn: a configuration's warnings, two data steps' note and warning, a run's warnings. */
const SHOWN = ["configure_simulation-literature", "fetch_demographics-matrix-dropped", "fetch_demographics-area-larger", "run_simulation-baseline"];
const turnOf = (made: Conversation, id: string, labels: string[]) => ({
  id,
  blocks: labels.map((label): Block => ({ kind: "tool_result", id: `tu-${label}`, name: label.split("-")[0], ok: !outcomeOf(made, label).isError, payload: outcomeOf(made, label).payload! })),
});
const details = (made: Conversation, labels = SHOWN) =>
  h(OwnRunsProvider, { value: true }, h(DetailsPanel, {
    artifacts: deriveArtifacts([turnOf(made, "t-1", labels)]), onSectionOpen: NOTHING, onChartView: NOTHING, onReferencesOpen: NOTHING, onUseReference: NOTHING, busy: false, onExport: NOTHING, preferredFormat: "pdf",
    practice: { open: ALL_OPEN, onToggle: NOTHING, report: null },
  }));

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const read = (text: string) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
/** Each text of the page with the lang of the nearest element that gives one, or null where none does (the page's language). */
function textsWithLang(html: string): { text: string; lang: string | null }[] {
  const open: (string | null)[] = [];
  const out: { text: string; lang: string | null }[] = [];
  for (const [, tag, text] of html.matchAll(/(<[^>]*>)|([^<]+)/g)) {
    if (text !== undefined) {
      out.push({ text: read(text), lang: open.findLast((lang) => lang !== null) ?? null });
      continue;
    }
    if (tag.startsWith("</")) open.pop();
    else if (!tag.endsWith("/>") && !VOID.has(/^<([\w-]+)/.exec(tag)![1])) open.push(/\slang="([^"]*)"/.exec(tag)?.[1] ?? null);
  }
  return out;
}

describe("the Dashboard, in Spanish, shows each note in the language it was written in", () => {
  const cases: [string, Locale, string | null][] = [
    ["a conversation stored before this stage: its notes are English", "en", "en"],
    ["a conversation stored in French", "fr", "fr"],
    ["a conversation stored in Spanish: nothing to mark", "es", null],
  ];
  it.each(cases)("%s", async (_name, written, lang) => {
    const made = await conversation(written);
    const texts = textsWithLang(renderIn("es", details(made)));
    const notes = SHOWN.flatMap((label) => notesOf(outcomeOf(made, label).payload));
    expect(notes.length).toBeGreaterThanOrEqual(SHOWN.length);
    for (const note of notes) {
      const found = texts.filter(({ text }) => text.includes(note));
      expect(found.length, note).toBeGreaterThan(0);
      for (const { lang: marked } of found) expect(marked, note).toBe(lang);
    }
  });
});

/** A data step and a run with several warnings each, the first of them on a value outside the literature, with its source. */
const SEVERAL = ["fetch_demographics-fallback", "run_simulation-fit-start"];

describe("the Dashboard never runs one warning into the next", () => {
  const cases: [string, Locale, Locale, string | null][] = [
    ["Chinese notes on a Chinese page", "zh", "zh", null],
    ["Chinese notes on a Spanish page", "zh", "es", "zh-Hans"],
    ["Spanish notes on a Spanish page", "es", "es", null],
  ];
  it.each(cases)("%s", async (_name, written, page, lang) => {
    const made = await conversation(written);
    const texts = textsWithLang(renderIn(page, details(made, SEVERAL)));
    for (const label of SEVERAL) {
      const warnings = notesOf(outcomeOf(made, label).payload);
      expect(warnings.length, label).toBeGreaterThan(1);
      expect(warnings[0], label).toContain("https://");
      for (const warning of warnings) {
        const found = texts.filter(({ text }) => text.includes(warning));
        expect(found.length, warning).toBeGreaterThan(0);
        for (const { text, lang: marked } of found) {
          expect(marked, warning).toBe(lang);
          // the end of its element, or a space before the next warning
          expect(text.slice(text.indexOf(warning) + warning.length), warning).toMatch(/^(?:$| )/);
        }
      }
    }
    // and no source's address runs into a word
    for (const { text } of texts) expect(text).not.toMatch(/https?:\/\/[\x21-\x7e]+[^\P{L}\x00-\x7f]/u);
  });
});

describe("the held run's message is marked by the language it was written in, in the chat's line and in the Activity section", () => {
  const shownIn = async (page: Locale, outcome: ToolOutcome) => {
    const block: Block = { kind: "tool_result", id: "tu-1", name: "run_simulation", ok: !outcome.isError, payload: outcome.payload! };
    return [
      textsWithLang(renderIn(page, h(ToolLine, { name: "run_simulation", payload: outcome.payload, ok: !outcome.isError }))),
      textsWithLang(renderIn(page, h(ActivitySection, { items: deriveArtifacts([{ id: "t-1", blocks: [block] }]).activity }))),
    ];
  };
  const cases: [string, Locale, Locale, string | null][] = [
    ["Spanish, on a Spanish page: nothing to mark", "es", "es", null],
    ["Spanish, on a French page", "es", "fr", "es"],
    ["stored before this stage, without a language: English, on a Spanish page", "en", "es", "en"],
  ];
  it.each(cases)("%s", async (_name, written, page, lang) => {
    const outcome = outcomeOf(await conversation(written), "run_simulation-small-seed");
    const message = heldMessage(outcome)!;
    if (written === "en") expect(message).toBe(SMALL_SEED_HELD);
    for (const texts of await shownIn(page, outcome)) {
      const found = texts.filter(({ text }) => text.includes(message.slice(0, 40)));
      expect(found.length, message).toBeGreaterThan(0);
      for (const { lang: marked } of found) expect(marked, message).toBe(lang);
      // the payload's language is its own bookkeeping, never part of the line
      expect(texts.some(({ text }) => text.includes("language")), message).toBe(false);
    }
  });
});
