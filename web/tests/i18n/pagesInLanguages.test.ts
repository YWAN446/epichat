import { readdirSync } from "node:fs";
import { createElement as h, type ReactNode } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { EnTexts } from "@/components/i18n/EnTexts";
import { UNITS_TITLE, US_STATES_TITLE } from "@/lib/data/adminUnits";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { englishIn } from "@/lib/i18n/textLanguage";
import { englishOf, englishShown, escaped, isCompact, renderIn, sameAsEnglish, shownTexts, withoutKeptText } from "../helpers/i18n";
import { screens } from "../helpers/screens";

// Every screen of tests/helpers/screens.ts in each language, read as a reader of that language reads it: what stays
// English (lang="en") and what a person or the assistant wrote (lang="") is taken out, and what is left must be the
// language's own. The checks of each area (tests/i18n/frame.test.ts, dashboard.test.ts, tests/client/*Render.test.ts)
// cover the states a screen does not reach.

const OTHERS = ["es", "fr", "zh"] as const;
type Other = (typeof OTHERS)[number];

/**
 * The page /consent itself, which keeps its agreement English and marks it so (app/consent/page.tsx): these screens are that
 * page, so the checks below see its mark, and find the agreement if the page stops marking it.
 */
const AGREEMENT_PAGES = ["consent-page-first-steps", "consent-page-member", "consent-page-not-member", "consent-page-terms-changed"];
/** The agreement (the consent form) and the tutorial, rendered without their pages: they stay English in this stage. */
const CONSENT_FORMS = [
  "consent-form-no-terms-study-member", "consent-form-no-terms-study-not-member", "consent-form-terms-changed", "consent-form-terms-no-study-member",
  "consent-form-terms-no-study-not-member", "consent-form-terms-study-member", "consent-form-terms-study-not-member",
];
const TUTORIAL = "tutorial-first-step";
/**
 * The screens this file places as their pages place them (onItsPage): for them the mark is this file's own, so it proves
 * nothing about it. The consent page's own is seen in AGREEMENT_PAGES; the tutorial page's by tests/app/pages.test.ts
 * ("the tutorial stays English inside"), which fails if app/tutorial/page.tsx stops wrapping the workspace in it.
 */
const PLACED = [...CONSENT_FORMS, TUTORIAL];

/**
 * A screen as its page places it. The consent form is the agreement, which app/consent/page.tsx puts inside an element
 * marked English; the tutorial is English inside, in English's texts, as app/tutorial/page.tsx places it.
 */
function onItsPage(name: string, locale: Locale, node: ReactNode): ReactNode {
  if (CONSENT_FORMS.includes(name)) return h("div", englishIn(locale), node);
  if (name === TUTORIAL) return h(EnTexts, null, h("div", { ...englishIn(locale), className: "contents" }, node));
  return node;
}

/** The screens by name, and each rendered once per language, by language and name. */
let NAMES: string[] = [];
const PAGES = new Map<string, string>();
const page = (name: string, locale: Locale) => PAGES.get(`${locale} ${name}`)!;

// Every check below reads every screen; made once, before them, with a limit of its own: the screens and some 250 renders
// take some 11 s on this machine's slower cores. A page the server renders is made in its request's language.
beforeAll(async () => {
  for (const locale of LOCALES) {
    const made = await screens(locale);
    NAMES = Object.keys(made);
    for (const name of NAMES) PAGES.set(`${locale} ${name}`, renderIn(locale, onItsPage(name, locale, made[name])));
  }
}, 120_000);

/**
 * The test's data that the screens show inside their own sentences and labels, the same in every language: each with why.
 * It is taken out of every render before the checks below, wherever it stands whole. None is a part of a text of the
 * catalogue, which taking it out would hide (a test below): such a name is in NAMES_IN_TEXTS.
 */
const DATA: Record<string, string> = {
  "Measles in Nairobi": "a conversation's title, the person's or the assistant's words, in the label of its Delete button",
  "Influenza in a boarding school": "another conversation's title, in the label of its Delete button",
  "student@example.org": "the address the person signed in with",
  "team@example.org": "the team's address",
  [UNITS_TITLE]: "the population's source as the place data names itself: a title stays as it is (the controller's ruling)",
  [US_STATES_TITLE]: "the same, for a US state",
  "ISTAT, 2024": "the population's source as the conversation gives it",
  "UN WPP 2024 — KEN (2022)": "the recording's source of its demographic data, as the source is cited (demographics_source)",
  "Prem 2021": "a published contact matrix, named as cited (Prem 2021, Kenya)",
  "Hospital beds": "the hospital chart's level as the screens' data names it; a run names it from the catalogue (charts.reference.beds)",
  "Schools closed": "a shaded measure as the screens' data names it; a run names it from the catalogue (interventions.spans)",
  Covid19: "the disease's name as the screens' data gives it, for a disease the database does not name",
  Nairobi: "a place's name, as the conversation gives it",
  Lombardy: "the same, another place",
  Georgia: "the same, a US state",
};
/**
 * Names the screens show as data that a text of the catalogue is also written with ("Measles, first dose (MCV1)"), so they
 * are not taken out of the renders: each is allowed where it stands, alone the same as in English, and as a word of Latin
 * letters on a Chinese page. Each with why.
 */
const NAMES_IN_TEXTS: Record<string, string> = {};
/**
 * Data that is also, whole, a text of the catalogue it means nothing of: each with why. Taking it out would hide that text only
 * where no screen shows it.
 */
const SAME_AS_A_NAME: Record<string, string> = {
  Georgia:
    "the US state of the test's data, whose English name is also the country's (names.countries.GEO): no screen names that country but the lists that suggest a country, in an option's value, which these checks read as what a form sends",
};
const LONGEST_FIRST = (texts: string[]) => [...texts].sort((a, b) => b.length - a.length);
/** The texts wherever each stands whole, never as a part of a longer word or number ("SEIR" in "SEIRS"): the longest first. */
const wholeWords = (texts: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${LONGEST_FIRST(texts).map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu");
const withoutData = (html: string) => html.replace(wholeWords(Object.keys(DATA).map(escaped)), "");
/** A render without the countries' names `locale` writes as English does (Kenya in French), which are its own names, wherever they stand whole. */
const withoutOwnNames = (locale: Locale, html: string) => {
  const names = Object.entries(catalogueFor(locale).names.countries).filter(([iso3, name]) => name === en.names.countries[iso3]);
  return names.length > 0 ? html.replace(wholeWords(names.map(([, name]) => escaped(name))), "") : html;
};

/**
 * Words of Latin letters that the Chinese catalogue writes as every language does, besides the shared names (SHARED): each
 * with why. Any other word of three Latin letters or more on a Chinese page never reached the catalogue.
 */
const LATIN_NAMES: Record<string, string> = {
  SEIAR: "a model's name: the letters of its compartments",
  "COVID-19": "the disease of Starsim's library model, as Starsim names it (parameters.libraryModels)",
  CSV: "a kind of file, named so in every language (chat.attach)",
  Python: "the language of the downloaded script (dashboard.downloads.starsimCodeAbout)",
  "Emory University": "the university's own name, the same in every language (the controller's ruling)",
  MCV1: "WHO's name of the first dose of the measles vaccine, after its Chinese name (data.vaccines.mcv1)",
  MCV2: "the same, of the second dose",
  WPP: "the UN's World Population Prospects, by the abbreviation it is cited by (activity.tools, parameters.ageSources)",
  Data360: "the World Bank's database, by its own name (data.sources)",
};
const latinWords = (text: string) =>
  (text.replace(wholeWords([...Object.keys(LATIN_NAMES), ...Object.keys(NAMES_IN_TEXTS), ...SHARED]), " ").match(/[\p{Script=Latin}\p{N}]+/gu) ?? []).filter((word) => (word.match(/\p{Script=Latin}/gu) ?? []).length >= 3);

/** Texts a screen shows alone that are the same in English, each with why: the avatar's letter, and as a language writes them. */
const SAMPLES: Record<Other, Record<string, string>> = {
  es: { S: "the avatar's letter, from the address", "4 s": "how long a run took: s is the symbol of the second in Spanish too (activity.seconds)" },
  fr: { S: "the avatar's letter, from the address" },
  zh: { S: "the avatar's letter, from the address" },
};

/** The share of a screen's texts outside the elements marked as in another language: a third at least, but on the page /consent, which marks its agreement English. */
const FAIR_SHARE = 1 / 3;

describe("each screen in each language, as a reader of that language sees it", () => {
  it("renders every screen that has an English recording, and names each that stays English", () => {
    const recorded = readdirSync(new URL("../fixtures/english/", import.meta.url)).filter((file) => file.startsWith("screen-")).map((file) => file.slice("screen-".length, -".html".length));
    expect([...NAMES].sort()).toEqual(recorded.sort());
    expect([...AGREEMENT_PAGES, ...PLACED].filter((name) => !NAMES.includes(name))).toEqual([]);
    expect(NAMES.filter((name) => /^(consent|tutorial)-/.test(name) && ![...AGREEMENT_PAGES, ...PLACED].includes(name))).toEqual([]);
  });

  it.each(OTHERS)("in %s, each screen shows text, a fair share of it outside the parts marked as in another language; the page /consent marks its agreement English", (locale) => {
    for (const name of NAMES) {
      const html = page(name, locale);
      const all = shownTexts(html).length;
      expect(all, `${name} shows nothing`).toBeGreaterThan(0);
      if (PLACED.includes(name)) continue;
      const own = shownTexts(withoutKeptText(html)).length / all;
      if (AGREEMENT_PAGES.includes(name)) expect(own, `${name} marks its agreement English`).toBeLessThan(1);
      else expect(own, `${name}: ${Math.round(own * 100)}% of its texts in the page's language`).toBeGreaterThanOrEqual(FAIR_SHARE);
    }
  });

  it.each(LOCALES)("in %s, no screen shows undefined, NaN or [object", (locale) => {
    for (const name of NAMES) expect(page(name, locale), name).not.toMatch(/undefined|NaN|\[object/);
  });

  it.each(OTHERS)("in %s, no screen shows an English text of the catalogue, or the fixed words of one", (locale) => {
    const english = englishOf(locale, en);
    const found = NAMES.flatMap((name) => englishShown(withoutData(withoutKeptText(page(name, locale))), english).map((words) => `${name}: ${words}`));
    expect(found).toEqual([]);
  });

  it.each(OTHERS)("in %s, no screen shows a text in the very words of the English screen, but the shared names, the names and the test's data", (locale) => {
    const samples = { ...LATIN_NAMES, ...NAMES_IN_TEXTS, ...SAMPLES[locale] };
    const found = NAMES.flatMap((name) => sameAsEnglish(locale, withoutOwnNames(locale, withoutData(page(name, "en"))), withoutOwnNames(locale, withoutData(page(name, locale))), samples).filter((text) => !isCompact(text)).map((text) => `${name}: ${text}`));
    expect(found).toEqual([]);
  });

  it("in zh, no screen shows a word of three Latin letters or more but the names", () => {
    const found = NAMES.flatMap((name) => shownTexts(withoutData(withoutKeptText(page(name, "zh")))).flatMap((text) => latinWords(text).map((word) => `${name}: ${word} (in "${text}")`)));
    expect(found).toEqual([]);
  });

  it("takes out no datum that a text of the catalogue is written with, which taking it out would hide", () => {
    const data = wholeWords(Object.keys(DATA));
    for (const locale of OTHERS) expect(englishOf(locale, en).filter((text) => text.search(data) >= 0 && !Object.hasOwn(SAME_AS_A_NAME, text)), locale).toEqual([]);
    // and a name kept in the renders is one that a text of the catalogue is written with
    expect(Object.keys(NAMES_IN_TEXTS).filter((name) => !OTHERS.flatMap((locale) => englishOf(locale, en)).some((text) => text !== name && text.search(wholeWords([name])) >= 0))).toEqual([]);
  });

  it("lists no data and no name that no screen shows", () => {
    const shown = (locale: Locale) => NAMES.map((name) => page(name, locale)).join("\n");
    const english = shown("en");
    expect([...Object.keys(DATA), ...Object.keys(NAMES_IN_TEXTS)].filter((text) => !english.includes(escaped(text)))).toEqual([]);
    const chinese = shown("zh");
    expect(Object.keys(LATIN_NAMES).filter((text) => !chinese.includes(escaped(text)))).toEqual([]);
    for (const locale of OTHERS) {
      const html = shown(locale);
      expect(Object.keys(SAMPLES[locale]).filter((text) => !html.includes(`>${escaped(text)}<`)), locale).toEqual([]);
    }
  });
});
