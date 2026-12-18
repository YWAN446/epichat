/**
 * The report as Markdown: headings, paragraphs, bullets, GitHub tables; figures become a one-line note (report spec, section 11).
 * The few words it writes itself are the catalogue's, in the document's language (report.renderers).
 */
import { catalogueFor } from "@/lib/i18n/catalogue";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import { languageOf, type ReportBlock, type ReportDocument, type TextRun } from "./document";

/** Markdown-significant characters become literal text. */
function plain(text: string): string {
  return text.replace(/([\\|*_`#<>[\]])/g, "\\$1");
}

/** The text as literal Markdown, with its bold runs between the bold marks; the plain text when it has no runs. */
function rich(text: string, runs?: TextRun[]): string {
  if (!runs) return plain(text);
  return runs.map((run) => (run.bold ? `**${plain(run.text)}**` : plain(run.text))).join("");
}

/** A table cell: one line, or the table breaks. */
function cell(text: string): string {
  return plain(text.replace(/\s*\n\s*/g, " "));
}

function table(columns: string[], rows: string[][], caption?: string): string {
  const head = `| ${columns.map(cell).join(" | ")} |\n| ${columns.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.map(cell).join(" | ")} |`).join("\n");
  return `${caption ? `**${plain(caption)}**\n\n` : ""}${head}\n${body}`;
}

function block(t: Catalogue, b: ReportBlock): string {
  const own = t.report.renderers;
  switch (b.kind) {
    case "paragraph":
      return rich(b.text, b.runs);
    case "bullets":
      return b.items.map((item, i) => `- ${rich(item, b.itemRuns?.[i])}`).join("\n");
    case "note":
      return `*${plain(b.text)}*`;
    case "keyValues":
      // a document stored before its tables of settings named their columns takes its language's
      return table(b.columns ?? [own.setting, own.value], b.items.map(([key, value]) => [key, value]));
    case "table":
      return table(b.columns, b.rows, b.caption);
    case "figure":
      return `*${plain(own.figure(b.caption))}*`;
    case "diagram":
      return `*${plain(own.diagram(b.caption))}*`;
  }
}

export function renderMarkdown(doc: ReportDocument): string {
  const t = catalogueFor(languageOf(doc));
  const sections = doc.sections.map((section) => `## ${plain(section.heading)}\n\n${section.blocks.map((b) => block(t, b)).join("\n\n")}`).join("\n\n");
  return `# ${plain(doc.title)}\n\n*${plain(doc.subtitle)}*\n\n${sections}\n`;
}
