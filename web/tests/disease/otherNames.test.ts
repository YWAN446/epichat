import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import parity from "../fixtures/parity.json";
import { referenceUsable } from "@/lib/client/references";
import { detectDisease, knownDiseases, lookup, resolveDisease } from "@/lib/disease/db";
import { references } from "@/lib/disease/refs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { chosenReference } from "@/lib/tools/chosenReference";

describe("a disease named in another language", () => {
  it.each([
    ["Hay un brote de sarampión en Kenia", "measles"], ["brote de rubéola", "rubella"], ["casos de tos ferina", "pertussis"], ["paperas", "mumps"],
    ["une épidémie de rougeole au Mali", "measles"], ["la coqueluche", "pertussis"], ["les oreillons", "mumps"], ["la grippe saisonnière", "influenza"],
    ["模拟肯尼亚的麻疹疫情", "measles"], ["德国麻疹", "rubella"], ["风疹疫情", "rubella"], ["猴痘", "mpox"], ["新冠疫情", "covid19"],
    ["SARAMPIÓN EN BOLIVIA", "measles"], ["brote de sarampion", "measles"], ["Épidémie de ROUGEOLE", "measles"],
  ])("finds the disease named in %s", (text, key) => expect(detectDisease(text)).toBe(key));

  // hives, a complaint, and "numb, as if from a rash": 麻疹 there is no word of its own
  it.each(["荨麻疹", "a common gripe about the model", "他发麻疹子似的", "荨麻疹的皮疹"])("finds none in %s", (text) => expect(detectDisease(text)).toBe(null));

  it("reads a word two languages share in the page's language", () => {
    expect(detectDisease("rubeola outbreak")).toBe("measles"); // English, as today
    expect(detectDisease("brote de rubeola", "es")).toBe("rubella"); // Spanish without its accent
    expect(detectDisease("una ola de gripe")).toBe(null);
    expect(detectDisease("una ola de gripe", "es")).toBe("influenza");
    expect(detectDisease("rubeola outbreak", "fr")).toBe("measles");
  });

  // Review of task 2: a page in another language reads one list of every name, longest first, as English always has; English
  // reads its own names first. Two diseases in one text: the longer name is the one read, wherever it stands.
  it.each([
    ["en", "dengue looks like influenza at first", "influenza"],
    ["en", "measles, then whooping cough", "pertussis"],
    ["es", "El dengue empieza con síntomas parecidos a la gripe", "dengue"],
    ["es", "brote de sarampión en Lima, que empezó como una gripe", "measles"],
    ["es", "la tos ferina y el sarampión", "pertussis"],
    ["es", "la covid y el sarampión", "measles"],
    ["fr", "la coqueluche ressemble d'abord à une grippe", "pertussis"],
    ["fr", "la rougeole et la covid", "measles"],
    ["zh", "麻疹还是登革热", "dengue"],
    ["zh", "流感和脊髓灰质炎", "polio"],
    ["zh", "水痘还是流行性腮腺炎", "mumps"],
  ])("in %s, reads the longer of two diseases named: %s", (locale, text, key) => expect(detectDisease(text, locale as Locale)).toBe(key));

  it("ranks a word of one language only by its length, in that language's place of the English term it shares", () => {
    // "rubeola" is the database's English alias of measles, and Spanish for rubella: on a Spanish page it is Spanish
    expect(detectDisease("rubeola", "es")).toBe("rubella");
    for (const locale of ["en", "fr", "zh"] as const) expect(detectDisease("rubeola", locale)).toBe("measles");
    // and it takes the place of that term only: the database's other English names stand on a Spanish page
    expect(detectDisease("measles", "es")).toBe("measles");
    expect(detectDisease("morbilli y rubeola", "es")).toBe("measles");
    // a word of one language only is not looked for on another's page
    expect(detectDisease("una gripe", "fr")).toBe(null);
  });

  // Review of the whole branch: rubella's common names that hold measles' name, as English "German measles" and Chinese 德国麻疹 do
  it.each([
    ["es", "un brote de sarampión alemán"], ["es", "rubéola, también conocida como sarampión alemán"], ["es", "sarampion aleman"],
    ["fr", "la rougeole allemande (rubéole)"], ["fr", "une épidémie de rougeole allemande"], ["en", "sarampión alemán"], ["en", "rougeole allemande"],
  ])("in %s, takes a common name of rubella that holds measles' name for rubella: %s", (locale, text) => expect(detectDisease(text, locale as Locale)).toBe("rubella"));

  it("resolves rubella's common names that hold measles' name to rubella", () => {
    for (const name of ["sarampión alemán", "Sarampion aleman", "brote de sarampión alemán", "rougeole allemande", "la rougeole allemande"]) {
      for (const locale of LOCALES) expect([name, locale, resolveDisease(name, locale)]).toEqual([name, locale, { key: "rubella", near: null }]);
    }
  });

  // Review of the whole branch, decided: in Spanish and French "a" is a word ("a menudo", "a tué"); there hepatitis A's name ends in a
  // capital A, or in a small a with nothing after it but punctuation. English and Chinese read it as before.
  it.each([
    ["es", "la hepatitis a menudo no da síntomas", null],
    ["fr", "L'hépatite a tué des milliers de personnes", null],
    ["fr", "l'hepatite a tue des milliers de personnes", null],
    ["es", "Simula la hepatitis A en Perú", "hepatitis_a"],
    ["fr", "simule l'hépatite A au Mali", "hepatitis_a"],
    ["es", "hepatitis a", "hepatitis_a"],
    ["fr", "hepatitis a", "hepatitis_a"],
    ["fr", "l'hépatite a", "hepatitis_a"],
    ["es", "¿y la hepatitis a?", "hepatitis_a"],
    ["fr", "et l'hépatite a ?", "hepatitis_a"],
    ["es", "la hepatitis a, en Perú", "hepatitis_a"],
    ["en", "la hepatitis a menudo no da síntomas", "hepatitis_a"],
    ["zh", "L'hépatite a tué des milliers de personnes", "hepatitis_a"],
  ])("in %s, reads hepatitis A's A as the page's language writes it: %s", (locale, text, key) => expect(detectDisease(text, locale as Locale)).toBe(key));

  it("finds influenza's 流感 alone and in a longer name of it, but not in 血流感染 (bloodstream infection) nor across 交流 and 感想", () => {
    for (const locale of LOCALES) {
      for (const text of ["血流感染的模拟", "我想交流感想"]) expect([text, locale, detectDisease(text, locale)]).toEqual([text, locale, null]);
      for (const text of ["流感", "季节性流感"]) expect([text, locale, detectDisease(text, locale)]).toEqual([text, locale, "influenza"]);
    }
  });

  it("resolves a name in the page's language, as detectDisease reads one: that language's word before the English name it is written as", () => {
    const rubella = { key: "rubella", near: null };
    const measles = { key: "measles", near: null };
    for (const name of ["rubeola", "rubéola", "Rubeola", "brote de rubeola"]) expect([name, resolveDisease(name, "es")]).toEqual([name, rubella]);
    expect(resolveDisease("sarampión", "es")).toEqual(measles);
    expect(resolveDisease("measles", "es")).toEqual(measles);
    // on an English page as today, and on the others' too: "rubeola" is the database's English alias of measles
    for (const locale of ["en", "fr", "zh"] as const) expect([locale, resolveDisease("rubeola", locale)]).toEqual([locale, measles]);
    expect(resolveDisease("brote de rubeola")).toEqual(measles);
  });

  it("asks, before a language is offered, that its fluent reader check the language's names of the diseases here", () => {
    const offering = readFileSync("docs/DEPLOY.md", "utf8").split("- **Offering a language:**")[1].split("\n- **")[0].replace(/\s+/g, " ");
    expect(offering).toContain("`web/lib/disease/otherNames.ts`");
  });

  it("finds a name in Latin letters written against Chinese characters, bounded by Latin letters, digits and the underscore as before", () => {
    for (const [text, key] of [["RSV感染", "rsv"], ["TB患者", "tuberculosis"], ["mpox疫情", "mpox"], ["measles疫情", "measles"], ["模拟rsv在中国", "rsv"], ["肯尼亚sarampión", "measles"]]) {
      for (const locale of LOCALES) expect([text, locale, detectDisease(text, locale)]).toEqual([text, locale, key]);
    }
    for (const text of ["measles2", "measles_v2", "tb_test", "covid_19", "2tb"]) expect([text, detectDisease(text)]).toEqual([text, null]);
    // a Latin letter with an accent is a letter too (the old boundary, ASCII only, took it for none)
    expect(detectDisease("rsvé")).toBe(null);
    expect(resolveDisease("measles疫情")).toEqual({ key: "measles", near: null });
  });

  it.each(["风疹块", "副流感", "人副流感病毒", "流感嗜血杆菌", "化脓性腮腺炎", "细菌性腮腺炎"])("finds none in %s, a longer word that holds a disease's Chinese name", (text) => {
    for (const locale of LOCALES) expect(detectDisease(text, locale)).toBe(null);
  });

  it("takes the French elisions off a name, and keeps a letter beside a name for another disease", () => {
    expect(resolveDisease("influenza D")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("influenza L")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("influenza B")).toEqual({ key: "influenza", near: null });
    expect(resolveDisease("épidémie d'Ebola")).toEqual({ key: "ebola", near: null });
    expect(resolveDisease("l\u2019hépatite A")).toEqual({ key: "hepatitis_a", near: null });
  });

  it("reads English text as today on every page: English names first in English, and the longest name first in the others", () => {
    const texts = [...stringsOf(parity), ...literalsIn("tests/disease", "otherNames.test.ts"), ...AGAINST_OTHER_SCRIPTS];
    expect(texts.length).toBeGreaterThan(400);
    for (const text of texts) {
      const today = asToday(text);
      expect(detectDisease(text), text).toBe(today);
      for (const locale of LOCALES) if (today !== null) expect(detectDisease(text, locale), `${text} (${locale})`).toBe(today);
    }
  });

  it("takes a name with another word beside it for another disease", () => {
    expect(resolveDisease("禽流感")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("gripe aviar")).toEqual({ key: null, near: "influenza" });
    expect(resolveDisease("Sarampión")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("brote de sarampión")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("la rougeole")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("麻疹疫情")).toEqual({ key: "measles", near: null });
    expect(resolveDisease("荨麻疹")).toEqual({ key: null, near: null });
    expect(resolveDisease("rubeola")).toEqual({ key: "measles", near: null }); // the database's English alias first
  });

  it("lets a reference be used by the disease's name in another language, and refuses another disease's by its keys", () => {
    const index = references("measles")!.parameters.r0.estimates.findIndex((estimate) => referenceUsable(estimate as never)) + 1;
    expect(index).toBeGreaterThan(0);
    for (const locale of LOCALES) expect(typeof chosenReference({ disease: "Sarampión", parameter: "r0", index }, "measles", "sir", "random", locale), locale).toBe("object");
    expect(chosenReference({ disease: "Rougeole", parameter: "r0", index }, "influenza", "sir", "random", "fr")).toBe(
      "use_reference: that reference is from the list of measles, and this scenario is influenza; choose from influenza's list (look influenza up to show it), or start a scenario for measles",
    );
  });
});

/** Every string in a JSON value. */
function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  return value && typeof value === "object" ? Object.values(value).flatMap(stringsOf) : [];
}

/** Every string literal in the test files of a folder but one. */
function literalsIn(folder: string, but: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".test.ts") && name !== but)
    .flatMap((name) => [...readFileSync(`${folder}/${name}`, "utf8").matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((match) => JSON.parse(`"${match[1]}"`) as string));
}

// English names written against other scripts, digits and the underscore, which the old word boundary told apart
const AGAINST_OTHER_SCRIPTS = ["RSV感染", "TB患者", "mpox疫情", "measles疫情", "模拟rsv在中国", "measles2", "measles_v2", "tb_test", "covid_19", "2tb", "корь measles", "measlesкорь"];
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The reading before other languages' names: the database's English keys and aliases as whole ASCII words, longest first.
const ENGLISH = knownDiseases()
  .flatMap((key) => [key, ...lookup(key)!.aliases.map((alias) => alias.toLowerCase())].map((term) => ({ term, key })))
  .sort((a, b) => b.term.length - a.term.length)
  .map(({ term, key }) => ({ pattern: new RegExp(`\\b${escaped(term)}\\b`), key }));
function asToday(text: string): string | null {
  const lower = text.toLowerCase();
  return ENGLISH.find(({ pattern }) => pattern.test(lower))?.key ?? null;
}
