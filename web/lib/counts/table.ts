/**
 * Counts from a file or a picture (the owner, 2026-12-14): a table of reported cases or deaths over time, read into the text of
 * a message so the person can check it before sending. A file (CSV, tab-separated or plain text) is read in the browser by the
 * code here; a picture is transcribed by the model (lib/counts/readImage.ts) and comes back as the same table. Nothing is
 * interpreted: every column of numbers is written out as it stands, and the assistant settles with the person which column is
 * the cases, the period and the rest (lib/chat/prompt.ts, the calibration rules).
 */

export type Column = { name: string; values: string[] };
/** values[i] of every column is row i; a cell is "" when the table had none. */
export type Table = { columns: Column[]; rows: number };

/** The most counts a fit takes (lib/sim/params.ts CALIBRATION_POINTS; a test holds the two together). */
export const MAX_ROWS = 400;
export const MAX_COLUMNS = 12;
/** The longest a file's text may be: far more than 400 rows of a dozen columns. */
export const MAX_TABLE_CHARS = 200_000;
const MAX_CELL_CHARS = 40;
const MAX_NAME_CHARS = 60;

const MISSING = new Set(["", "na", "n/a", "nan", "null", "none", "-", "--", ".", "?"]);

/** A cell as a plain number ("1,234" and "1 234" are 1234; "12,5" is 12.5), or null when it is not one. */
export function numberOf(cell: string): string | null {
  const text = cell.trim();
  if (/^[+-]?\d+(\.\d+)?$/.test(text)) return text.replace(/^\+/, "");
  if (/^[+-]?\d{1,3}([,  ]\d{3})+(\.\d+)?$/.test(text)) return text.replace(/[,  +]/g, "");
  if (/^[+-]?\d+,\d+$/.test(text)) return text.replace(",", ".").replace(/^\+/, "");
  return null;
}

const isMissing = (cell: string): boolean => MISSING.has(cell.trim().toLowerCase());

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

/** Tab, semicolon or comma when every line has one; otherwise the cells are separated by spaces. */
function delimiterOf(lines: string[]): string | null {
  const sample = lines.slice(0, 25);
  for (const delimiter of ["\t", ";", ","]) {
    if (sample.every((line) => splitLine(line, delimiter).length > 1)) return delimiter;
  }
  return null;
}

/** Control characters out, runs of spaces to one, and no longer than the limit. */
function clean(text: string, limit: number): string {
  const plain = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return plain.length > limit ? `${plain.slice(0, limit - 1)}…` : plain;
}

/**
 * A table from text: comma-, semicolon- or tab-separated, or columns separated by spaces. The first line is a header when none
 * of its cells is a number. Null when there is nothing to read or the text is too long or too wide to be a table of counts.
 */
export function parseTable(raw: string): Table | null {
  if (raw.length > MAX_TABLE_CHARS) return null;
  const lines = raw.replace(/^﻿/, "").split(/\r\n|\r|\n/).map((line) => line.trimEnd()).filter((line) => line.trim() !== "");
  if (lines.length === 0) return null;
  const delimiter = delimiterOf(lines);
  const grid = lines.map((line) => (delimiter ? splitLine(line, delimiter) : line.trim().split(/\s+/)));
  const width = Math.max(...grid.map((row) => row.length));
  if (width > MAX_COLUMNS) return null;
  const header = grid.length > 1 && grid[0].some((cell) => cell !== "") && grid[0].every((cell) => numberOf(cell) === null);
  const body = header ? grid.slice(1) : grid;
  const columns: Column[] = Array.from({ length: width }, (_, c) => ({
    name: (header && clean(grid[0][c] ?? "", MAX_NAME_CHARS)) || `column ${c + 1}`,
    values: body.map((row) => clean(row[c] ?? "", MAX_CELL_CHARS)),
  }));
  return { columns, rows: body.length };
}

/** A column of counts: at least one number, and nothing else but empty cells. */
export function isNumeric(column: Column): boolean {
  return column.values.some((v) => numberOf(v) !== null) && column.values.every((v) => isMissing(v) || numberOf(v) !== null);
}

export type CountsBlock = { ok: true; text: string; rows: number } | { ok: false; message: string };

/** Where the table came from: a file read in the browser, or a picture the model transcribed. */
export type CountsSource = "file" | "picture";

/**
 * The table as the lines added to a message: every column of numbers in full, every other column (dates, weeks, a place) by
 * its first and last value. An empty cell among the numbers is written "?", never as 0: the assistant asks.
 */
export function countsBlock(table: Table, from: { name: string; source: CountsSource }): CountsBlock {
  const name = clean(from.name, 80).replace(/"/g, "'") || (from.source === "file" ? "file" : "picture");
  const numeric = table.columns.filter(isNumeric);
  if (numeric.length === 0) return { ok: false, message: `No column of numbers was found in ${name}.` };
  if (table.rows > MAX_ROWS) {
    return { ok: false, message: `${name} has ${table.rows} rows. A fit takes at most ${MAX_ROWS} counts: shorten the table, or add the days up into weeks, and attach it again.` };
  }
  let gaps = false;
  const lines = table.columns.map((column) => {
    if (numeric.includes(column)) {
      const values = column.values.map((v) => numberOf(v) ?? "?");
      gaps ||= values.includes("?");
      return `${column.name}: ${values.join(", ")}`;
    }
    const filled = column.values.filter((v) => v !== "");
    if (filled.length === 0) return null;
    const [first, last] = [filled[0], filled[filled.length - 1]];
    return `${column.name}: ${first === last ? first : `${first} to ${last}`}`;
  }).filter((line): line is string => line !== null);
  const rows = `${table.rows} ${table.rows === 1 ? "row" : "rows"}`;
  const head = from.source === "file" ? `Counts from the file "${name}" (${rows}):` : `Counts read from the picture "${name}" (${rows}):`;
  return { ok: true, text: [head, ...lines, ...(gaps ? ['("?" is an empty cell.)'] : [])].join("\n"), rows: table.rows };
}

/** The message box with the counts added under what is typed, or why they do not fit. */
export function withCounts(typed: string, block: string, maxChars: number): { ok: true; text: string } | { ok: false; message: string } {
  const text = typed.trim() === "" ? block : `${typed.trimEnd()}\n\n${block}`;
  if (text.length > maxChars) {
    return { ok: false, message: `These counts make the message ${text.length} characters long, and a message holds ${maxChars}. Shorten the table or what is typed, and attach it again.` };
  }
  return { ok: true, text };
}
