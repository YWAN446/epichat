import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { catalogueFor } from "@/lib/i18n/catalogue";
import { wordCount, type SectionId } from "@/lib/report/document";
import { TOOLS } from "@/lib/tools/index";
import { NOT_READY, NOT_SAVED, WriteReportInput, namedRuns, writeReport, type WriteReportArgs } from "@/lib/tools/writeReport";
import { FIXTURE } from "../report/fixture";
import { makeDeps } from "./helpers";

const NARRATIVE = FIXTURE.narrative;
const SECTIONS = ["summary", "results", "meaning", "modelled", "decisions", "limitations", "next_steps", "appendix"];
/** The narrative of Task 1's recording of write_report's answers (tests/i18n/englishUnchanged.test.ts, UNNUMBERED). */
const UNNUMBERED: WriteReportArgs = { summary: "An epidemic of measles in Kenya, with and without vaccination.", meaning: "- Vaccination lowers the peak.", limitations: "Homogeneous mixing.", next_steps: "Try 95% coverage." };
/** An answer as Task 1 recorded it, by its label (tests/fixtures/english/report-words.txt). */
function recordedAnswer(label: string): string {
  const line = readFileSync(new URL("../fixtures/english/report-words.txt", import.meta.url), "utf8").split(/\r?\n/).find((text) => text.startsWith(`${label}: `));
  if (!line) throw new Error(`no recorded answer "${label}"`);
  return line.slice(label.length + 2);
}

describe("the runs a report's text names (audit 2026-12-07, review)", () => {
  it("reads single runs, lists and ranges", () => {
    expect(namedRuns("Run 5 cut contacts; Run 6 did not.", 6)).toEqual([5, 6]);
    expect(namedRuns("Runs 3 and 5 differ", 6)).toEqual([3, 5]);
    expect(namedRuns("Runs 3, 4, and 5", 6)).toEqual([3, 4, 5]);
    expect(namedRuns("Runs 3 to 6 agree", 6)).toEqual([3, 4, 5, 6]);        // the runs between count too
    expect(namedRuns("Run #2 and Run" + String.fromCharCode(160) + "4.", 6)).toEqual([2, 4]);
    expect(namedRuns("Better than Run 5, the baseline. See Run 6.", 6)).toEqual([5, 6]);
  });
  it("leaves counts alone", () => {
    expect(namedRuns("In Run 6, 151 fewer people were infected", 6)).toEqual([6]);
    expect(namedRuns("Compared with Run 5, 39,699 people", 6)).toEqual([5]);
    expect(namedRuns("Run 5 and 3 replicates", 6)).toEqual([5]);
    expect(namedRuns("Run 6-40% cut", 6)).toEqual([6]);
    expect(namedRuns("Run 20 replicates to see the spread. Run 30 more days. Run 3 replicates.", 6)).toEqual([]);
    expect(namedRuns("Run 151 is not a run of this conversation", 6)).toEqual([]);
    expect(namedRuns("Rerun 5 times; a run of 2 years", 6)).toEqual([]);
  });
});

describe("write_report", () => {
  it("offers the model every field the tool takes (review)", () => {
    const schema = TOOLS.find((t) => t.name === "write_report")!.input_schema as { properties: Record<string, unknown> };
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(WriteReportInput.shape).sort());
  });
  it("refuses decisions that name an uncovered run, and falls back to the recap without decisions", async () => {
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns: FIXTURE.runs, recap: ["Kept R0 at 15"] });
    expect((await writeReport({ ...NARRATIVE, runs: [1, 2], decisions: ["Run 3 used agents"] }, deps)).content).toContain("the text names Run 3");
    await writeReport(NARRATIVE, deps);
    expect(deps.reportsWritten[0].document.sections.find((s) => s.id === "decisions")!.blocks).toEqual([{ kind: "bullets", items: ["Kept R0 at 15"] }]);
  });
  it("report covers chosen runs, by the panel's numbers (round-1 spec 8)", async () => {
    const reportRuns = FIXTURE.runs.map((r, i) => ({ ...r, index: i + 3 }));
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns, recap: FIXTURE.recap });
    // audit 2026-12-07: text that names a run the tables do not cover is refused, with the numbers to use
    const refused = await writeReport({ ...NARRATIVE, runs: [3, 5] }, deps);
    expect(refused.content).toBe("REPORT NOT WRITTEN: the text names Run 2, but this report's tables and figure cover Run 3 and 5, numbered as in the Runs section. Name the covered runs by those numbers, describe any other run in words without a number, and call write_report again.");
    expect(deps.reportsWritten).toHaveLength(0);
    await writeReport({ ...NARRATIVE, meaning: "- Runs 3 and 5 differ: Run 5 beats run 3\n- Deaths stay low", runs: [3, 5] }, deps);
    const table = deps.reportsWritten[0].document.sections.find((s) => s.id === "results")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows.map((row) => row[0])).toEqual(["Run 3", "Run 5"]);
  });

  it("report refuses a run outside the scenario", async () => {
    const reportRuns = FIXTURE.runs.map((r, i) => ({ ...r, index: i + 3 }));
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns, recap: FIXTURE.recap });
    const out = await writeReport({ ...NARRATIVE, runs: [2] }, deps);
    expect(out.content).toBe("REPORT NOT WRITTEN: run 2 is not one of this scenario's runs; its runs are 3, 4 and 5.");
    expect(deps.reportsWritten).toHaveLength(0);
  });

  it("refuses before a run", async () => {
    const deps = makeDeps();
    const out = await writeReport(NARRATIVE, deps);
    expect(out).toEqual({ content: NOT_READY });
    expect(NOT_READY).toBe("REPORT NOT READY: run the simulation before writing a report.");
    expect(deps.reportsWritten).toHaveLength(0);
  });

  it("composes, stores a version, flags the scenario, and answers the model with the payload", async () => {
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns: FIXTURE.runs, recap: FIXTURE.recap, nextVersion: 3, reportId: "rep-3" });
    const out = await writeReport(NARRATIVE, deps);
    expect(out.isError).toBeUndefined();
    expect(out.content).toBe(
      `Report written: "Measles in Kenya, SIR model, 1 year", version 3, covering Run 1, 2 and 3, 8 sections, ~${wordCount(NARRATIVE).count} words. The participant can download it from the Dashboard's Report section as Markdown, HTML, Word, or PDF.`,
    );
    expect(out.payload).toMatchObject({ kind: "report", report_id: "rep-3", version: 3, title: "Measles in Kenya, SIR model, 1 year", words: wordCount(NARRATIVE).count });
    expect((out.payload as { sections: { id: string }[] }).sections.map((s) => s.id)).toEqual(SECTIONS);
    expect(deps.scenario.hasReport).toBe(true);
    expect(deps.scenario.reportCurrent).toBe(true);
    expect(deps.reportsWritten[0]).toMatchObject({ version: 3, title: "Measles in Kenya, SIR model, 1 year", language: "en", narrative: NARRATIVE });
    expect(deps.reportsWritten[0].document.sections).toHaveLength(8);
    const literature = deps.reportsWritten[0].document.sections.find((s) => s.id === "appendix")!.blocks.find((b) => b.kind === "table" && b.caption === "Literature parameters");
    expect(literature).toBeDefined();
  });

  it("stores an English report's payload as it always was: no language, no unit", async () => {
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns: FIXTURE.runs, recap: FIXTURE.recap, nextVersion: 3, reportId: "rep-3" });
    const out = await writeReport(NARRATIVE, deps);
    const document = deps.reportsWritten[0].document;
    expect(out.payload).toEqual({ kind: "report", report_id: "rep-3", version: 3, title: document.title, sections: document.sections.map((s) => ({ id: s.id, heading: s.heading })), words: wordCount(NARRATIVE).count });
    expect(Object.keys(out.payload!)).toEqual(["kind", "report_id", "version", "title", "sections", "words"]);
    expect(document.language).toBe("en");
  });

  it("on a Spanish page, writes the report in Spanish and says so in the row, the document and the payload; tells the assistant in English", async () => {
    const es = catalogueFor("es");
    const ready = { ...FIXTURE.scenario, hasRun: true };
    const deps = makeDeps({ scenario: ready, reportRuns: FIXTURE.runs, texts: es });
    const out = await writeReport(UNNUMBERED, deps);
    const [row] = deps.reportsWritten;
    const title = row.document.title;
    expect(title).toBe("Sarampión en Kenia, modelo SIR, 1 año");
    expect(row.language).toBe("es");
    expect(row.document.language).toBe("es");
    expect(out.payload).toEqual({
      kind: "report", report_id: "rep-1", version: 1, title,
      sections: SECTIONS.map((id) => ({ id, heading: es.report.sections[id as SectionId] })),
      words: wordCount(UNNUMBERED).count, language: "es",
    });
    // the sentence Task 1 recorded for this narrative on an English page, with the report's own title, which is Spanish
    expect(out.content).toBe(recordedAnswer("written, every run, its title made from the scenario").replace('"Measles in Kenya, SIR model, 1 year"', `"${title}"`));
    // the refusals are the English ones too
    expect((await writeReport(UNNUMBERED, makeDeps({ texts: es }))).content).toBe(NOT_READY);
    expect((await writeReport({ ...UNNUMBERED, runs: [4] }, makeDeps({ scenario: ready, reportRuns: FIXTURE.runs, texts: es }))).content).toBe(recordedAnswer("a run asked for that is not the scenario's"));
  });

  it("counts a report written mostly in Chinese in characters, and tells the assistant so", async () => {
    const zh = catalogueFor("zh");
    const chinese = { summary: "麻疹在肯尼亚传播：Run 1、Run 2 和 Run 3 比较了没有措施和接种疫苗两种情况，接种使高峰明显下降，死亡人数也随之减少。", meaning: "- 疫苗接种降低了高峰，也推迟了高峰到来的时间。", limitations: "模型假设人群均匀混合，年龄结构采用全国数据。", next_steps: "尝试更早开始的接种活动。" };
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario, hasRun: true }, reportRuns: FIXTURE.runs, texts: zh });
    const out = await writeReport(chinese, deps);
    const count = wordCount(chinese);
    expect(count.unit).toBe("characters");
    expect(out.payload).toMatchObject({ kind: "report", words: count.count, unit: "characters", language: "zh" });
    expect(out.content).toBe(
      `Report written: "${deps.reportsWritten[0].document.title}", version 1, covering Run 1, 2 and 3, 8 sections, ~${count.count} characters. The participant can download it from the Dashboard's Report section as Markdown, HTML, Word, or PDF.`,
    );
    // the same narrative on an English page: an English report, its count still in characters
    const english = makeDeps({ scenario: { ...FIXTURE.scenario, hasRun: true }, reportRuns: FIXTURE.runs });
    const written = await writeReport(chinese, english);
    expect(written.payload).toMatchObject({ words: count.count, unit: "characters" });
    expect(written.payload).not.toHaveProperty("language");
  });

  it("refuses when the scenario has no successful run even though it ran once", async () => {
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario, hasRun: true }, reportRuns: [] });
    expect((await writeReport(NARRATIVE, deps)).content).toBe(NOT_READY);
    expect(deps.reportsWritten).toHaveLength(0);
  });

  it("reports a storage failure as an error and leaves the flags alone", async () => {
    const deps = makeDeps({ scenario: { ...FIXTURE.scenario }, reportRuns: FIXTURE.runs, reportId: null });
    const out = await writeReport(NARRATIVE, deps);
    expect(out.isError).toBe(true);
    expect(out.content).toBe(NOT_SAVED);
    expect(out.payload).toEqual({ kind: "tool_error", message: NOT_SAVED });
    expect(deps.scenario.hasReport).toBe(false);
    expect(deps.scenario.reportCurrent).toBe(false);
  });
});
