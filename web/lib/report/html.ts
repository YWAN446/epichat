/** The report as one self-contained HTML page: no script, no external resource, prints cleanly (report spec, section 11). */
import { HTML_LANG, type Locale } from "@/lib/i18n/locales";
import { languageOf, type ReportBlock, type ReportDocument, type TextRun } from "./document";
import { escapeHtml } from "./escape";
import { diagramSvg, figureSvg } from "./svg";

export { escapeHtml };

const LATIN = 'Georgia, "Source Serif Pro", serif';
/** The page's fonts: Georgia, and for Chinese the pages' Chinese serif fonts after it (app/globals.css, :lang(zh-Hans)), from the reader's own system. */
const FONTS: Record<Locale, string> = {
  en: LATIN,
  es: LATIN,
  fr: LATIN,
  zh: 'Georgia, "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", SimSun, "Source Serif Pro", serif',
};

/**
 * On a narrow screen a table wider than the page scrolls in its own box (Task 8: at 360 px a Spanish or French table of
 * results is wider than the page, the appendix's more so). English's page stays as recorded: the same rule there is the
 * owner's to choose, since its tables of data sources and appendix run past a phone's page too.
 */
const NARROW_TABLES = "@media screen and (max-width: 40rem) { table { display: block; overflow-x: auto; } }\n";

const style = (locale: Locale) => `
:root { --paper: #faf7f2; --ink: #2d2622; --soft: #5a504a; --faint: #8a8078; --line: #ddd6cc; --accent: #8c3b2a; }
html { background: var(--paper); color: var(--ink); font: 16px/1.5 ${FONTS[locale]}; }
body { max-width: 46rem; margin: 0 auto; padding: 2rem 1rem; }
h1 { font-size: 1.9rem; line-height: 1.2; margin: 0 0 .25rem; }
.subtitle { color: var(--faint); margin: 0 0 2rem; font-style: italic; }
h2 { font-size: 1.25rem; margin: 2rem 0 .75rem; border-bottom: 1px solid var(--line); padding-bottom: .25rem; }
table { width: 100%; border-collapse: collapse; margin: .75rem 0; font-size: .9rem; }
th, td { text-align: left; padding: .35rem .5rem; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--soft); font-weight: 600; }
caption { text-align: left; color: var(--faint); font-size: .85rem; padding: .25rem 0; caption-side: top; }
figure { margin: 1rem 0; }
figure svg { width: 100%; height: auto; }
figure.diagram svg { width: auto; max-width: 100%; }
figcaption { color: var(--faint); font-size: .85rem; }
.note { color: var(--faint); font-style: italic; }
.kv { display: grid; grid-template-columns: max-content 1fr; gap: .25rem 1rem; }
.kv dt { color: var(--soft); }
.kv dd { margin: 0; font-weight: 600; }
@media print {
  @page { margin: 18mm; }
  body { padding: 0; max-width: none; }
  h2 { break-after: avoid; }
  tr, figure { break-inside: avoid; }
  thead { display: table-header-group; }
}
${locale === "en" ? "" : NARROW_TABLES}`;

/** The text, escaped, with its bold runs in strong; the plain text when it has no runs. */
function rich(text: string, runs?: TextRun[]): string {
  if (!runs) return escapeHtml(text);
  return runs.map((run) => (run.bold ? `<strong>${escapeHtml(run.text)}</strong>` : escapeHtml(run.text))).join("");
}

function block(b: ReportBlock): string {
  switch (b.kind) {
    case "paragraph":
      return `<p>${rich(b.text, b.runs)}</p>`;
    case "bullets":
      return `<ul>${b.items.map((item, i) => `<li>${rich(item, b.itemRuns?.[i])}</li>`).join("")}</ul>`;
    case "note":
      return `<p class="note">${escapeHtml(b.text)}</p>`;
    case "keyValues":
      return `<dl class="kv">${b.items.map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>`;
    case "table": {
      const caption = b.caption ? `<caption>${escapeHtml(b.caption)}</caption>` : "";
      const head = `<thead><tr>${b.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead>`;
      const body = `<tbody>${b.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody>`;
      return `<table>${caption}${head}${body}</table>`;
    }
    case "figure":
      return `<figure id="${escapeHtml(b.id)}">${figureSvg(b)}<figcaption>${escapeHtml(b.caption)}</figcaption></figure>`;
    case "diagram":
      return `<figure id="${escapeHtml(b.id)}" class="diagram">${diagramSvg(b)}<figcaption>${escapeHtml(b.caption)}</figcaption></figure>`;
  }
}

/** In the document's language: the tag the pages use (HTML_LANG) and, for Chinese, its fonts. */
export function renderHtml(doc: ReportDocument): string {
  const locale = languageOf(doc);
  const sections = doc.sections.map((section) => `<section id="${escapeHtml(section.id)}"><h2>${escapeHtml(section.heading)}</h2>${section.blocks.map(block).join("")}</section>`).join("");
  return (
    `<!doctype html><html lang="${HTML_LANG[locale]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(doc.title)}</title><style>${style(locale)}</style></head>` +
    `<body><h1>${escapeHtml(doc.title)}</h1><p class="subtitle">${escapeHtml(doc.subtitle)}</p>${sections}</body></html>`
  );
}
