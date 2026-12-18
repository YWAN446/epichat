import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";
import type { Locale } from "@/lib/i18n/locales";
import { NOTED, composeReport } from "@/lib/report/compose";
import type { ReportBlock, ReportDocument, SectionId } from "@/lib/report/document";
import type { Diagnostic } from "@/lib/sim/client";
import { englishOf, showsText } from "../helpers/i18n";
import { FIXTURE, namedBranches } from "./fixture";

const NOW = new Date("2026-10-09T15:00:00Z");
const OTHERS = ["es", "fr", "zh"] as const;
const BRANCHES = namedBranches();

/** The sections whose words follow the report's language: the results (multi-language stage 4, Task 2); Task 3 adds the rest. */
const TRANSLATED: SectionId[] = ["results"];

/**
 * The English a translated report keeps in these sections, by input of everyBranch() (tests/report/fixture.ts), each with why.
 * Every other English text of the catalogue is a defect.
 */
const KEPT: Record<string, string[]> = {
  // the check's evidence does not say that the seeding reached no one, so its words in the catalogue are those of the other
  // title ("the outbreak died out early"): the service's title is kept, in English, in a note wholly English
  warnings: ["Warning on Run 1: the seeding infected nobody."],
};

/** Every string a value holds that a reader sees: not a block's kind or a figure's id ("calibration-deaths"), which are the code's. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  return value && typeof value === "object" ? Object.entries(value).flatMap(([key, v]) => (key === "kind" || key === "id" ? [] : textsOf(v))) : [];
}
/** The numbers a text writes, as it writes them: 12,345.6, 7, 2026; not the 0 of a name such as R0, which another language writes R₀. */
const numbersOf = (texts: string[]): string[] => [...new Set(texts.flatMap((text) => text.match(/(?<![A-Za-z\d])\d+(?:[.,]\d+)*/g) ?? []))];
const blocksOf = (doc: ReportDocument, id: SectionId): ReportBlock[] => doc.sections.find((section) => section.id === id)!.blocks;
/** A block's kind, with a figure's id. */
const shapeOf = (block: ReportBlock): string => (block.kind === "figure" || block.kind === "diagram" ? `${block.kind} ${block.id}` : block.kind);

describe.each(OTHERS)("a report in %s, for every input of everyBranch()", (locale) => {
  const t = catalogueFor(locale);
  const english = englishOf(locale, en);

  it.each(BRANCHES)("%s: the same blocks in the same order, each with every number of the English one", (_name, input) => {
    const theirs = composeReport(input, NOW, en);
    const ours = composeReport(input, NOW, t);
    for (const id of TRANSLATED) {
      expect(blocksOf(ours, id).map(shapeOf), id).toEqual(blocksOf(theirs, id).map(shapeOf));
      blocksOf(theirs, id).forEach((block, k) => {
        const written = numbersOf(textsOf(blocksOf(ours, id)[k]));
        expect(numbersOf(textsOf(block)).filter((n) => !written.includes(n)), `${id}, block ${k + 1}: ${JSON.stringify(textsOf(blocksOf(ours, id)[k]))}`).toEqual([]);
      });
    }
  });

  it.each(BRANCHES)("%s: no English sentence of the catalogue, but those the plan keeps", (name, input) => {
    const ours = composeReport(input, NOW, t);
    const kept = KEPT[name] ?? [];
    const texts = TRANSLATED.flatMap((id) => textsOf(blocksOf(ours, id)));
    for (const text of kept) expect(texts, text).toContain(text);
    const found = texts.filter((text) => !kept.includes(text)).flatMap((text) => english.filter((words) => showsText(text, words)).map((words) => `"${words}" in "${text}"`));
    expect(found).toEqual([]);
  });
});

describe("a run's checks in a report", () => {
  const source = readFileSync("../epichat/sim/diagnostics.py", "utf8").replace(/\r\n/g, "\n");
  /** Each check the service gives as a warning, with the titles its code writes as plain strings (one, or two for a title that depends on the run). */
  const WARNINGS = [...source.matchAll(/Diagnostic\("([a-z_]+)", "warning", ((?:"[^"]*"|f"[^"]*"|[^,"])*),/g)].map(([, id, title]) => ({ id, titles: [...title.matchAll(/(?<!f)"([^"]*)"/g)].map((match) => match[1]) }));
  const checks = en.report.checks as Record<string, string | Record<string, string>>;
  const lowered = (title: string) => `${title.charAt(0).toLowerCase()}${title.slice(1)}`;

  it("has words in the catalogue for each check the service gives as a warning, but those that have a note of their own (NOTED)", () => {
    expect(WARNINGS.map(({ id }) => id).sort()).toEqual(["cfr_out_of_range", "early_fadeout", "instant_peak", "most_died_out", "sub_person_rebound", "unfinished"]);
    expect(WARNINGS.filter(({ id }) => !Object.hasOwn(checks, id) && !NOTED.includes(id)).map(({ id }) => id)).toEqual([]);
    // and none for a check the service does not give as a warning, or one with a note of its own
    expect(Object.keys(checks).filter((id) => NOTED.includes(id) || !WARNINGS.some((w) => w.id === id))).toEqual([]);
  });

  it("writes, in English, each title the service writes, as the middle of the note: the title with a small first letter", () => {
    for (const { id, titles } of WARNINGS.filter(({ id }) => !NOTED.includes(id))) {
      const words = checks[id];
      const forms = typeof words === "string" ? [words] : Object.values(words);
      expect(titles.map(lowered).sort(), id).toEqual([...forms].sort());
    }
  });

  /** The note a report writes on a run of FIXTURE's with this check. */
  const noteOn = (t: Catalogue, check: Pick<Diagnostic, "id" | "title" | "evidence">) => {
    const run = { ...FIXTURE.runs[0], diagnostics: [{ ...check, severity: "warning" as const, levers: [] }] };
    return composeReport({ ...FIXTURE, runs: [run] }, NOW, t).sections.find((s) => s.id === "results")!.blocks.flatMap((b) => (b.kind === "note" ? [b.text] : []));
  };

  it.each(OTHERS)("in %s, words the check in the language when the service's title is the one the catalogue knows", (locale) => {
    const t = catalogueFor(locale);
    const cfr = { id: "cfr_out_of_range", title: "The case fatality ratio is outside the literature range", evidence: {} };
    expect(noteOn(t, cfr)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.cfr_out_of_range)]);
    // the two titles of an early fade-out, chosen by the evidence as the service chooses them
    const nobody = { id: "early_fadeout", title: "The seeding infected nobody", evidence: { seeds: 0, total_infected: 0 } };
    expect(noteOn(t, nobody)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.early_fadeout.nobody)]);
    const died = { id: "early_fadeout", title: "The outbreak died out early", evidence: { seeds: 10, total_infected: 14 } };
    expect(noteOn(t, died)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.early_fadeout.diedOut)]);
  });

  it.each(OTHERS)("in %s, keeps the whole note in English, with the service's title, for a check the catalogue does not know or whose title has changed", (locale) => {
    const t = catalogueFor(locale);
    expect(noteOn(t, { id: "new_check", title: "Something new happened", evidence: {} })).toEqual(["Warning on Run 1: something new happened."]);
    expect(noteOn(t, { id: "cfr_out_of_range", title: "The case fatality ratio is above the literature range", evidence: {} })).toEqual(["Warning on Run 1: the case fatality ratio is above the literature range."]);
    // the evidence says the seeding reached people, but the title says it did not: the service's rule has moved on
    expect(noteOn(t, { id: "early_fadeout", title: "The seeding infected nobody", evidence: { seeds: 10, total_infected: 14 } })).toEqual(["Warning on Run 1: the seeding infected nobody."]);
  });

  it("writes in English what it always wrote, whether the catalogue knows the check or not", () => {
    expect(noteOn(en, { id: "new_check", title: "Something new happened", evidence: {} })).toEqual(["Warning on Run 1: something new happened."]);
    expect(noteOn(en, { id: "cfr_out_of_range", title: "The case fatality ratio is outside the literature range", evidence: {} })).toEqual(["Warning on Run 1: the case fatality ratio is outside the literature range."]);
  });
});

describe("the language's list", () => {
  it.each<[Locale, string[]]>([
    ["en", ["Run 1", "Run 1 and Run 2", "Run 1, Run 2 and Run 3"]],
    ["es", ["Simulación 1", "Simulación 1 y Simulación 2", "Simulación 1, Simulación 2 y Simulación 3"]],
    ["fr", ["Simulation 1", "Simulation 1 et Simulation 2", "Simulation 1, Simulation 2 et Simulation 3"]],
    ["zh", ["第 1 次运行", "第 1 次运行和第 2 次运行", "第 1 次运行、第 2 次运行和第 3 次运行"]],
  ])("joins whole items in %s: a, b and c", (locale, lists) => {
    const t = catalogueFor(locale);
    const runs = [1, 2, 3].map(t.common.run);
    expect([1, 2, 3].map((n) => t.report.list(runs.slice(0, n)))).toEqual(lists);
  });
});
