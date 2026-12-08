import { describe, expect, it } from "vitest";

import { wordCount } from "@/lib/report/document";
import { TOOLS } from "@/lib/tools/index";
import { NOT_READY, NOT_SAVED, WriteReportInput, namedRuns, writeReport } from "@/lib/tools/writeReport";
import { FIXTURE } from "../report/fixture";
import { makeDeps } from "./helpers";

const NARRATIVE = FIXTURE.narrative;
const SECTIONS = ["summary", "results", "meaning", "modelled", "decisions", "limitations", "next_steps", "appendix"];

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
      `Report written: "Measles in Kenya, SIR model, 1 year", version 3, covering Run 1, 2 and 3, 8 sections, ~${wordCount(NARRATIVE)} words. The participant can download it from the Dashboard's Report section as Markdown, HTML, Word, or PDF.`,
    );
    expect(out.payload).toMatchObject({ kind: "report", report_id: "rep-3", version: 3, title: "Measles in Kenya, SIR model, 1 year", words: wordCount(NARRATIVE) });
    expect((out.payload as { sections: { id: string }[] }).sections.map((s) => s.id)).toEqual(SECTIONS);
    expect(deps.scenario.hasReport).toBe(true);
    expect(deps.scenario.reportCurrent).toBe(true);
    expect(deps.reportsWritten[0]).toMatchObject({ version: 3, title: "Measles in Kenya, SIR model, 1 year", language: "en", narrative: NARRATIVE });
    expect(deps.reportsWritten[0].document.sections).toHaveLength(8);
    const literature = deps.reportsWritten[0].document.sections.find((s) => s.id === "appendix")!.blocks.find((b) => b.kind === "table" && b.caption === "Literature parameters");
    expect(literature).toBeDefined();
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
