import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { MARK_OPEN } from "@/lib/i18n/marks";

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
/** The entry at a dotted key. */
type EntryAt<T, K extends string> = K extends `${infer Head}.${infer Rest}` ? (Head extends keyof T ? EntryAt<T[Head], Rest> : never) : K extends keyof T ? T[K] : never;
/** The places of an entry's arguments that are numbers, from 0. */
type NumberPlace<F> = F extends (...args: infer A) => string ? { [I in keyof A]: number extends A[I] ? I : never }[number] : never;
/** By entry and by the place of a number among its arguments; a key or a place that is no number does not compile. */
type ByPlace<V> = { [K in CountEntry]?: { [I in NumberPlace<EntryAt<Catalogue, K>>]?: V } };

/**
 * Numbers an entry writes bare, as English does today: a run, a day, a version, a year. Every other number is written
 * with commaInt or fmtValue (12,345). Each with its reason; a number here that is written 12,345 fails the catalogue test.
 */
export const BARE_NUMBERS: ByPlace<string> = {
  "common.run": { 0: "a run is named by its number: Run 12345, as the Runs section and the report write it" },
};

/**
 * Counts that a language, for some value, writes as a word ("one run") or leaves out: by language, each with its reason.
 * One that the language writes for every value it is given fails the catalogue test.
 */
export const SPELLED_OUT: ByPlace<Partial<Record<Locale, string>>> = {};

/**
 * Numbers that cannot take a value of every plural class (0, 1, 2 and 1,000,000 reach them all), each with its reason:
 * their examples need not reach every class. One whose examples reach every class fails the catalogue test.
 */
export const NARROW_COUNTS: ByPlace<string> = {};

/** Every entry of a catalogue or of some of its areas, by its dotted key. A catalogue's `locale` is not an entry. */
export const leaves = (o: object, path = ""): [string, unknown][] =>
  Object.entries(o).flatMap(([k, v]) => (path === "" && k === "locale" ? [] : v && typeof v === "object" ? leaves(v, `${path}${k}.`) : [[`${path}${k}`, v]]));

/**
 * The words of an entry as a reader sees them: a text whole, a function's fixed parts around its values. A count goes
 * through commaInt, which writes the mark as NaN, so NaN is a value's place too.
 */
export function fixedParts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "function") return [];
  const text = (value as (...args: string[]) => string)(...Array.from({ length: value.length }, () => MARK_OPEN));
  return text.split(new RegExp(`${MARK_OPEN}|NaN`)).map((part) => part.trim());
}

/** Whether the page's text shows `words` as words: not inside a longer word ("Chat" in "EpiChat"), entities read. */
export function showsText(html: string, words: string): boolean {
  const text = html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}
