import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { ZhTexts } from "@/components/i18n/ZhTexts";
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

/** Every entry of a catalogue area, by its dotted key. */
export const leaves = (o: object, path = ""): [string, unknown][] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? leaves(v, `${path}${k}.`) : [[`${path}${k}`, v]]));

const MARK = "\uE000";

/** The words of an entry as a reader sees them: a text whole, a function's fixed parts around its values. */
export function fixedParts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "function") return [];
  const text = (value as (...args: string[]) => string)(...Array.from({ length: value.length }, () => MARK));
  return text.split(MARK).map((part) => part.trim());
}

/** Whether the page's text shows `words` as words: not inside a longer word ("Chat" in "EpiChat"), entities read. */
export function showsText(html: string, words: string): boolean {
  const text = html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(text);
}
