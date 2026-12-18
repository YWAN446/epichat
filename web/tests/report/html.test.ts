import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { composeReport } from "@/lib/report/compose";
import { narrativeBlocks, type ReportBlock, type ReportDocument } from "@/lib/report/document";
import { escapeHtml, renderHtml } from "@/lib/report/html";
import { FIXTURE, namedBranches } from "./fixture";

const docOf = (blocks: ReportBlock[]): ReportDocument => ({ version: 1, title: "T", subtitle: "S", generatedAt: "2026-11-21T00:00:00Z", language: "en", sections: [{ id: "summary", heading: "Summary", blocks }] });

describe("bold runs in HTML (round-1 UI cleanup)", () => {
  it("renders bold runs as strong, in paragraphs and list items", () => {
    const html = renderHtml(docOf(narrativeBlocks("**Peak:** day 40\n\nOptions:\n- close schools\n- **vaccinate** early")));
    expect(html).toContain("<p><strong>Peak:</strong> day 40</p>");
    expect(html).toContain("<p>Options:</p><ul><li>close schools</li><li><strong>vaccinate</strong> early</li></ul>");
  });

  it("escapes inside runs and leaves a block without runs as it was", () => {
    expect(renderHtml(docOf([{ kind: "paragraph", text: "a <b> & **c**" }]))).toContain("<p>a &lt;b&gt; &amp; **c**</p>");
    expect(renderHtml(docOf([{ kind: "paragraph", text: "x<y", runs: [{ text: "x<y", bold: true }] }]))).toContain("<p><strong>x&lt;y</strong></p>");
  });
});

describe("renderHtml", () => {
  const html = renderHtml(composeReport(FIXTURE, new Date("2026-10-09T15:00:00Z"), en));

  it("is one self-contained page with the sections, tables, and an inline chart, and no script", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain("<title>Measles in Kenya, SIR model, 1 year</title>");
    expect(html).toContain("@page");
    expect(html).toContain("<h2>Key results</h2>");
    expect(html).toContain("<th>Attack rate</th>");
    expect(html).toContain("<td>40.0%</td>");
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html.match(/<path /g)).toHaveLength(2);
    expect(html).toContain("<li>Run 2 beats run 1</li>");
    expect(html).toContain("<dt>Country</dt><dd>Kenya</dd>");
    expect(html).toContain('<p class="note">Run 3&#39;s curve is not available.</p>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("href=");
  });

  it("escapes every text node", () => {
    const doc = composeReport({ ...FIXTURE, narrative: { ...FIXTURE.narrative, title: "<script>alert(1)</script> & co", summary: "Tom & Jerry <3" } }, new Date(), en);
    const text = renderHtml(doc);
    expect(text).toContain("<title>&lt;script&gt;alert(1)&lt;/script&gt; &amp; co</title>");
    expect(text).toContain("Tom &amp; Jerry &lt;3");
    expect(text).not.toContain("<script>alert");
    expect(escapeHtml(`"quoted" & 'single'`)).toBe("&quot;quoted&quot; &amp; &#39;single&#39;");
  });
});

/** The words the renderers write themselves, in English. */
const OWN_WORDS = ["Setting", "Value", "Figure:", "Diagram:", "The chart is in", "The drawing is in"];
const NOW = new Date("2026-10-09T15:00:00Z");
/** A recording of tests/fixtures/english, its line endings as written. */
const recording = (name: string) => readFileSync(new URL(`../fixtures/english/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
/** The fonts of the page's text, as the style sets them. */
const fontsOf = (html: string) => /html \{[^}]*font: 16px\/1\.5 ([^;]*);/.exec(html)?.[1];

describe("renderHtml in the document's language (multi-language stage 4)", () => {
  it.each<["es" | "fr" | "zh", string]>([["es", "es"], ["fr", "fr"], ["zh", "zh-Hans"]])("in %s, says its language as the pages do (lang=\"%s\") and writes none of its own English words", (locale, lang) => {
    for (const [name, input] of namedBranches()) {
      const html = renderHtml(composeReport(input, NOW, catalogueFor(locale)));
      expect(html.startsWith(`<!doctype html><html lang="${lang}">`), name).toBe(true);
      expect(OWN_WORDS.filter((words) => html.includes(words)), name).toEqual([]);
    }
  });

  it("sets Chinese in the pages' Chinese serif fonts after Georgia, and the other languages in Georgia as before", () => {
    const fonts = (locale: "en" | "es" | "fr" | "zh") => fontsOf(renderHtml(composeReport(FIXTURE, NOW, catalogueFor(locale))));
    expect(fonts("en")).toBe('Georgia, "Source Serif Pro", serif');
    expect(fonts("es")).toBe(fonts("en"));
    expect(fonts("fr")).toBe(fonts("en"));
    expect(fonts("zh")).toBe('Georgia, "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", SimSun, "Source Serif Pro", serif');
  });

  // Task 8, at 360 px: in Spanish and French the table of results is wider than the page, the appendix's more so; on a narrow
  // screen a table scrolls in its own box, the text around it at the page's width. English keeps its page as recorded.
  it("on a narrow screen lets a table wider than the page scroll in its own box in es, fr and zh, and only there", () => {
    const rule = /@media screen and \(max-width: 40rem\) \{ table \{ display: block; overflow-x: auto; \} \}/;
    for (const locale of ["es", "fr", "zh"] as const) expect(renderHtml(composeReport(FIXTURE, NOW, catalogueFor(locale))), locale).toMatch(rule);
    expect(renderHtml(composeReport(FIXTURE, NOW, en))).not.toMatch(/overflow-x/);
  });

  it("writes an English document as it always did, lang=\"en\"", () => {
    const html = renderHtml(composeReport(FIXTURE, NOW, en));
    expect(html).toBe(recording("report.html.txt"));
    expect(html.startsWith('<!doctype html><html lang="en">')).toBe(true);
  });

  it.each(["differences", "replicates", "diagram"])("renders the recorded English document of %s, read back, as recorded", (name) => {
    const stored = JSON.parse(recording(`report-branch-${name}.json.txt`)) as ReportDocument;
    expect(renderHtml(stored)).toBe(recording(`report-branch-${name}.html.txt`));
  });

  it("reads a document that names no language, or one it does not know, as English", () => {
    const doc = composeReport(FIXTURE, NOW, en);
    const unnamed: Partial<ReportDocument> = { ...doc };
    delete unnamed.language;
    expect(renderHtml(unnamed as ReportDocument)).toBe(renderHtml(doc));
    expect(renderHtml({ ...doc, language: "de" })).toBe(renderHtml(doc));
  });
});
