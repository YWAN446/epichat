import { catalogueFor } from "./catalogue";
import { EXAMPLES } from "./examples";
import type { Locale } from "./locales";

export type ReviewRow = { key: string; english: string; text: string };

const MARKED = /\d+/;

/** Every text of a language beside its English: one row per text, one per example for a text that takes values. */
export function reviewRows(locale: Locale): ReviewRow[] {
  const walk = (own: object, english: object, examples: object | undefined, path: string): ReviewRow[] =>
    Object.entries(english).flatMap(([name, value]): ReviewRow[] => {
      const key = `${path}${name}`;
      const mine = (own as Record<string, unknown>)[name];
      const shown = (examples as Record<string, unknown> | undefined)?.[name];
      if (typeof value === "string") return [{ key, english: value, text: String(mine) }];
      if (typeof value === "function") {
        if (!Array.isArray(shown) || shown.length === 0) throw new Error(`No examples for ${key}`);
        return shown.map((args: unknown[], index) => ({
          key: `${key}#${index + 1}`,
          english: (value as (...a: unknown[]) => string)(...args),
          text: (mine as (...a: unknown[]) => string)(...args),
        }));
      }
      return walk(mine as object, value as object, shown as object | undefined, `${key}.`);
    });
  const rows = walk(catalogueFor(locale), catalogueFor("en"), EXAMPLES, "");
  for (const row of rows) if (MARKED.test(row.text) || MARKED.test(row.english)) throw new Error(`A mark is left in ${row.key}`);
  return rows;
}
