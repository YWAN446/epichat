import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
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
import { BARE_NUMBERS, SAME_AS_ENGLISH, SPELLED_OUT, leaves } from "../helpers/i18n";

type Entry = (...args: unknown[]) => string;
/** A function entry with the values the readers' page fills it with (lib/i18n/examples.ts). */
type Call = { key: string; entry: Entry; examples: unknown[][] };
type Lists = { bare: Record<string, string | undefined>; spelledOut: Record<string, string | undefined> };

function callsOf(texts: object, examples: object, path = ""): Call[] {
  return Object.entries(texts).flatMap(([name, value]): Call[] => {
    const key = `${path}${name}`;
    const own = (examples as Record<string, unknown>)[name];
    if (typeof value === "function") return [{ key, entry: value as Entry, examples: Array.isArray(own) ? (own as unknown[][]) : [] }];
    return value && typeof value === "object" ? callsOf(value, (own ?? {}) as object, `${key}.`) : [];
  });
}
const callsIn = (locale: Locale) => callsOf(catalogueFor(locale), examplesFor(catalogueFor(locale)));

const LARGE = 12345;
const LISTS: Lists = { bare: BARE_NUMBERS, spelledOut: SPELLED_OUT };
const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** How many times a number is written in one of its forms, not as a piece of a longer number. */
const timesWritten = (text: string, forms: string[]) =>
  [...new Set(forms)].reduce((sum, form) => sum + (text.match(new RegExp(`(?<!\\d)(?<!\\d[.,])${escaped(form)}(?![.,]?\\d)`, "g")) ?? []).length, 0);
const shown = (key: string, args: unknown[]) => `${key}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`;

/** A text given that is dropped or repeated, and a number not written once in its form (bare only if listed). */
function valueProblems(calls: Call[], lists: Lists): string[] {
  return calls.flatMap(({ key, entry, examples }) => {
    if (examples.length === 0) return [`${key} has no examples`];
    return examples.flatMap((args) => {
      const text = entry(...args);
      return args.flatMap((arg) => {
        if (typeof arg === "string") {
          const times = text.split(arg).length - 1;
          return times === 1 ? [] : [`${shown(key, args)} writes "${arg}" ${times} times`];
        }
        if (typeof arg !== "number") return [];
        const times = timesWritten(text, key in lists.bare ? [String(arg)] : [commaInt(arg), fmtValue(arg)]);
        return times === 1 || (times === 0 && key in lists.spelledOut) ? [] : [`${shown(key, args)} writes ${arg} ${times} times: "${text}"`];
      });
    });
  });
}

/** Each number of each example, made large in turn: 12,345, or 12345 for an entry of BARE_NUMBERS. */
function largeProblems(calls: Call[], lists: Lists): string[] {
  const problems = calls.flatMap(({ key, entry, examples }) =>
    examples.flatMap((args) =>
      args.flatMap((arg, place) => {
        if (typeof arg !== "number") return [];
        const large = args.map((value, other) => (other === place ? LARGE : value));
        const text = entry(...large);
        const [want, not] = key in lists.bare ? [String(LARGE), commaInt(LARGE)] : [commaInt(LARGE), String(LARGE)];
        if (timesWritten(text, [want]) === 1 && timesWritten(text, [not]) === 0) return [];
        return [key in lists.bare ? `${shown(key, large)} is in BARE_NUMBERS but writes "${text}"` : `${shown(key, large)} writes "${text}", not ${want}`];
      }),
    ),
  );
  return [...new Set(problems)];
}

/** Items of the lists that no entry needs: a bare entry with no number, a spelled-out one that writes every count it is given. */
function unneeded(calls: Call[], lists: Lists): string[] {
  const takesNumber = (key: string) => calls.some((call) => call.key === key && call.examples.some((args) => args.some((arg) => typeof arg === "number")));
  const leavesOne = (key: string) =>
    calls.some(
      (call) =>
        call.key === key &&
        call.examples.some((args) => args.some((arg) => typeof arg === "number" && timesWritten(call.entry(...args), [commaInt(arg), fmtValue(arg)]) === 0)),
    );
  return [
    ...Object.keys(lists.bare).flatMap((key) => (takesNumber(key) ? [] : [`${key} is in BARE_NUMBERS but takes no number`])),
    ...Object.keys(lists.spelledOut).flatMap((key) => (leavesOne(key) ? [] : [`${key} is in SPELLED_OUT but writes every count it is given`])),
  ];
}

describe.each(LOCALES)("the %s catalogue's sentences with values", (locale) => {
  it("write each text they are given once, and each number as commaInt or fmtValue writes it", () => {
    expect(valueProblems(callsIn(locale), LISTS)).toEqual([]);
  });

  it("write a large count as 12,345", () => {
    expect(largeProblems(callsIn(locale), LISTS)).toEqual([]);
  });

  it("belong to a catalogue that names its own language", () => {
    expect(catalogueFor(locale).locale).toBe(locale);
  });
});

describe("the lists of numbers written another way", () => {
  it("hold only entries that need them, in some language", () => {
    expect(unneeded(LOCALES.flatMap(callsIn), LISTS)).toEqual([]);
  });

  it("are checked: a dropped or repeated text, a raw or a bare number, and an item no entry needs each fail", () => {
    const calls: Call[] = [
      { key: "fine", entry: (n, name) => `${name}: ${commaInt(n as number)}`, examples: [[1, "Ana"]] },
      { key: "raw", entry: (n) => `${n} people`, examples: [[5]] },
      { key: "dropped", entry: () => "Nobody", examples: [["Ana"]] },
      { key: "twice", entry: (name) => `${name} and ${name}`, examples: [["Ana"]] },
      { key: "run", entry: (n) => `Run ${n}`, examples: [[3]] },
      { key: "oneRun", entry: (n) => (n === 1 ? "one run" : `${commaInt(n as number)} runs`), examples: [[1], [2]] },
    ];
    const none: Lists = { bare: {}, spelledOut: {} };
    expect(valueProblems(calls, none)).toEqual(['dropped("Ana") writes "Ana" 0 times', 'twice("Ana") writes "Ana" 2 times', 'oneRun(1) writes 1 0 times: "one run"']);
    expect(largeProblems(calls, none)).toEqual(['raw(12345) writes "12345 people", not 12,345', 'run(12345) writes "Run 12345", not 12,345']);
    const listed: Lists = { bare: { run: "a run", fine: "not bare", gone: "no entry" }, spelledOut: { oneRun: "one run", fine: "writes all" } };
    expect(valueProblems(calls, listed)).toEqual(['dropped("Ana") writes "Ana" 0 times', 'twice("Ana") writes "Ana" 2 times']);
    expect(largeProblems(calls, listed)).toEqual(['fine(12345, "Ana") is in BARE_NUMBERS but writes "Ana: 12,345"', 'raw(12345) writes "12345 people", not 12,345']);
    expect(unneeded(calls, listed)).toEqual(["gone is in BARE_NUMBERS but takes no number", "fine is in SPELLED_OUT but writes every count it is given"]);
  });
});

describe.each(LOCALES)("the %s catalogue's files", (locale) => {
  it("take the language's areas from its own folder, and write its plurals in its own language", () => {
    const folder = `lib/i18n/catalogue/${locale}`;
    for (const file of [`${folder}.ts`, ...readdirSync(folder).map((name) => `${folder}/${name}`)]) {
      const source = readFileSync(file, "utf8");
      for (const [, from] of source.matchAll(/^import\s+(?!type\s)[^;]*?\sfrom\s+["']([^"']+)["']/gm)) {
        const path = from.startsWith("@/") ? from.slice(2) : posix.join(posix.dirname(file), from);
        const language = /^lib\/i18n\/catalogue\/([^/]+)/.exec(path)?.[1];
        if (language !== undefined) expect(language, `${file} imports ${from}`).toBe(locale);
      }
      for (const [, code] of source.matchAll(/\bplural\(\s*["']([^"']*)["']/g)) expect(code, `${file} writes a plural in ${code}`).toBe(locale);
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
      if (typeof value === "function") expect((own.get(key) as Entry).length).toBe(value.length);
    }
  });
  it("repeats no English sentence outside the shared names and the entries this language may keep", () => {
    const kept = SAME_AS_ENGLISH[locale] ?? [];
    const own = new Map(leaves(catalogueFor(locale)));
    for (const key of kept) expect(own.get(key), `${key} is kept as in English`).toBe(english.get(key));
    for (const [key, value] of own) {
      if (kept.includes(key)) continue;
      if (typeof value === "string" && value === english.get(key)) expect(SHARED, key).toContain(value);
    }
    // A function entry is compared on what it writes: the English examples in, a different sentence out.
    const theirs = new Map(callsOf(en, examplesFor(en)).map((call) => [call.key, call]));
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
