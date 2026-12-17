/**
 * Counts from a file or a picture (the owner, 2026-12-14): a table of reported cases or deaths over time, read into the text of
 * a message so the person can check it before sending. A file (CSV, tab-separated or plain text) is read in the browser by the
 * code here; a picture is transcribed by the model (lib/counts/readImage.ts) and comes back as the same table. Nothing is
 * interpreted: every column of numbers is written out as it stands, and the assistant settles with the person which column is
 * the cases, the period and the rest (lib/chat/prompt.ts, the calibration rules).
 *
 * The rule of the parser (review, 2026-12-14): a number must never move to another column or another row without anyone
 * noticing. So a table whose rows do not line up is refused, with the row named, and nothing is guessed.
 *
 * Why a table is refused is said in the page's language (tableProblem, countsProblem: the catalogue's chat.attach), and so are
 * the lines added to a message (countsBlock: suggestions.counts), which the assistant is told in each language. The table itself
 * has no language: it is read on the server too (a picture's), so a column without a name is named only in the lines.
 */
import type { Catalogue } from "@/lib/i18n/catalogue/en";

/** name is "" for a column the table gives none (countsBlock names it by its place). */
export type Column = { name: string; values: string[] };
/**
 * values[i] of every column is row i; a cell is "" when the table had none. decimalComma: the table was separated by semicolons,
 * tabs or spaces, so a comma inside a number can be a decimal comma ("12,5"); in a comma-separated table it never is.
 */
export type Table = { columns: Column[]; rows: number; decimalComma: boolean };

/** The most counts a fit takes (lib/sim/params.ts CALIBRATION_POINTS; a test holds the two together). */
export const MAX_ROWS = 400;
export const MAX_COLUMNS = 12;
/** The longest a file's text may be: far more than 400 rows of a dozen columns. */
export const MAX_TABLE_CHARS = 200_000;
const MAX_CELL_CHARS = 40;
const MAX_NAME_CHARS = 60;
/** What a picture may put into a message beside numbers: shorter names and labels than a person's own file. */
const PICTURE_NAME_CHARS = 30;
const PICTURE_LABEL_CHARS = 24;
const PICTURE_ODD_CHARS = 12;

const MISSING = new Set(["", "na", "n/a", "nan", "null", "none", "-", "--", ".", "?"]);
const isMissing = (cell: string): boolean => MISSING.has(cell.trim().toLowerCase());

const PLAIN = /^[+-]?\d+(\.\d+)?$/;
/** 1,234 or 12 345: groups of three after a first group that does not start with 0. */
const GROUPED = /^[+-]?[1-9]\d{0,2}([,  ]\d{3})+(\.\d+)?$/;
const DECIMAL_COMMA = /^[+-]?\d+,\d+$/;

/** A cell as a plain number ("1,234" and "1 234" are 1234), or null when it is not one. A decimal comma is a column's matter: numbersOf. */
export function numberOf(cell: string): string | null {
  const text = cell.trim();
  if (PLAIN.test(text)) return text.replace(/^\+/, "");
  if (GROUPED.test(text)) return text.replace(/[,  +]/g, "");
  return null;
}

/**
 * A column's cells as numbers, null where a cell is not one. A comma is read one way for the whole column: as a decimal comma
 * when the table allows it and some cell can be nothing else ("12,5", "0,125"), otherwise as a thousands separator.
 */
export function numbersOf(values: string[], decimalComma: boolean): (string | null)[] {
  const decimal = decimalComma && values.some((v) => DECIMAL_COMMA.test(v.trim()) && !GROUPED.test(v.trim()));
  return values.map((v) => {
    const text = v.trim();
    if (decimal && text.includes(",")) return DECIMAL_COMMA.test(text) ? text.replace(",", ".").replace(/^\+/, "") : null;
    return numberOf(text);
  });
}

/** One line into its cells; a quoted cell may hold the delimiter, and "" inside quotes is a quote. */
function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") quoted = true;
    else if (ch === delimiter) {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

/** The separator most of the lines have: tab, semicolon or comma, in that order when they tie; null when the cells are separated by spaces. */
function delimiterOf(lines: string[]): string | null {
  const filled = lines.filter((line) => line.trim() !== "");
  let best: { delimiter: string; count: number } | null = null;
  for (const delimiter of ["\t", ";", ","]) {
    const count = filled.filter((line) => splitLine(line, delimiter).length > 1).length;
    if (count * 2 > filled.length && (best === null || count > best.count)) best = { delimiter, count };
  }
  return best?.delimiter ?? null;
}

/** Control characters out, runs of spaces to one, and no longer than the limit. */
function clean(text: string, limit: number): string {
  const plain = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return plain.length > limit ? `${plain.slice(0, limit - 1)}…` : plain;
}

export type ParsedTable = { ok: true; table: Table } | { ok: false; reason: "empty" | "too_long" | "too_wide" } | { ok: false; reason: "ragged"; line: number };

/**
 * A table from text: comma-, semicolon- or tab-separated, or columns separated by spaces. The first line is a header when it
 * names a column of numbers (a word above numbers). A line with more cells than the others is refused, and so is any uneven
 * line of a table separated by spaces, where a missing cell cannot be told from a shift.
 */
export function readTable(raw: string): ParsedTable {
  if (raw.length > MAX_TABLE_CHARS) return { ok: false, reason: "too_long" };
  // spaces at a line's end mean nothing, but a tab there is an empty last cell
  const all = raw.replace(/^﻿/, "").split(/\r\n|\r|\n/).map((line) => line.replace(/[  ]+$/, ""));
  const first = all.findIndex((line) => line.trim() !== "");
  if (first === -1) return { ok: false, reason: "empty" };
  const last = all.findLastIndex((line) => line.trim() !== "");
  const delimiter = delimiterOf(all);
  // Between the first and the last line, an empty line of a one-column list is a row without a count; elsewhere it is spacing.
  const numbered = all.map((text, index) => ({ text, line: index + 1 })).slice(first, last + 1);
  const single = delimiter === null && numbered.every(({ text }) => text.trim() === "" || text.trim().split(/\s+/).length === 1);
  const lines = single ? numbered : numbered.filter(({ text }) => text.trim() !== "");
  const grid = lines.map(({ text }) => (delimiter ? splitLine(text, delimiter) : text.trim() === "" ? [""] : text.trim().split(/\s+/)));

  // the width most rows have; a wider row holds a cell that belongs to no column
  const widths = new Map<number, number>();
  for (const row of grid) widths.set(row.length, (widths.get(row.length) ?? 0) + 1);
  const width = [...widths.entries()].sort((a, b) => b[1] - a[1] || Number(b[0] === grid[0].length) - Number(a[0] === grid[0].length) || a[0] - b[0])[0][0];
  if (width > MAX_COLUMNS) return { ok: false, reason: "too_wide" };
  const uneven = grid.findIndex((row) => (delimiter ? row.length > width : row.length !== width));
  if (uneven !== -1) return { ok: false, reason: "ragged", line: lines[uneven].line };

  const cell = (row: string[], c: number) => row[c] ?? "";
  // A header names a column of counts: its first cell is a word (with a letter, so "<5" is a count and not a name), and most
  // of the filled cells under it are numbers.
  const header = grid.length > 1 && Array.from({ length: width }, (_, c) => c).some((c) => {
    const top = cell(grid[0], c);
    const rest = grid.slice(1).map((row) => cell(row, c)).filter((v) => !isMissing(v));
    const counted = rest.filter((v) => numberOf(v) !== null || DECIMAL_COMMA.test(v)).length;
    return /\p{L}/u.test(top) && !isMissing(top) && numberOf(top) === null && counted > 0 && counted * 5 >= rest.length * 3;
  });
  const body = header ? grid.slice(1) : grid;
  const columns: Column[] = Array.from({ length: width }, (_, c) => ({
    name: (header && clean(cell(grid[0], c), MAX_NAME_CHARS)) || "",
    values: body.map((row) => clean(cell(row, c), MAX_CELL_CHARS)),
  }));
  return { ok: true, table: { columns, rows: body.length, decimalComma: delimiter !== "," } };
}

/** The table, or null when the text is not one (readTable says why). */
export function parseTable(raw: string): Table | null {
  const parsed = readTable(raw);
  return parsed.ok ? parsed.table : null;
}

/** Why a file gave no table, for the person. */
export function tableProblem(t: Catalogue, parsed: Exclude<ParsedTable, { ok: true }>, name: string): string {
  if (parsed.reason === "ragged") return t.chat.attach.raggedLine(parsed.line, name);
  if (parsed.reason === "too_wide") return t.chat.attach.tooManyColumns(name, MAX_COLUMNS);
  if (parsed.reason === "too_long") return t.chat.attach.tooLargeForTable(name, MAX_ROWS);
  return t.chat.attach.notATable(name);
}

type Kind = "numbers" | "mostly" | "labels";

/** A column of counts (every filled cell a number), one that is mostly counts (a few cells such as "<5"), or labels. */
function kindOf(numbers: (string | null)[], values: string[]): Kind {
  const filled = values.map((v, i) => ({ v, n: numbers[i] })).filter(({ v }) => !isMissing(v));
  const counted = filled.filter(({ n }) => n !== null).length;
  if (counted > 0 && counted === filled.length) return "numbers";
  return counted >= 2 && counted * 5 >= filled.length * 3 ? "mostly" : "labels";
}

/** A column of counts: at least one number, and nothing else but empty cells. */
export function isNumeric(column: Column, decimalComma = false): boolean {
  return kindOf(numbersOf(column.values, decimalComma), column.values) === "numbers";
}

/** Whether the table has a column that is counts, or mostly counts. */
export function hasCounts(table: Table): boolean {
  return table.columns.some((column) => kindOf(numbersOf(column.values, table.decimalComma), column.values) !== "labels");
}

/** Why a table gives no lines to add: no column of numbers, or more rows than a fit takes. */
export type CountsRefusal = { ok: false; reason: "no_numbers" } | { ok: false; reason: "too_many_rows"; rows: number };
export type CountsBlock = { ok: true; text: string; rows: number } | CountsRefusal;

/** Where the table came from: a file read in the browser, or a picture the model transcribed. */
export type CountsSource = "file" | "picture";

/** A file's or a picture's name as the lines and the refusals write it; empty when it has none. */
const nameOf = (name: string) => clean(name, 80).replace(/"/g, "'");

/**
 * The name a column had when it had none, as readTable wrote it before the page wrote it in its language (multi-language stage
 * 3): a picture's table is read on the server, so during a deploy a server of the version before can still send it.
 */
const namelessBefore = (name: string, place: number) => name === `column ${place + 1}`;

/** Why countsBlock added nothing, for the person. A picture without a name (some pasted ones) has sentences of its own. */
export function countsProblem(t: Catalogue, refused: CountsRefusal, from: { name: string; source: CountsSource }): string {
  const a = t.chat.attach;
  const name = nameOf(from.name);
  if (!name && from.source === "picture") return refused.reason === "no_numbers" ? a.unnamedPictureNoNumbers : a.unnamedPictureTooManyRows(refused.rows, MAX_ROWS);
  // a file always has a name: from the picker, or from what was copied. (suggestions.counts.unnamedFile is no fallback here: it
  // is written to stand in the heading's quotes after the word for a file, "del archivo «sin nombre»", not alone in a sentence.)
  const named = name || "file";
  return refused.reason === "no_numbers" ? a.noNumbers(named) : a.tooManyRows(named, refused.rows, MAX_ROWS);
}

/**
 * The table as the lines added to a message, in the page's language: every column of numbers in full, every other column
 * (dates, weeks, a place) by its first and last value; a column without a name by its place. An empty cell among the numbers
 * is written "?", never as 0, and a cell that is not a plain number ("<5") as it stands: the assistant asks. A picture's names
 * and labels are cut shorter than a file's: they are the one place where words from a picture reach a message.
 */
export function countsBlock(t: Catalogue, table: Table, from: { name: string; source: CountsSource }): CountsBlock {
  const c = t.suggestions.counts;
  const picture = from.source === "picture";
  const name = nameOf(from.name) || (picture ? c.unnamedPicture : c.unnamedFile);
  const short = (text: string, limit: number) => (picture ? clean(text, limit) : text);
  const read = table.columns.map((column) => {
    const numbers = numbersOf(column.values, table.decimalComma);
    return { column, numbers, kind: kindOf(numbers, column.values) };
  });
  if (!read.some(({ kind }) => kind !== "labels")) return { ok: false, reason: "no_numbers" };
  if (table.rows > MAX_ROWS) return { ok: false, reason: "too_many_rows", rows: table.rows };
  let gaps = false;
  let odd = false;
  const lines = read.map(({ column, numbers, kind }, place) => {
    const nameless = column.name === "" || (picture && namelessBefore(column.name, place));
    const title = short(nameless ? c.column(place + 1) : column.name, PICTURE_NAME_CHARS);
    if (kind !== "labels") {
      const values = column.values.map((v, i) => {
        if (numbers[i] !== null) return numbers[i];
        if (isMissing(v)) {
          gaps = true;
          return "?";
        }
        odd = true;
        return short(v, PICTURE_ODD_CHARS);
      });
      return `${title}: ${values.join(", ")}`;
    }
    const filled = column.values.filter((v) => v !== "");
    if (filled.length === 0) return null;
    const [first, last] = [short(filled[0], PICTURE_LABEL_CHARS), short(filled[filled.length - 1], PICTURE_LABEL_CHARS)];
    return `${title}: ${first === last ? first : c.span(first, last)}`;
  }).filter((line): line is string => line !== null);
  const head = picture ? c.fromPicture(name, table.rows) : c.fromFile(name, table.rows);
  const notes = [...(gaps ? [c.gaps] : []), ...(odd ? [c.odd] : [])];
  return { ok: true, text: [head, ...lines, ...notes].join("\n"), rows: table.rows };
}

/** The message box with the counts added under what is typed, or why they do not fit. */
export function withCounts(t: Catalogue, typed: string, block: string, maxChars: number): { ok: true; text: string } | { ok: false; message: string } {
  const text = typed.trim() === "" ? block : `${typed.trimEnd()}\n\n${block}`;
  if (text.length > maxChars) return { ok: false, message: t.chat.attach.countsTooLong(text.length, maxChars) };
  return { ok: true, text };
}
