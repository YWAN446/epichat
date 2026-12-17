import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";

// The providers themselves, not Texts: Texts loads the other languages with next/dynamic, which renders only in a stream.
const PROVIDERS: Record<Locale, ComponentType<{ children: ReactNode }>> = { en: EnTexts, es: EsTexts, fr: FrTexts, zh: ZhTexts };

/** Static markup of `node` inside that language's provider, as the layout gives it. */
export function renderIn(locale: Locale, node: ReactNode): string {
  return renderToStaticMarkup(createElement(PROVIDERS[locale], null, node));
}

/**
 * Entries a language may write exactly as in English, besides the shared names (SHARED): by language, by key, each with
 * its reason. A translation that equals its English anywhere else fails the catalogue test.
 */
export const SAME_AS_ENGLISH: Partial<Record<Locale, readonly string[]>> = {
  fr: [
    "header.conversations", // "Conversations" is also the French word, the one fr.ts uses for a person's chats throughout
  ],
};

/** The dotted keys of the entries that take a number, read from the catalogue's type. */
type CountEntry<T = Catalogue, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends (...args: infer A) => string ? (number extends A[number] ? `${P}${K}` : never) : T[K] extends object ? CountEntry<T[K], `${P}${K}.`> : never;
}[keyof T & string];

/**
 * Entries that write a number bare, as English does today: a run, a day, a version, a year. Every other entry writes a
 * number with commaInt or fmtValue (12,345). By key, each with its reason; a key that is no entry with a number does not
 * compile, and an entry here that writes 12,345 fails the catalogue test.
 */
export const BARE_NUMBERS: Partial<Record<CountEntry, string>> = {
  "common.run": "a run is named by its number: Run 12345, as the Runs section and the report write it",
};

/**
 * Entries that, for some value, write the count as a word ("one run") or leave it out, in some language. By key, each
 * with its reason; an entry here that writes every count it is given fails the catalogue test.
 */
export const SPELLED_OUT: Partial<Record<CountEntry, string>> = {};

/** Every entry of a catalogue or of some of its areas, by its dotted key. A catalogue's `locale` is not an entry. */
export const leaves = (o: object, path = ""): [string, unknown][] =>
  Object.entries(o).flatMap(([k, v]) => (path === "" && k === "locale" ? [] : v && typeof v === "object" ? leaves(v, `${path}${k}.`) : [[`${path}${k}`, v]]));

const MARK = "\uE000";

/**
 * The words of an entry as a reader sees them: a text whole, a function's fixed parts around its values. A count goes
 * through commaInt, which writes the mark as NaN, so NaN is a value's place too.
 */
export function fixedParts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "function") return [];
  const text = (value as (...args: string[]) => string)(...Array.from({ length: value.length }, () => MARK));
  return text.split(new RegExp(`${MARK}|NaN`)).map((part) => part.trim());
}

/** Whether the page's text shows `words` as words: not inside a longer word ("Chat" in "EpiChat"), entities read. */
export function showsText(html: string, words: string): boolean {
  const text = html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}
