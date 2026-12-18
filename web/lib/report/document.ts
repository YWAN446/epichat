/** The report as one structured document (report spec, section 4). Every renderer reads this; nothing else. */
import { thinPoints } from "@/lib/client/chart";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/locales";

export const DOCUMENT_VERSION = 1 as const;
export const MAX_FIGURE_POINTS = 400;

export type SectionId = "summary" | "results" | "meaning" | "modelled" | "decisions" | "limitations" | "next_steps" | "appendix";

/** `band`: a replicate run's 10th and 90th percentiles on the same days as the line, drawn as shading under it. */
export type FigureLine = { label: string; x: number[]; y: number[]; band?: { lower: number[]; upper: number[] } };

/** A stretch of the x axis shaded behind the lines (a measure in place); the caption says what is shaded. */
export type FigureSpan = { start: number; end: number; label: string };

/** The most a diagram can hold and still be drawn in Word and PDF (sim/report_render.py MAX_NODES, MAX_ARROWS, MAX_DIAGRAM_SIZE). */
export const DIAGRAM_LIMITS = { nodes: 40, arrows: 160, size: 4000 } as const;

/** A box of a diagram, by its centre, in the diagram's own units (x to the right, y down). */
export type DiagramNode = { label: string; x: number; y: number; w: number; h: number };
/** An arrow of a diagram: straight from `from` to `to`, or bent through `via` (a quadratic curve); its label at `at`. */
export type DiagramArrow = { from: [number, number]; to: [number, number]; via?: [number, number]; label: string; at: [number, number]; anchor: "start" | "middle" | "end"; dashed?: true };

/** A stretch of text in one weight. A block's runs, joined, are its plain text. */
export type TextRun = { text: string; bold?: true };

/** `runs` and `itemRuns` (one list per item) are present only when some of the text is bold; a renderer without them shows the plain text. */
export type ReportBlock =
  | { kind: "paragraph"; text: string; runs?: TextRun[] }
  | { kind: "bullets"; items: string[]; itemRuns?: TextRun[][] }
  | { kind: "table"; caption?: string; columns: string[]; rows: string[][] }
  | { kind: "keyValues"; items: [string, string][]; /** Its two columns' headers, in a report not in English (report.renderers); a renderer without them takes its language's. */ columns?: [string, string] }
  | { kind: "figure"; id: string; caption: string; xLabel: string; yLabel: string; lines: FigureLine[]; spans?: FigureSpan[]; level?: { value: number; label: string } }
  | { kind: "diagram"; id: string; caption: string; width: number; height: number; nodes: DiagramNode[]; arrows: DiagramArrow[] }
  | { kind: "note"; text: string };

export type ReportSection = { id: SectionId; heading: string; blocks: ReportBlock[] };

export type ReportDocument = {
  version: typeof DOCUMENT_VERSION;
  title: string;
  subtitle: string;
  generatedAt: string;
  /** The language it was written in, a code of LOCALES; a document stored before stage 4 says "en" (languageOf). */
  language: string;
  sections: ReportSection[];
};

/** The language of a stored document: its own when it names one of LOCALES, English when it names none or another. */
export function languageOf(doc: { language?: string }): Locale {
  return isLocale(doc.language) ? doc.language : DEFAULT_LOCALE;
}

/** The model's part, validated by the tool's schema. */
export type ReportNarrative = { title?: string; decisions?: string[]; summary: string; meaning: string; limitations: string; next_steps: string };

/**
 * The stored tool result: enough for the panel; the document lives in the reports table. `title` and the headings are in the
 * report's language: `language`, absent for English (every report written before stage 4 of the languages, or on a page in
 * English). `words` is the narrative's count (wordCount), in characters when `unit` says so, else in words.
 */
export type ReportPayload = {
  kind: "report";
  report_id: string | null;
  version: number;
  title: string;
  sections: { id: SectionId; heading: string }[];
  words: number;
  unit?: "characters";
  language?: Locale;
};

const BULLET = /^\s*[-*]\s+/;

const NUMBERED = /^\d+[.)]\s+/;
/**
 * `**bold**`: the bold text is not empty and neither starts nor ends with a space, and the marks do not
 * touch a Latin letter, a digit or another star on their outer side, so `2**3 and 4**5` and `***x***` stay as typed.
 */
const BOLD = /(?<![\w*])\*\*(?!\s)((?:(?!\*\*).)+?)(?<!\s)\*\*(?![\w*])/g;

/** The text without its bold marks, and the runs when any of it is bold. Marks that do not pair up stay as typed. */
export function textRuns(source: string): { text: string; runs?: TextRun[] } {
  const runs: TextRun[] = [];
  let at = 0;
  for (const match of source.matchAll(BOLD)) {
    if (match.index > at) runs.push({ text: source.slice(at, match.index) });
    runs.push({ text: match[1], bold: true });
    at = match.index + match[0].length;
  }
  if (runs.length === 0) return { text: source };
  if (at < source.length) runs.push({ text: source.slice(at) });
  return { text: runs.map((run) => run.text).join(""), runs };
}

function paragraph(lines: string[]): ReportBlock {
  return { kind: "paragraph", ...textRuns(lines.join(" ")) };
}

function bullets(lines: string[]): ReportBlock {
  const parsed = lines.map((line) => textRuns(line.replace(BULLET, "")));
  const items = parsed.map((item) => item.text);
  return parsed.some((item) => item.runs) ? { kind: "bullets", items, itemRuns: parsed.map((item) => item.runs ?? [{ text: item.text }]) } : { kind: "bullets", items };
}

/**
 * Blank-line-separated chunks. Within a chunk, a run of dash or star lines is a
 * bullet list, a numbered line is its own paragraph (its number kept), and
 * other neighbouring lines join into one paragraph. `**bold**` becomes runs.
 */
export function narrativeBlocks(text: string): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    let prose: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (prose.length > 0) blocks.push(paragraph(prose));
      if (list.length > 0) blocks.push(bullets(list));
      prose = [];
      list = [];
    };
    for (const line of lines) {
      if (BULLET.test(line)) {
        if (prose.length > 0) flush();
        list.push(line);
      } else if (NUMBERED.test(line)) {
        flush();
        blocks.push(paragraph([line]));
      } else {
        if (list.length > 0) flush();
        prose.push(line);
      }
    }
    flush();
  }
  return blocks;
}

/** One line of a figure, thinned so a long run cannot bloat the document; a band the same length is thinned on the same days. */
export function figureLine(label: string, x: number[], y: number[], band?: { lower: number[]; upper: number[] }): FigureLine {
  const points = thinPoints(x, y, MAX_FIGURE_POINTS);
  const line: FigureLine = { label, x: points.map((p) => p.x), y: points.map((p) => p.y) };
  if (band && band.lower.length === y.length && band.upper.length === y.length && x.length === y.length) {
    const thin = (values: number[]) => thinPoints(x, values, MAX_FIGURE_POINTS).map((p) => p.y);
    line.band = { lower: thin(band.lower), upper: thin(band.upper) };
  }
  return line;
}

/** A Han character, or a run of other letters or digits (a combining mark stays with its letter). */
const COUNTED = /\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}])+/gu;
const HAN = /^\p{Script=Han}$/u;

/**
 * How long the assistant's part of a report is: the four sections, not the title or the decisions. A text written mostly in
 * Chinese has no spaces between its words, so when more than half of what it counts is Han the count is in characters (each
 * Han character one, each run of other letters or digits one, punctuation none); else it is in words, counted by spaces as it
 * always was.
 */
export function wordCount(narrative: ReportNarrative): { count: number; unit: "words" | "characters" } {
  const texts = [narrative.summary, narrative.meaning, narrative.limitations, narrative.next_steps];
  const counted = texts.flatMap((text) => text.match(COUNTED) ?? []);
  const han = counted.filter((piece) => HAN.test(piece)).length;
  if (han * 2 > counted.length) return { count: counted.length, unit: "characters" };
  return { count: texts.reduce((n, text) => n + (text.match(/\S+/g)?.length ?? 0), 0), unit: "words" };
}
