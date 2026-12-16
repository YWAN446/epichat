import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { SAME_AS_ENGLISH, leaves } from "../helpers/i18n";

/** Values a function entry is tried with: a word, then counts, so each plural form is reached. */
const EXAMPLES: unknown[][] = [["‹value›"], [0], [1], [2], [5], [21]];
const called = (fn: (...args: never[]) => string, example: unknown[]) => (fn as (...args: unknown[]) => string)(...Array.from({ length: fn.length }, (_, i) => example[i] ?? example[0]));

/** The entries that take a count, read from the catalogue's type. */
type CountEntries<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends (...args: infer A) => string
    ? A[number] extends string
      ? never
      : `${P}${K}`
    : T[K] extends object
      ? CountEntries<T[K], `${P}${K}.`>
      : never;
}[keyof T & string];
const COUNTS = ["signIn.resendCodeIn", "signIn.passwordRules.length"] as const satisfies readonly CountEntries<Catalogue>[];
// tsc refuses this line when an entry that takes a count is missing from COUNTS
const COUNTS_COMPLETE: [Exclude<CountEntries<Catalogue>, (typeof COUNTS)[number]>] extends [never] ? true : never = true;
const times = (text: string, value: string | number) =>
  typeof value === "number" ? (text.match(new RegExp(`(?<!\\d)${value}(?!\\d)`, "g")) ?? []).length : text.split(value).length - 1;

describe.each(LOCALES)("the %s catalogue's sentences with values", (locale) => {
  it("write each value they are given exactly once, so a translation cannot drop or repeat one", () => {
    expect(COUNTS_COMPLETE).toBe(true);
    for (const [key, value] of leaves(catalogueFor(locale))) {
      if (typeof value !== "function") continue;
      const fn = value as (...args: unknown[]) => string;
      // distinct values: words for the others, counts (each plural form) for the entries that take one
      const tries: unknown[][] = (COUNTS as readonly string[]).includes(key)
        ? [1, 2, 5, 21].map((n) => Array.from({ length: fn.length }, (_, i) => n + 1000 * i))
        : [Array.from({ length: fn.length }, (_, i) => `‹value ${i + 1}›`)];
      for (const values of tries) {
        const text = fn(...values);
        for (const one of values as (string | number)[]) expect(times(text, one), `${key}(${values.join(", ")}) writes ${one}`).toBe(1);
      }
    }
  });
});

describe.each(LOCALES.filter((locale) => locale !== "en"))("the %s catalogue", (locale) => {
  const english = new Map(leaves(en));
  it("has every English entry, of the same kind and arity", () => {
    const own = new Map(leaves(catalogueFor(locale)));
    expect([...own.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, value] of english) {
      expect(typeof own.get(key)).toBe(typeof value);
      if (typeof value === "function") expect((own.get(key) as (...args: never[]) => string).length).toBe(value.length);
    }
  });
  it("repeats no English sentence outside the shared names and the entries this language may keep", () => {
    const kept = SAME_AS_ENGLISH[locale] ?? [];
    const own = new Map(leaves(catalogueFor(locale)));
    for (const key of kept) expect(own.get(key), `${key} is kept as in English`).toBe(english.get(key));
    for (const [key, value] of own) {
      if (kept.includes(key)) continue;
      if (typeof value === "string" && value === english.get(key)) expect(SHARED, key).toContain(value);
      if (typeof value !== "function") continue;
      // A function entry is compared on what it writes: the same values in, a different sentence out.
      const theirs = english.get(key) as (...args: never[]) => string;
      for (const example of EXAMPLES) {
        const written = called(value as (...args: never[]) => string, example);
        expect(typeof written, key).toBe("string");
        if (written === called(theirs, example)) expect(SHARED, `${key}(${example})`).toContain(written);
      }
    }
  });
});

describe("the texts in the browser", () => {
  function Probe() {
    return `${useLocale()}:${useTexts().languageMenu.label}`;
  }
  const inside = (Provider: ComponentType<{ children: ReactNode }>) => renderToStaticMarkup(createElement(Provider, null, createElement(Probe)));

  it.each<[ComponentType<{ children: ReactNode }>, Locale, string]>([
    [EnTexts, "en", "Language"],
    [EsTexts, "es", "Idioma"],
    [FrTexts, "fr", "Langue"],
    [ZhTexts, "zh", "语言"],
  ])("each language's provider gives its own texts (%#)", (Provider, locale, label) => {
    expect(inside(Provider)).toBe(`${locale}:${label}`);
    expect(catalogueFor(locale).languageMenu.label).toBe(label);
  });

  it("are English outside any provider", () => {
    expect(renderToStaticMarkup(createElement(Probe))).toBe("en:Language");
  });
});
