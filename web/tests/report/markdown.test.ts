import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { composeReport } from "@/lib/report/compose";
import { narrativeBlocks, type ReportBlock, type ReportDocument } from "@/lib/report/document";
import { renderMarkdown } from "@/lib/report/markdown";
import { FIXTURE, namedBranches } from "./fixture";

const docOf = (blocks: ReportBlock[]): ReportDocument => ({ version: 1, title: "T", subtitle: "S", generatedAt: "2026-11-21T00:00:00Z", language: "en", sections: [{ id: "summary", heading: "Summary", blocks }] });

describe("bold runs in Markdown (round-1 UI cleanup)", () => {
  it("keeps the bold marks and the list", () => {
    const md = renderMarkdown(docOf(narrativeBlocks("**Peak:** day 40\n\nOptions:\n- close schools\n- **vaccinate** early")));
    expect(md).toContain("**Peak:** day 40");
    expect(md).toContain("Options:\n\n- close schools\n- **vaccinate** early");
  });

  it("escapes inside runs and leaves a block without runs as it was", () => {
    expect(renderMarkdown(docOf([{ kind: "paragraph", text: "2 * 3" }]))).toContain("2 \\* 3");
    expect(renderMarkdown(docOf([{ kind: "paragraph", text: "a*b", runs: [{ text: "a*b", bold: true }] }]))).toContain("**a\\*b**");
  });
});

describe("renderMarkdown", () => {
  const md = renderMarkdown(composeReport(FIXTURE, new Date("2026-10-09T15:00:00Z"), en));

  it("writes the title, the subtitle, every heading, and GitHub tables", () => {
    expect(md.startsWith("# Measles in Kenya, SIR model, 1 year\n\n*EpiChat report · version 2 · 9 October 2026*\n")).toBe(true);
    for (const heading of ["## Summary", "## Key results", "## What the results mean", "## What was modelled", "## Decisions made", "## Limitations and assumptions", "## Suggested next steps", "## Appendix"]) {
      expect(md).toContain(heading);
    }
    expect(md).toContain("| Run | Peak day | Peak infected | Attack rate | Disease deaths |\n| --- | --- | --- | --- | --- |\n| Run 1 | Day 40 | 900 | 40.0% | 12 |");
    expect(md).toContain("- Run 2 beats run 1\n- Deaths stay low");
    expect(md).toContain("*Figure: People infected over time, every run. The chart is in the HTML and PDF versions of this report.*");
    expect(md).toContain("| Country | Kenya |");
    expect(md).toContain("**Data sources**");
    expect(md.endsWith("\n")).toBe(true);
  });

  it("folds line breaks inside a table cell so the table survives", () => {
    const doc = composeReport({ ...FIXTURE, runs: [{ ...FIXTURE.runs[0], repairs: [{ attempt: 1, error: "Traceback (most recent call last):\n  File x\nValueError: bad", changes: [] }] }] }, new Date(), en);
    const text = renderMarkdown(doc);
    expect(text).toContain("| Run 1 | 1 | Traceback (most recent call last): File x ValueError: bad |  |");
  });

  it("keeps pipes and markup literal", () => {
    const doc = composeReport({ ...FIXTURE, narrative: { ...FIXTURE.narrative, summary: "A | B and **now bold** and 2 * 3 <b>x</b>" } }, new Date(), en);
    const text = renderMarkdown(doc);
    expect(text).toContain("A \\| B and **now bold** and 2 \\* 3 \\<b\\>x\\</b\\>");   // round-1 UI cleanup: paired bold marks are bold; a lone star stays literal
  });
});

/** The words the Markdown renderer writes itself, in English. */
const OWN_WORDS = ["Setting", "Value", "Figure:", "Diagram:", "The chart is in", "The drawing is in"];
const NOW = new Date("2026-10-09T15:00:00Z");
/** A recording of tests/fixtures/english, its line endings as written. */
const recording = (name: string) => readFileSync(new URL(`../fixtures/english/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
/** A document without the headers of its tables of settings, as a document stored before them is. */
const withoutColumns = (doc: ReportDocument): ReportDocument => ({
  ...doc,
  sections: doc.sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => (block.kind === "keyValues" ? { kind: "keyValues", items: block.items } : block)) })),
});

describe("renderMarkdown in the document's language (multi-language stage 4)", () => {
  it.each(["es", "fr", "zh"] as const)("writes none of its own English words in a report in %s", (locale) => {
    for (const [name, input] of namedBranches()) {
      const md = renderMarkdown(composeReport(input, NOW, catalogueFor(locale)));
      expect(OWN_WORDS.filter((words) => md.includes(words)), name).toEqual([]);
    }
  });

  it.each(["es", "fr", "zh"] as const)("in %s, heads a table of settings with its two columns, or, without them, with the language's", (locale) => {
    const t = catalogueFor(locale);
    const head = `| ${t.report.renderers.setting} | ${t.report.renderers.value} |`;
    const doc = composeReport(FIXTURE, NOW, t);
    expect(renderMarkdown(doc)).toContain(head);
    expect(renderMarkdown(withoutColumns(doc))).toBe(renderMarkdown(doc));
    const named = { ...doc, sections: doc.sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => (block.kind === "keyValues" ? { ...block, columns: ["Key", "Its value"] as [string, string] } : block)) })) };
    expect(renderMarkdown(named)).toContain("| Key | Its value |");
    expect(renderMarkdown(named)).not.toContain(head);
  });

  it.each(["es", "fr", "zh"] as const)("in %s, writes a figure's and a diagram's line in the language", (locale) => {
    const t = catalogueFor(locale);
    const doc: ReportDocument = {
      version: 1, title: "T", subtitle: "S", generatedAt: "2026-11-21T00:00:00Z", language: locale,
      sections: [{ id: "results", heading: "H", blocks: [
        { kind: "figure", id: "infected", caption: "C1", xLabel: "x", yLabel: "y", lines: [] },
        { kind: "diagram", id: "model-diagram", caption: "C2.", width: 10, height: 10, nodes: [], arrows: [] },
      ] }],
    };
    const md = renderMarkdown(doc);
    expect(md).toContain(`*${t.report.renderers.figure("C1")}*`);
    expect(md).toContain(`*${t.report.renderers.diagram("C2.")}*`);
  });

  it("in French, names the model's diagram once: its caption, then where the drawing is", () => {
    const fr = catalogueFor("fr");
    const doc: ReportDocument = {
      version: 1, title: "T", subtitle: "S", generatedAt: "2026-11-21T00:00:00Z", language: "fr",
      sections: [{ id: "results", heading: "H", blocks: [
        { kind: "diagram", id: "model-diagram", caption: fr.report.structure.diagram(fr.common.run(1)), width: 10, height: 10, nodes: [], arrows: [] },
      ] }],
    };
    expect(renderMarkdown(doc)).toContain(
      "\n*Schéma du modèle (Simulation 1)\u00a0: les états par lesquels passe une personne, d'après le schéma du modèle fourni par Starsim. En pointillés\u00a0: la transmission. Les mesures telles que la vaccination et le traitement agissent sur ces flèches et ne sont pas représentées. Le schéma se trouve dans les versions HTML, Word et PDF de ce rapport.*\n",
    );
  });

  it("writes an English document as it always did, its tables of settings headed Setting and Value, with the headers named or not", () => {
    const doc = composeReport(FIXTURE, NOW, en);
    expect(renderMarkdown(doc)).toBe(recording("report.md.txt"));
    const named = { ...doc, sections: doc.sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => (block.kind === "keyValues" ? { ...block, columns: ["Setting", "Value"] as [string, string] } : block)) })) };
    expect(renderMarkdown(named)).toBe(recording("report.md.txt"));
  });

  it.each(["differences", "replicates", "diagram"])("renders the recorded English document of %s, read back and without headers, as recorded", (name) => {
    const stored = JSON.parse(recording(`report-branch-${name}.json.txt`)) as ReportDocument;
    expect(renderMarkdown(withoutColumns(stored))).toBe(recording(`report-branch-${name}.md.txt`));
  });

  it("reads a document that names no language, or one it does not know, as English", () => {
    const doc = composeReport(FIXTURE, NOW, en);
    const unnamed: Partial<ReportDocument> = { ...doc };
    delete unnamed.language;
    expect(renderMarkdown(unnamed as ReportDocument)).toBe(renderMarkdown(doc));
    expect(renderMarkdown({ ...doc, language: "de" })).toBe(renderMarkdown(doc));
  });
});
