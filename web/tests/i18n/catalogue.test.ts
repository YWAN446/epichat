import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { useLocale, useTexts } from "@/components/i18n/TextsContext";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import { en } from "@/lib/i18n/catalogue/en";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { leaves } from "../helpers/i18n";

/** Values a function entry is tried with: a word, then counts, so each plural form is reached. */
const EXAMPLES: unknown[][] = [["‹value›"], [0], [1], [2], [5], [21]];
const called = (fn: (...args: never[]) => string, example: unknown[]) => (fn as (...args: unknown[]) => string)(...Array.from({ length: fn.length }, (_, i) => example[i] ?? example[0]));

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
  it("repeats no English sentence outside the shared names", () => {
    for (const [key, value] of leaves(catalogueFor(locale))) {
      if (typeof value === "string" && value === english.get(key)) expect(SHARED, key).toContain(value);
      if (typeof value !== "function") continue;
      // A function entry is compared on what it writes: the same values in, a different sentence out.
      const theirs = english.get(key) as (...args: never[]) => string;
      for (const example of EXAMPLES) {
        const own = called(value as (...args: never[]) => string, example);
        expect(typeof own, key).toBe("string");
        if (own === called(theirs, example)) expect(SHARED, `${key}(${example})`).toContain(own);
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
