import { readFileSync, readdirSync, statSync } from "node:fs";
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
import { examplesFor } from "@/lib/i18n/examples";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import { BARE_NUMBERS, NARROW_COUNTS, SAME_AS_ENGLISH, SPELLED_OUT, WRITTEN_TWICE, leaves } from "../helpers/i18n";
import { catalogueFile, computedImports, resolveImport, valueImports } from "../helpers/imports";

type Entry = (...args: unknown[]) => string;
/** A function entry of one language, with the values the readers' page fills it with (lib/i18n/examples.ts). */
type Call = { locale: Locale; key: string; entry: Entry; examples: unknown[][] };
/** The lists of tests/helpers/i18n.ts, read by entry and by the place of a number among its arguments. */
type Places<V> = Partial<Record<string, Partial<Record<number, V>>>>;
type Lists = { bare: Places<string>; spelledOut: Places<Partial<Record<Locale, string>>>; narrow: Places<string>; twice: Places<string> };

function callsOf(locale: Locale, texts: object, examples: object, path = ""): Call[] {
  return Object.entries(texts).flatMap(([name, value]): Call[] => {
    const key = `${path}${name}`;
    const own = (examples as Record<string, unknown>)[name];
    if (typeof value === "function") return [{ locale, key, entry: value as Entry, examples: Array.isArray(own) ? (own as unknown[][]) : [] }];
    return value && typeof value === "object" ? callsOf(locale, value, (own ?? {}) as object, `${key}.`) : [];
  });
}
const callsIn = (locale: Locale) => callsOf(locale, catalogueFor(locale), examplesFor(catalogueFor(locale)));

const LARGE = 12345;
const LISTS: Lists = { bare: BARE_NUMBERS, spelledOut: SPELLED_OUT, narrow: NARROW_COUNTS, twice: WRITTEN_TWICE };
const NONE: Lists = { bare: {}, spelledOut: {}, narrow: {}, twice: {} };
const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** How many times a number is written in this form, not as a piece of a longer number. */
const timesWritten = (text: string, form: string) => (text.match(new RegExp(`(?<!\\d)(?<!\\d[.,])${escaped(form)}(?![.,]?\\d)`, "g")) ?? []).length;
const shown = (key: string, args: unknown[]) => `${key}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`;
const isBare = (lists: Lists, key: string, place: number) => lists.bare[key]?.[place] !== undefined;
/** How many times an entry writes the number at this place: twice where it is listed so, else once. */
const timesWanted = (lists: Lists, key: string, place: number) => (lists.twice[key]?.[place] !== undefined ? 2 : 1);
/** A number as an entry writes it: bare if it is listed so, else commaInt for a whole number and fmtValue for another. */
const formOf = (n: number, bare: boolean) => (bare ? String(n) : Number.isInteger(n) ? commaInt(n) : fmtValue(n));
/** The places of an entry's arguments where its examples give a number. */
const numberPlaces = ({ examples }: Call) => [...new Set(examples.flatMap((args) => args.flatMap((arg, place) => (typeof arg === "number" ? [place] : []))))];
const RULES = LOCALES.map((locale) => ({ locale, rules: new Intl.PluralRules(locale) }));
/** The plural classes of the four languages that none of these values reaches, as "fr many". */
const classesMissed = (values: number[]) =>
  RULES.flatMap(({ locale, rules }) => rules.resolvedOptions().pluralCategories.filter((category) => !values.some((n) => rules.select(n) === category)).map((category) => `${locale} ${category}`)).sort();

/** A text given that is dropped or repeated, a number not written once in its form, a value of another kind. */
function valueProblems(calls: Call[], lists: Lists): string[] {
  return calls.flatMap((call) => {
    const { locale, key, entry, examples } = call;
    if (examples.length === 0) return [`${key} has no examples`];
    return examples.flatMap((args) => {
      const text = entry(...args);
      const once = (words: string) => {
        const times = text.split(words).length - 1;
        return times === 1 ? [] : [`${shown(key, args)} writes "${words}" ${times} times`];
      };
      return args.flatMap((arg, place) => {
        if (typeof arg === "string") return once(arg);
        if (Array.isArray(arg) && arg.every((item) => typeof item === "string")) return arg.flatMap(once);
        if (typeof arg !== "number") return [`${shown(key, args)} takes ${JSON.stringify(arg)}: an entry takes strings, numbers and lists of strings`];
        const form = formOf(arg, isBare(lists, key, place));
        // a number the entry writes in its own words is not the value: the 1 of "1 agent = 1 people" (results.scale)
        const own = timesWritten(entry(...args.map((value, other) => (other === place ? LARGE : value))), form);
        const times = timesWritten(text, form) - own;
        return times === timesWanted(lists, key, place) || (times === 0 && lists.spelledOut[key]?.[place]?.[locale] !== undefined) ? [] : [`${shown(key, args)} writes ${form} ${times} times: "${text}"`];
      });
    });
  });
}

/** Each number of each example, made large in turn: 12,345, or 12345 where it is bare. The first problem of each number. */
function largeProblems(calls: Call[], lists: Lists): string[] {
  const found = new Map<string, string>();
  for (const { key, entry, examples } of calls) {
    for (const args of examples) {
      args.forEach((arg, place) => {
        if (typeof arg !== "number" || found.has(`${key}#${place}`)) return;
        const large = args.map((value, other) => (other === place ? LARGE : value));
        const text = entry(...large);
        const bare = isBare(lists, key, place);
        const [want, not] = bare ? [String(LARGE), commaInt(LARGE)] : [commaInt(LARGE), String(LARGE)];
        if (timesWritten(text, want) === timesWanted(lists, key, place) && timesWritten(text, not) === 0) return;
        found.set(`${key}#${place}`, bare ? `${shown(key, large)} is in BARE_NUMBERS but writes "${text}"` : `${shown(key, large)} writes "${text}", not ${want}`);
      });
    }
  }
  return [...found.values()];
}

/** A count whose examples miss a plural class of one of the four languages, so the readers' page would not show that form. */
function pluralProblems(calls: Call[], lists: Lists): string[] {
  return calls.flatMap((call) =>
    numberPlaces(call).flatMap((place) => {
      if (isBare(lists, call.key, place) || lists.narrow[call.key]?.[place] !== undefined) return [];
      const missed = classesMissed(call.examples.map((args) => args[place]).filter((arg): arg is number => typeof arg === "number"));
      return missed.length === 0 ? [] : [`${call.key}, argument ${place}: no example is ${missed.join(", ")} (0, 1, 2 and 1,000,000 reach every class)`];
    }),
  );
}

/** Items of the lists that no entry needs. */
function unneeded(calls: Call[], lists: Lists): string[] {
  const items = <V>(list: Places<V>) => Object.entries(list).flatMap(([key, places]) => Object.entries(places ?? {}).map(([place, value]) => ({ key, place: Number(place), value: value as V })));
  const callsOfKey = (key: string) => calls.filter((call) => call.key === key);
  const takesNumber = (key: string, place: number) => callsOfKey(key).some((call) => numberPlaces(call).includes(place));
  const leavesOut = (key: string, place: number, locale: string) =>
    callsOfKey(key).some(
      (call) => call.locale === locale && call.examples.some((args) => typeof args[place] === "number" && timesWritten(call.entry(...args), formOf(args[place], isBare(lists, key, place))) === 0),
    );
  return [
    ...items(lists.bare).flatMap(({ key, place }) => (takesNumber(key, place) ? [] : [`${key}, argument ${place}: is in BARE_NUMBERS but is no number`])),
    ...items(lists.spelledOut).flatMap(({ key, place, value }) =>
      Object.keys(value ?? {}).flatMap((locale) => (leavesOut(key, place, locale) ? [] : [`${key}, argument ${place}: is in SPELLED_OUT for ${locale}, which writes it for every value`])),
    ),
    ...items(lists.twice).flatMap(({ key, place }) => {
      if (!takesNumber(key, place)) return [`${key}, argument ${place}: is in WRITTEN_TWICE but is no number`];
      const twice = callsOfKey(key).some((call) => call.examples.some((args) => typeof args[place] === "number" && timesWritten(call.entry(...args), formOf(args[place], isBare(lists, key, place))) === 2));
      return twice ? [] : [`${key}, argument ${place}: is in WRITTEN_TWICE but is written once`];
    }),
    ...items(lists.narrow).flatMap(({ key, place }) => {
      const values = callsOfKey(key).flatMap((call) => call.examples.map((args) => args[place]).filter((arg): arg is number => typeof arg === "number"));
      if (!takesNumber(key, place)) return [`${key}, argument ${place}: is in NARROW_COUNTS but is no number`];
      return classesMissed(values).length === 0 ? [`${key}, argument ${place}: is in NARROW_COUNTS but its examples reach every plural class`] : [];
    }),
  ];
}

describe.each(LOCALES)("the %s catalogue's sentences with values", (locale) => {
  it("write each text they are given once, and each number as commaInt or fmtValue writes it", () => {
    expect(valueProblems(callsIn(locale), LISTS)).toEqual([]);
  });

  it("write a large count as 12,345", () => {
    expect(largeProblems(callsIn(locale), LISTS)).toEqual([]);
  });

  it("are shown with a count of each plural class, for the readers", () => {
    expect(pluralProblems(callsIn(locale), LISTS)).toEqual([]);
  });

  it("belong to a catalogue that names its own language", () => {
    expect(catalogueFor(locale).locale).toBe(locale);
  });

  it("join a list of names and a list of phrases each its own way: Chinese names by 、 and phrases by ，, the others both by a comma", () => {
    const { names, phrases } = catalogueFor(locale).quantities;
    expect([names(["A", "B", "C"]), phrases(["A", "B", "C"])]).toEqual(locale === "zh" ? ["A、B、C", "A，B，C"] : ["A, B, C", "A, B, C"]);
  });
});

describe("the lists of numbers written another way", () => {
  const call = (key: string, entry: Entry, examples: unknown[][], locale: Locale = "en"): Call => ({ locale, key, entry, examples });
  const COUNTS = [[0], [1], [2], [1_000_000]];
  const mixed = call("mixed", (day, count) => `from day ${day} (${commaInt(count as number)} in all)`, [[3, 0], [3, 1], [3, 2], [3, 1_000_000]]);
  const oneRun = call("oneRun", (n) => (n === 1 ? "one run" : `${commaInt(n as number)} runs`), COUNTS);

  it("hold only entries that need them", () => {
    expect(unneeded(LOCALES.flatMap(callsIn), LISTS)).toEqual([]);
  });

  it("are checked: a text dropped or repeated, and a value of another kind, fail", () => {
    const calls = [
      call("dropped", () => "Nobody", [["Ana"]]),
      call("twice", (name) => `${name} and ${name}`, [["Ana"]]),
      call("list", (names) => (names as string[]).slice(1).join(", "), [[["Ana", "Ben"]]]),
      call("object", () => "x", [[{ n: 1 }]]),
    ];
    expect(valueProblems(calls, NONE)).toEqual([
      'dropped("Ana") writes "Ana" 0 times',
      'twice("Ana") writes "Ana" 2 times',
      'list(["Ana","Ben"]) writes "Ana" 0 times',
      'object({"n":1}) takes {"n":1}: an entry takes strings, numbers and lists of strings',
    ]);
  });

  it("are checked: a number written raw, a fraction cut to a whole number, and a count spelled out where the language is not listed, fail", () => {
    const calls = [
      call("grouped", (n) => `${commaInt(n as number)} people`, COUNTS),
      call("raw", (n) => `${n} people`, COUNTS),
      call("cut", (n) => `${commaInt(n as number)} days`, [[1.5]]),
      oneRun,
      call("oneRun", (n) => (n === 1 ? "une simulation" : `${commaInt(n as number)} simulations`), COUNTS, "fr"),
    ];
    const spelledInEnglish: Lists = { ...NONE, spelledOut: { oneRun: { 0: { en: "one run" } } } };
    expect(valueProblems(calls, spelledInEnglish)).toEqual(['raw(1000000) writes 1,000,000 0 times: "1000000 people"', 'cut(1.5) writes 1.5 0 times: "1 days"', 'oneRun(1) writes 1 0 times: "une simulation"']);
    expect(largeProblems(calls, spelledInEnglish)).toEqual(['raw(12345) writes "12345 people", not 12,345']);
  });

  it("are checked by the place of a number: a bare day beside a grouped count", () => {
    expect(valueProblems([mixed], { ...NONE, bare: { mixed: { 0: "a day" } } })).toEqual([]);
    expect(largeProblems([mixed], { ...NONE, bare: { mixed: { 0: "a day" } } })).toEqual([]);
    expect(largeProblems([mixed], NONE)).toEqual(['mixed(12345, 0) writes "from day 12345 (0 in all)", not 12,345']);
    expect(largeProblems([mixed], { ...NONE, bare: { mixed: { 1: "the wrong place" } } })).toEqual([
      'mixed(12345, 0) writes "from day 12345 (0 in all)", not 12,345',
      'mixed(3, 12345) is in BARE_NUMBERS but writes "from day 3 (12,345 in all)"',
    ]);
  });

  it("are checked: a count whose examples miss a plural class fails, unless it is bare or narrow", () => {
    const calls = [mixed, call("counted", (n) => `${commaInt(n as number)} people`, COUNTS), call("r0", (n) => `R₀ ${fmtValue(n)}`, [[1], [2.5]])];
    expect(pluralProblems(calls, NONE)).toEqual([
      "mixed, argument 0: no example is en one, es many, es one, fr many, fr one (0, 1, 2 and 1,000,000 reach every class)",
      "r0, argument 0: no example is es many, fr many (0, 1, 2 and 1,000,000 reach every class)",
    ]);
    expect(pluralProblems(calls, { ...NONE, bare: { mixed: { 0: "a day" } }, narrow: { r0: { 0: "a reproduction number is never a million" } } })).toEqual([]);
  });

  it("are checked: a number written twice fails unless it is listed so, and then once fails", () => {
    const scale = call("scale", (n) => `1 agent = ${commaInt(n as number)} people, in steps of ${commaInt(n as number)}`, [[2], [5900]]);
    const listed: Lists = { ...NONE, twice: { scale: { 0: "the steps are the people" } } };
    expect(valueProblems([scale], NONE)).toEqual(['scale(2) writes 2 2 times: "1 agent = 2 people, in steps of 2"', 'scale(5900) writes 5,900 2 times: "1 agent = 5,900 people, in steps of 5,900"']);
    expect(largeProblems([scale], NONE)).toEqual(['scale(12345) writes "1 agent = 12,345 people, in steps of 12,345", not 12,345']);
    expect(valueProblems([scale], listed)).toEqual([]);
    expect(largeProblems([scale], listed)).toEqual([]);
    expect(unneeded([scale], listed)).toEqual([]);
    const once = call("scale", (n) => `1 agent = ${commaInt(n as number)} people`, [[2], [5900]]);
    expect(valueProblems([once], listed)).toEqual(['scale(2) writes 2 1 times: "1 agent = 2 people"', 'scale(5900) writes 5,900 1 times: "1 agent = 5,900 people"']);
    expect(unneeded([once], { ...listed, twice: { ...listed.twice, gone: { 0: "no entry" } } })).toEqual(["scale, argument 0: is in WRITTEN_TWICE but is written once", "gone, argument 0: is in WRITTEN_TWICE but is no number"]);
  });

  it("are checked: an item no entry needs fails", () => {
    const calls = [mixed, oneRun, call("counted", (n) => `${commaInt(n as number)} people`, COUNTS)];
    const lists: Lists = {
      bare: { mixed: { 0: "a day", 1: "a count" }, gone: { 0: "no entry" } },
      spelledOut: { oneRun: { 0: { en: "one run", fr: "no French entry spells it" } } },
      narrow: { counted: { 0: "reaches every class" } },
      twice: {},
    };
    expect(unneeded(calls, lists)).toEqual([
      "gone, argument 0: is in BARE_NUMBERS but is no number",
      "oneRun, argument 0: is in SPELLED_OUT for fr, which writes it for every value",
      "counted, argument 0: is in NARROW_COUNTS but its examples reach every plural class",
    ]);
    // a listed number that is written grouped fails where it is written
    expect(largeProblems(calls, lists)).toEqual(['mixed(3, 12345) is in BARE_NUMBERS but writes "from day 3 (12,345 in all)"']);
  });
});

describe.each(LOCALES)("the %s catalogue's files", (locale) => {
  const folder = `lib/i18n/catalogue/${locale}`;
  const files = [`${folder}.ts`, ...readdirSync(folder).map((name) => `${folder}/${name}`)];
  const read = (path: string) => (statSync(path, { throwIfNoEntry: false })?.isFile() ? readFileSync(path, "utf8") : undefined);

  it("take the language's areas from its own folder, never the index, and write its plurals in its own language", () => {
    for (const file of files) {
      const source = read(file) ?? "";
      expect(computedImports(source), file).toEqual([]);
      for (const spec of valueImports(source)) {
        const target = resolveImport(file, spec, read);
        expect(target, `${file} imports ${spec}`).not.toBe("missing");
        const part = typeof target === "string" ? catalogueFile(target) : null;
        if (part !== null) expect(part, `${file} imports ${spec}`).toBe(locale);
      }
      for (const [, code] of source.matchAll(/\bplural\(\s*["']([^"']*)["']/g)) expect(code, `${file} writes a plural in ${code}`).toBe(locale);
    }
  });

  it("write numbers only through commaInt and fmtValue", () => {
    for (const file of files) expect(read(file), file).not.toMatch(/\.toLocaleString\(|\.toFixed\(|\.toPrecision\(|Intl\.NumberFormat/);
  });
});

describe.each(LOCALES.filter((locale) => locale !== "en"))("the %s catalogue", (locale) => {
  const english = new Map(leaves(en));
  it("has every English entry, of the same kind and arity", () => {
    const own = new Map(leaves(catalogueFor(locale)));
    expect([...own.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, value] of english) {
      expect(typeof own.get(key)).toBe(typeof value);
      if (typeof value === "function") expect((own.get(key) as Entry).length).toBe(value.length);
    }
  });
  it("repeats no English sentence outside the shared names and the entries this language may keep", () => {
    const kept = SAME_AS_ENGLISH[locale] ?? [];
    const own = new Map(leaves(catalogueFor(locale)));
    const examples = new Map(callsIn("en").map((call) => [call.key, call.examples]));
    for (const key of kept) {
      const value = english.get(key);
      if (typeof value !== "function") expect(own.get(key), `${key} is kept as in English`).toBe(value);
      // a function entry kept is compared on what it writes, the English examples in; one with none to compare on fails
      else {
        expect(examples.get(key)?.length ?? 0, `${key} is kept as in English, but has no examples to compare it on`).toBeGreaterThan(0);
        for (const args of examples.get(key) ?? []) expect((own.get(key) as Entry)(...args), `${shown(key, args)} is kept as in English`).toBe((value as Entry)(...args));
      }
    }
    for (const [key, value] of own) {
      if (kept.includes(key)) continue;
      if (typeof value === "string" && value === english.get(key)) expect(SHARED, key).toContain(value);
    }
    // A function entry is compared on what it writes: the English examples in, a different sentence out.
    const theirs = new Map(callsIn("en").map((call) => [call.key, call]));
    for (const { key, entry } of callsIn(locale)) {
      if (kept.includes(key)) continue;
      for (const args of theirs.get(key)?.examples ?? []) {
        const written = entry(...args);
        expect(typeof written, key).toBe("string");
        if (written === theirs.get(key)?.entry(...args)) expect(SHARED, shown(key, args)).toContain(written);
      }
    }
  });
});

describe("the French catalogue", () => {
  // French spaces : ; ! ? and the percent sign from the word or number before, and « » from their words, with a no-break space,
  // so a line never starts with one; the names of countries and areas too (scripts/countryNames.mjs writes the groups' by hand)
  it("has a no-break space, never a plain one, before : ; ! ? %, and inside « »", () => {
    const texts = [
      ...leaves(catalogueFor("fr")).flatMap(([key, value]): [string, string][] => (typeof value === "string" ? [[key, value]] : [])),
      ...callsIn("fr").flatMap(({ key, entry, examples }) => examples.map((args): [string, string] => [shown(key, args), entry(...args)])),
    ];
    expect(texts.length).toBeGreaterThan(1000);
    const plain = texts.filter(([, text]) => / [:;!?%]|« | »/.test(text));
    expect(plain.map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });
});

describe("the Spanish catalogue", () => {
  // "15 %" as quantities.units.percentage writes it: a no-break space, so the sign never starts a line
  it("has a no-break space, never a plain one, before %", () => {
    const texts = [
      ...leaves(catalogueFor("es")).flatMap(([key, value]): [string, string][] => (typeof value === "string" ? [[key, value]] : [])),
      ...callsIn("es").flatMap(({ key, entry, examples }) => examples.map((args): [string, string] => [shown(key, args), entry(...args)])),
    ];
    expect(texts.filter(([, text]) => text.includes("%")).length).toBeGreaterThan(10);
    expect(texts.filter(([, text]) => / %/.test(text)).map(([key, text]) => `${key}: ${text}`)).toEqual([]);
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
