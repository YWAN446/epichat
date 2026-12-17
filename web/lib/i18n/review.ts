import { catalogueFor } from "./catalogue";
import { examplesFor } from "./examples";
import type { Locale } from "./locales";
import { MARK_CLOSE, MARK_OPEN } from "./marks";
import { NOTES } from "./notes";

export type ReviewRow = { key: string; english: string; text: string; note: string | null };

const MARKED = new RegExp(`${MARK_OPEN}[0-9]+${MARK_CLOSE}`);

/** Where the text at a dotted key appears: its entry's note, else its nearest group's, else its area's. */
function noteOf(key: string): string | null {
  const parts = key.split(".");
  for (let length = parts.length; length > 0; length--) {
    const path = parts.slice(0, length).join(".");
    if (Object.hasOwn(NOTES, path)) return NOTES[path];
  }
  return null;
}

/** Every text of a language beside its English and where it appears: one row per text, one per example for a text that takes values. The catalogue's `locale` is no text. */
export function reviewRows(locale: Locale): ReviewRow[] {
  const walk = (own: object, english: object, examples: object | undefined, englishExamples: object | undefined, path: string): ReviewRow[] =>
    Object.entries(english).flatMap(([name, value]): ReviewRow[] => {
      const key = `${path}${name}`;
      if (key === "locale") return [];
      const mine = (own as Record<string, unknown>)[name];
      const shown = (examples as Record<string, unknown> | undefined)?.[name];
      const shownEnglish = (englishExamples as Record<string, unknown> | undefined)?.[name];
      if (typeof value === "string") return [{ key, english: value, text: String(mine), note: noteOf(key) }];
      if (typeof value === "function") {
        if (!Array.isArray(shown) || shown.length === 0) throw new Error(`No examples for ${key}`);
        return shown.map((args: unknown[], index) => ({
          key: `${key}#${index + 1}`,
          english: (value as (...a: unknown[]) => string)(...((shownEnglish as unknown[][])[index] ?? args)),
          text: (mine as (...a: unknown[]) => string)(...args),
          note: noteOf(key),
        }));
      }
      return walk(mine as object, value as object, shown as object | undefined, shownEnglish as object | undefined, `${key}.`);
    });
  const rows = walk(catalogueFor(locale), catalogueFor("en"), examplesFor(catalogueFor(locale)), examplesFor(catalogueFor("en")), "");
  for (const row of rows) if (MARKED.test(row.text) || MARKED.test(row.english)) throw new Error(`A mark is left in ${row.key}`);
  return rows;
}
