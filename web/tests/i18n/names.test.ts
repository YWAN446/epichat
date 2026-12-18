/** The names of the diseases and of the countries in each language (stage 3, task 2): the catalogue's lists, and the forms that offer them. */
import { readFileSync, readdirSync } from "node:fs";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, refresh() {} }) }));

import { ProfilePanel, draftOf, patchOf } from "@/components/panel/ProfilePanel";
import { ProfileSetup } from "@/components/ProfileSetup";
import { summarizeActivity } from "@/lib/client/activity";
import { countryName, diseaseName, nationalNote, populationRow } from "@/lib/client/format";
import { countryIso3For, countryLabel, countryOptions, diseaseKeyFor, diseaseLabel, diseaseOptions, homeCountryIso3For, homeCountryOptions } from "@/lib/client/profile";
import { detectDisease, knownDiseases, lookup, resolveDisease } from "@/lib/disease/db";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { HOME_COUNTRIES, isHomeCountry } from "@/lib/profile/homeCountry";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import { ALPHA2, GROUPS, LANGUAGES, countryFiles } from "../../scripts/countryNames.mjs";
import { renderIn } from "../helpers/i18n";

const CODES = Object.keys(en.names.countries);
const es = catalogueFor("es");

describe("the names of the countries", () => {
  it("are the UN's 291 codes, each with a name in every language: none empty, none its code", () => {
    expect(CODES).toHaveLength(291);
    for (const locale of LOCALES) {
      const names = catalogueFor(locale).names.countries;
      expect(Object.keys(names).sort(), locale).toEqual([...CODES].sort());
      for (const iso3 of CODES) {
        expect(names[iso3].trim(), `${locale} ${iso3}`).not.toBe("");
        expect(names[iso3], `${locale} ${iso3}`).not.toBe(iso3);
      }
    }
  });

  it("name no two places alike in a language, except where English names them alike too (one group under two UN codes)", () => {
    const shared = (names: Record<string, string>) => Object.values(Object.groupBy(CODES, (iso3) => names[iso3])).filter((codes) => codes!.length > 1);
    const inEnglish = shared(en.names.countries);
    expect(inEnglish).toEqual([["ALC", "LCN"]]);
    for (const locale of LOCALES) expect(shared(catalogueFor(locale).names.countries), locale).toEqual(inEnglish);
  });

  // The files hold the names this Node's Unicode list gave when they were written; another list may name a few otherwise.
  const header = readFileSync("lib/i18n/catalogue/es/countries.ts", "utf8").split("\n")[0];
  const here = `Unicode CLDR ${process.versions.cldr}, ICU ${process.versions.icu}`;
  it.skipIf(!header.includes(here))(`are what scripts/countryNames.mjs writes (checked on ${here} only: the files were written on another when skipped)`, () => {
    for (const [path, text] of Object.entries(countryFiles())) expect(readFileSync(path, "utf8").replaceAll("\r\n", "\n"), path).toBe(text);
  });

  it("are written by the script in each language's order, so that the server and every browser keep one order", () => {
    for (const [path, text] of Object.entries(countryFiles())) {
      const language = /catalogue\/(\w+)\//.exec(path)![1];
      const names = [...text.matchAll(/^ {2}\w+: (".*"),$/gm)].map((match) => JSON.parse(match[1]) as string);
      expect(names, path).toHaveLength(CODES.length);
      expect(names, path).toEqual([...names].sort(new Intl.Collator(language).compare));
    }
  });

  // 中非 is what the Central African Republic is called for short, which the Unicode list does not give
  const SHORT_NAMES: Record<string, string[]> = { zh: ["中非"] };
  it("name no group of countries as a country or area is named in the language, for short or in full", () => {
    for (const language of LANGUAGES as Locale[]) {
      const t = catalogueFor(language);
      const short = new Intl.DisplayNames(language, { type: "region", style: "short", fallback: "none" });
      const countries = new Set([...Object.keys(ALPHA2).map((iso3) => t.names.countries[iso3]), ...Object.values(ALPHA2 as Record<string, string>).map((code) => short.of(code)), ...(SHORT_NAMES[language] ?? [])]);
      for (const group of Object.keys(GROUPS)) expect([language, group, countries.has(t.names.countries[group])]).toEqual([language, group, false]);
    }
    expect(catalogueFor("zh").names.countries.MIA).toBe("中部非洲");
  });

  it("stand in the panel's sentences in the page's language, the assistant's and the report's staying English", () => {
    const area = { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false };
    expect(populationRow(es, area, "KEN").value).toBe(`2,000,000, Example County, Kenia (${es.parameters.populationView.user})`);
    expect(populationRow(catalogueFor("zh"), area, "KEN").value).toContain("Example County，肯尼亚");
    expect(populationRow(es, { ...area, place: "Kenya", national: true }, "KEN").value).toContain(", Kenia (");
    // an area the tools wrote without its country, and a place that is not the scenario's country, stay as written
    expect(populationRow(es, { ...area, place: "Nairobi" }, "KEN").value).toContain(", Nairobi (");
    expect(populationRow(es, area, "USA").value).toContain(", Example County, Kenya (");
    for (const locale of LOCALES) {
      const t = catalogueFor(locale);
      for (const iso3 of ["KEN", "USA", "COD", "CIV", "CHN"]) {
        expect(nationalNote(t, area, iso3)).toContain(t.names.countries[iso3]);
        expect(countryName(t, iso3)).toBe(t.names.countries[iso3]);
      }
    }
    expect(countryName(es, "XXX")).toBe("XXX");
  });
});

describe("the names of the diseases", () => {
  it("are the database's diseases, with its display names in English, in a list the catalogue writes out", () => {
    expect(Object.keys(en.names.diseases).sort()).toEqual([...knownDiseases()].sort());
    for (const key of knownDiseases()) {
      expect(en.names.diseases[key as keyof typeof en.names.diseases]).toBe(lookup(key)!.display_name);
      expect(en.names.diseasesInText[key as keyof typeof en.names.diseasesInText]).toBe(lookup(key)!.display_name);
    }
    // the database is large: no file of the catalogue takes it
    const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));
    for (const file of files("lib/i18n/catalogue")) expect(readFileSync(file, "utf8"), file).not.toMatch(/\bfrom\s+["'][^"']*(?:disease_db|disease\/db)/);
  });

  it.each(LOCALES)("in %s, are each one disease's: found in a sentence of the language, and taken as that disease by name", (locale) => {
    const t = catalogueFor(locale);
    for (const [key, label] of Object.entries(t.names.diseases)) {
      const inText = t.names.diseasesInText[key as keyof typeof t.names.diseasesInText];
      expect([label, detectDisease(label, locale)]).toEqual([label, key]);
      expect([inText, detectDisease(inText, locale)]).toEqual([inText, key]);
      expect([label, resolveDisease(label, locale).key]).toEqual([label, key]);
      expect([inText, resolveDisease(inText, locale).key]).toEqual([inText, key]);
    }
    expect(new Set(Object.values(t.names.diseases)).size).toBe(knownDiseases().length);
  });

  it("are written in each language's order, which the lists keep, so that the server and every browser keep one order; English sorts as before", () => {
    for (const locale of LANGUAGES as Locale[]) {
      const t = catalogueFor(locale);
      const names = Object.values(t.names.diseases);
      expect(names, locale).toEqual([...names].sort(new Intl.Collator(locale).compare));
      expect(diseaseOptions(t).map((option) => option.key), locale).toEqual(Object.keys(t.names.diseases));
    }
    const english = diseaseOptions(en).map((option) => option.name);
    expect(english).toEqual([...english].sort(new Intl.Collator("en").compare));
    expect(english.slice(0, 3)).toEqual(["Cholera", "COVID-19", "Dengue"]);
  });

  it("stand in the panel's words in the page's language; a disease the database does not know as it was written", () => {
    expect(diseaseName(es, "measles", "Measles")).toBe("Sarampión");
    expect(diseaseName(es, "lassa", "Lassa fever")).toBe("Lassa fever");
    expect(diseaseName(es, null, "—")).toBe("—");
    const looked = (t: typeof en) =>
      summarizeActivity(t, [{ kind: "tool_result", id: "t1", name: "lookup_disease", ok: true, payload: { kind: "disease", canonical_name: "measles", display_name: "Measles", parameters: {} } }]);
    // after a colon, inside the sentence: lower case in Spanish and French
    expect(looked(es)).toBe("Enfermedad consultada: sarampión");
    expect(looked(catalogueFor("fr"))).toBe("Maladie consultée\u00a0: rougeole");
    expect(looked(catalogueFor("zh"))).toBe("已查询疾病：麻疹");
    expect(looked(en)).toBe("Looked up Measles");
  });
});

/* The questionnaire and the Profile tab */

const STORED: ProfileFields = { ...EMPTY_PROFILE, role: "student", experience: "some", goals: ["learning"], diseaseInterest: "measles", countryInterest: "KEN", homeCountry: "USA", completedAt: "2026-12-16T10:00:00Z" };
const setup = (initial: ProfileFields) => h(ProfileSetup, { initial, prefillRole: null, completed: true, accountId: "u-1" });
const panel = (profile: ProfileFields) => h(ProfilePanel, { profile, memoryWrites: 0, onProfileChange: () => {}, onSectionOpen: () => {} });
/** The page's suggestion lists by id: whether each says it is English, and the names it offers. */
const lists = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/<datalist id="([\w-]+)"([^>]*)>([\s\S]*?)<\/datalist>/g)].map(([, id, rest, inside]) => [id, { english: rest.includes(' lang="en"'), names: [...inside.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]) }]),
  );
/** A text box's value, by its list. */
const valueIn = (html: string, list: string) => new RegExp(`<input [^>]*list="${list}"[^>]*value="([^"]*)"`).exec(html)?.[1];

describe("the suggestion lists of the forms", () => {
  it("on a Spanish page, offer the Spanish names in the Spanish order and say no longer that they are English; the languages' list stays English", () => {
    for (const [html, prefix] of [[renderIn("es", setup(STORED)), ""], [renderIn("es", panel(STORED)), "panel-"]] as const) {
      const shown = lists(html);
      expect(shown[`${prefix}disease-options`]).toEqual({ english: false, names: diseaseOptions(es).map((option) => option.name) });
      expect(shown[`${prefix}disease-options`].names).toContain("Sarampión");
      expect(shown[`${prefix}country-options`]).toEqual({ english: false, names: countryOptions(es).map((option) => option.name) });
      expect(shown[`${prefix}country-options`].names).toContain("Kenia");
      expect(shown[`${prefix}home-country-options`]).toEqual({ english: false, names: homeCountryOptions(es).map((option) => option.name) });
      expect(shown[`${prefix}language-options`].english).toBe(true);
      expect(shown[`${prefix}language-options`].names).toContain("Spanish");
    }
    // in the order of the language's file (the script's, in the language's order): the browser sorts nothing
    for (const locale of LANGUAGES as Locale[]) {
      const t = catalogueFor(locale);
      expect(countryOptions(t).map((option) => option.iso3), locale).toEqual(Object.keys(t.names.countries));
      expect(homeCountryOptions(t).map((option) => option.iso3), locale).toEqual(Object.keys(t.names.countries).filter(isHomeCountry));
    }
    // "Égypte" among the E in French, not after the Z
    const french = countryOptions(catalogueFor("fr")).map((option) => option.name);
    expect(french.indexOf("Égypte")).toBeLessThan(french.indexOf("Zambie"));
  });

  it("show a stored disease and country by their names on the page, and an answer no list has as it was written", () => {
    for (const html of [renderIn("es", setup(STORED)), renderIn("es", panel(STORED))]) {
      expect(valueIn(html, "(?:panel-)?disease-options")).toBe("Sarampión");
      expect(valueIn(html, "(?:panel-)?country-options")).toBe("Kenia");
      expect(valueIn(html, "(?:panel-)?home-country-options")).toBe("Estados Unidos");
    }
    expect(diseaseLabel(es, "Fiebre de Lassa")).toBe("Fiebre de Lassa");
    expect(countryLabel(catalogueFor("zh"), "KEN")).toBe("肯尼亚");
    expect(valueIn(renderIn("fr", setup({ ...STORED, diseaseInterest: "Fièvre de Lassa" })), "disease-options")).toBe("Fièvre de Lassa");
  });

  it("send the codes saved, unchanged, when the answers are saved untouched", () => {
    // the questionnaire sends every answer: its boxes hold the names, which it sends as codes
    const html = renderIn("es", setup(STORED));
    expect(diseaseKeyFor(es, valueIn(html, "disease-options")!)).toBe("measles");
    expect(countryIso3For(es, valueIn(html, "country-options")!)).toBe("KEN");
    expect(homeCountryIso3For(es, valueIn(html, "home-country-options")!)).toBe("USA");
    // the tab sends what changed: nothing
    for (const locale of LOCALES) {
      const t = catalogueFor(locale);
      const draft = draftOf(t, STORED);
      expect(patchOf(t, draft, STORED, countryIso3For(t, draft.country), homeCountryIso3For(t, draft.homeCountry)), locale).toEqual({});
    }
  });

  it("send a typed country by its code, whether typed in the page's language, in English or as the code", () => {
    const none: ProfileFields = { ...STORED, countryInterest: null, homeCountry: null };
    for (const typed of ["kenia", "Kenia", "Kenya", "KEN", " ken "]) {
      expect([typed, countryIso3For(es, typed)]).toEqual([typed, "KEN"]);
      expect([typed, homeCountryIso3For(es, typed)]).toEqual([typed, "KEN"]);
      const draft = { ...draftOf(es, none), country: typed, homeCountry: typed };
      expect(patchOf(es, draft, none, countryIso3For(es, draft.country), homeCountryIso3For(es, draft.homeCountry))).toEqual({ countryInterest: "KEN", homeCountry: "KEN" });
    }
    expect(countryIso3For(es, "Mexico")).toBe("MEX"); // México without its accent
    expect(countryIso3For(catalogueFor("fr"), "cote d'ivoire")).toBe("CIV");
    expect(countryIso3For(es, "Narnia")).toBeNull();
  });

  it("send a typed disease by its key, whether typed in the page's language or in English; one no list has as typed", () => {
    const none: ProfileFields = { ...STORED, diseaseInterest: null };
    const sent = (typed: string) => patchOf(es, { ...draftOf(es, none), disease: typed }, none, null, "USA").diseaseInterest;
    for (const typed of ["Sarampión", "sarampion", "measles", "Measles"]) expect([typed, sent(typed)]).toEqual([typed, "measles"]);
    expect(sent("  Fiebre de Lassa ")).toBe("Fiebre de Lassa");
    expect(sent("")).toBeUndefined();
    // the saved disease typed again in another form is no change
    expect(patchOf(es, { ...draftOf(es, STORED), disease: "measles" }, STORED, "KEN", "USA")).toEqual({});
    expect(patchOf(es, { ...draftOf(es, STORED), disease: "" }, STORED, "KEN", "USA")).toEqual({ diseaseInterest: null });
  });

  it.each(LOCALES)("in %s, take each name they offer back as its code", (locale: Locale) => {
    const t = catalogueFor(locale);
    for (const option of diseaseOptions(t)) expect([option.name, diseaseKeyFor(t, option.name)]).toEqual([option.name, option.key]);
    for (const option of homeCountryOptions(t)) expect([option.name, homeCountryIso3For(t, option.name)]).toEqual([option.name, option.iso3]);
    // ALC and LCN, one group under two codes, share a name: either code is the group
    for (const option of countryOptions(t)) expect([option.name, t.names.countries[countryIso3For(t, option.name)!]]).toEqual([option.name, option.name]);
    expect(homeCountryOptions(t)).toHaveLength(Object.keys(HOME_COUNTRIES).length);
  });
});
