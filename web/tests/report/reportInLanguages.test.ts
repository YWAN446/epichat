import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowWords } from "@/lib/client/diagram";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import type { Locale } from "@/lib/i18n/locales";
import { NOTED, composeReport, scenarioTitle, type ComposeInput } from "@/lib/report/compose";
import { languageOf, narrativeBlocks, type ReportBlock, type ReportDocument, type SectionId } from "@/lib/report/document";
import type { Diagnostic } from "@/lib/sim/client";
import { emptyScenario } from "@/lib/tools/types";
import { englishOf, keptAsEnglish, showsText } from "../helpers/i18n";
import { params } from "../tools/helpers";
import { FIXTURE, namedBranches } from "./fixture";

const NOW = new Date("2026-10-09T15:00:00Z");
const OTHERS = ["es", "fr", "zh"] as const;
const BRANCHES = namedBranches();

/** Every section of a report, in reader order: the words of each follow the report's language (multi-language stage 4, Tasks 2 and 3), but the assistant's own. */
const SECTIONS = Object.keys(en.report.sections) as SectionId[];

const CITATION = "a citation stays as it was written";
const SOURCE = "the name of a data source stays English (sourceOfCitation)";
const STARSIM = "Starsim's statement of a rate or duration stays English";
const REPAIR = "a repair's error and its field names stay English, as the service wrote them";

/**
 * The texts a report in another language keeps in English, as the plan decides, each exact and with why: what the inputs of
 * everyBranch() (tests/report/fixture.ts) hold of them. The assistant's own words are kept too, as the input gives them
 * (narrativeOf), and Starsim's own names of the states and arrows the catalogue has no words for (starsimNamesOf).
 */
const KEPT: Record<string, string> = {
  "UN WPP 2024, Kenya (KEN), 2024. https://population.un.org/dataportal/": CITATION,
  "WHO/UNICEF estimates, KEN, 2024": CITATION,
  "WHO GHO, KEN, 2023. https://www.who.int/data/gho": CITATION,
  "WB WDI, KEN, 2021": CITATION,
  "Kenya National Bureau of Statistics, 2019 census": CITATION,
  "The basic reproduction number (R0) of measles: a systematic review (2017). https://pubmed.ncbi.nlm.nih.gov/28757186/": CITATION,
  "A serosurvey of measles in Nairobi (2022). https://example.org/survey": CITATION,
  "Nipah virus outbreaks in Kerala: a review (2023). https://example.org/nipah-review": CITATION,
  "UN World Population Prospects": SOURCE,
  "WHO/UNICEF immunization estimates": SOURCE,
  "CDC National Immunization Survey": SOURCE,
  "WHO Global Health Observatory": SOURCE,
  "World Bank Data360": SOURCE,
  "43.97 per year × I": STARSIM,
  "11 days": STARSIM,
  "8 days, p = 0.985": STARSIM,
  "8 days, p = 0.015": STARSIM,
  "5.3 per 1,000 a year": STARSIM,
  "2 days": STARSIM,
  "The transmission rate was too high for the network.": REPAIR,
  "Starsim stopped: the run took too long.": REPAIR,
  "disease.beta: 60 → 43.97; network.n_contacts: 40 → 20": REPAIR,
  // the EpiChat that wrote the report, beside its name as a version is: the web app, not the Streamlit app
  web: "the name of EpiChat's build, beside its name in the appendix, as a version number is: no word to translate",
  // a disease the database does not know is named by its key, as the conversation named it
  Nipah: "a disease's name the database does not know, as the conversation gave it",
};

/** The texts a language writes as English does, beside those of its catalogue's entries kept as in English (SAME_AS_ENGLISH), each with why. */
const SAME_IN: Partial<Record<Locale, Record<string, string>>> = {
  es: {
    // an area's population, its own name and its source's own title in brackets (quantities.population.inBrackets): no word of EpiChat's
    "10,000,000, Lombardy (ISTAT, population on 1 January 2024)": "an area's population, its name and the title of its source, which stays as written",
  },
  fr: {
    "10,000,000, Lombardy (ISTAT, population on 1 January 2024)": "an area's population, its name and the title of its source, which stays as written",
    "2.5 (approx.)": "\"approx.\" is also the French abbreviation of \"approximativement\", as in parameters.rows.r0",
    "14 (approx.)": "\"approx.\" is also the French abbreviation of \"approximativement\", as in parameters.rows.r0",
  },
};

/**
 * Parts of a text that stay as written inside a sentence of the language, each with why: the English search reads the text
 * without them.
 */
const KEPT_PARTS: Record<string, string> = {
  "ISTAT, population on 1 January 2024": "the title of the source of an area's population, which stays as written (lib/tools/population.ts)",
};
const withoutKeptParts = (text: string): string => Object.keys(KEPT_PARTS).reduce((rest, part) => rest.replaceAll(part, " "), text);

/**
 * The English kept in a translated report beyond KEPT, by input of everyBranch(), each with why. Every other English text of
 * the catalogue is a defect.
 */
const KEPT_IN: Record<string, string[]> = {
  // the check's evidence does not say that the seeding reached no one, so its words in the catalogue are those of the other
  // title ("the outbreak died out early"): the service's title is kept, in English, in a note wholly English
  warnings: ["Warning on Run 1: the seeding infected nobody."],
};

/** The fields of a block that are the code's, never read: its kind, a figure's id ("calibration-deaths"), where a label of the drawing sits ("middle"). */
const CODE_FIELDS = new Set(["kind", "id", "anchor"]);
/** Every string a value holds that a reader sees. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  return value && typeof value === "object" ? Object.entries(value).flatMap(([key, v]) => (CODE_FIELDS.has(key) ? [] : textsOf(v))) : [];
}
/** The numbers a text writes, as it writes them: 12,345.6, 7, 2026; not the 0 of a name such as R0, which another language writes R₀. */
const numbersOf = (texts: string[]): string[] => [...new Set(texts.flatMap((text) => text.match(/(?<![A-Za-z\d])\d+(?:[.,]\d+)*/g) ?? []))];
const blocksOf = (doc: ReportDocument, id: SectionId): ReportBlock[] => doc.sections.find((section) => section.id === id)!.blocks;
/** The title and the subtitle without the disease's name, which is the language's own, with or without its number ("COVID-19", "新冠病毒感染"). */
const headOf = (t: Catalogue, doc: ReportDocument): string[] => [Object.values(t.names.diseases).reduce((title, name) => title.replaceAll(name, " "), doc.title), doc.subtitle];
/** A block's kind, with a figure's id. */
const shapeOf = (block: ReportBlock): string => (block.kind === "figure" || block.kind === "diagram" ? `${block.kind} ${block.id}` : block.kind);
/** What a reader sees of a document: its title, its subtitle, each heading and each block. */
const documentTexts = (doc: ReportDocument): string[] => [doc.title, doc.subtitle, ...doc.sections.flatMap((section) => [section.heading, ...textsOf(section.blocks)])];

/**
 * The texts of two documents at the same places, each English text beside the translated one: the title, the subtitle, each
 * heading and each block's texts. A field English has not (the headers of a table of settings, `columns`) is left out.
 */
function pairsOf(english: unknown, ours: unknown, out: [string, string][] = []): [string, string][] {
  if (typeof english === "string") out.push([english, typeof ours === "string" ? ours : `(no text: ${JSON.stringify(ours)})`]);
  else if (Array.isArray(english)) english.forEach((value, i) => pairsOf(value, Array.isArray(ours) ? ours[i] : undefined, out));
  else if (english && typeof english === "object") {
    for (const [key, value] of Object.entries(english)) if (!CODE_FIELDS.has(key)) pairsOf(value, (ours as Record<string, unknown> | undefined)?.[key], out);
  }
  return out;
}

/** The assistant's own words, as the input gives them: its title, its four sections and its decisions, or the recap in their place. */
function narrativeOf(input: ComposeInput): string[] {
  const n = input.narrative;
  return [...(n.title ? [n.title.trim()] : []), ...[n.summary, n.meaning, n.limitations, n.next_steps].flatMap((text) => textsOf(narrativeBlocks(text))), ...(n.decisions ?? []), ...input.recap];
}

/** Starsim's own names of the states and arrows of a run's diagram that the catalogue has no words for: they stay as Starsim names them (lib/client/diagram.ts). */
const starsimNamesOf = (t: Catalogue, input: ComposeInput): string[] =>
  input.runs.flatMap((run) => run.stats.diagram?.flows ?? []).flatMap((flow) => {
    const words = flowWords(t, flow);
    return [...(words.starsim.name ? [words.name] : []), ...(words.starsim.from ? [words.from] : []), ...(words.starsim.to ? [words.to] : [])];
  });

/** A text the same in every language by nature: a name in SHARED, a code (SIR, S12, KEN), a web address. A number has no letter, so no check sees it. */
const byNature = (text: string): boolean => SHARED.includes(text) || /^[A-Z][A-Z0-9]*$/.test(text) || /^https?:\/\/\S+$/.test(text);

/** Every English text a report of this input may keep in `locale`, with those the same by nature. */
function keptFor(locale: Locale, name: string, input: ComposeInput): (text: string) => boolean {
  const t = catalogueFor(locale);
  const kept = new Set([...Object.keys(KEPT), ...Object.keys(SAME_IN[locale] ?? {}), ...(KEPT_IN[name] ?? []), ...narrativeOf(input), ...starsimNamesOf(t, input), ...keptAsEnglish(locale)]);
  return (text) => kept.has(text) || byNature(text);
}

describe.each(OTHERS)("a report in %s, for every input of everyBranch()", (locale) => {
  const t = catalogueFor(locale);
  const english = englishOf(locale, en);

  it.each(BRANCHES)("%s: the same sections and blocks in the same order, each with every number of the English one", (_name, input) => {
    const theirs = composeReport(input, NOW, en);
    const ours = composeReport(input, NOW, t);
    expect(ours.sections.map((section) => section.id)).toEqual(SECTIONS);
    expect(theirs.sections.map((section) => section.id)).toEqual(SECTIONS);
    expect(numbersOf(headOf(t, ours))).toEqual(expect.arrayContaining(numbersOf(headOf(en, theirs))));
    for (const id of SECTIONS) {
      expect(blocksOf(ours, id).map(shapeOf), id).toEqual(blocksOf(theirs, id).map(shapeOf));
      blocksOf(theirs, id).forEach((block, k) => {
        const written = numbersOf(textsOf(blocksOf(ours, id)[k]));
        expect(numbersOf(textsOf(block)).filter((n) => !written.includes(n)), `${id}, block ${k + 1}: ${JSON.stringify(textsOf(blocksOf(ours, id)[k]))}`).toEqual([]);
      });
    }
  });

  it.each(BRANCHES)("%s: no English sentence of the catalogue, but those the plan keeps", (name, input) => {
    const ours = composeReport(input, NOW, t);
    const kept = keptFor(locale, name, input);
    const texts = documentTexts(ours);
    for (const text of KEPT_IN[name] ?? []) expect(texts, text).toContain(text);
    const found = texts.filter((text) => !kept(text)).flatMap((text) => english.filter((words) => showsText(withoutKeptParts(text), words)).map((words) => `"${words}" in "${text}"`));
    expect(found).toEqual([]);
  });

  // the check above leaves out words of three letters or fewer ("Day", "Run 1"); this one compares each text with the English at its place
  it.each(BRANCHES)("%s: each text with a letter differs from the English one at its place, but those kept and those the same by nature", (name, input) => {
    const theirs = composeReport(input, NOW, en);
    const ours = composeReport(input, NOW, t);
    const kept = keptFor(locale, name, input);
    const pairs = pairsOf({ title: theirs.title, subtitle: theirs.subtitle, sections: theirs.sections }, { title: ours.title, subtitle: ours.subtitle, sections: ours.sections });
    expect(pairs.length).toBe(documentTexts(theirs).length);
    expect(pairs.filter(([theirText, ourText]) => /\p{L}/u.test(ourText) && ourText === theirText && !kept(ourText)).map(([text]) => text)).toEqual([]);
  });

  it.each(BRANCHES)("%s: says its language, and names the two columns of each table of settings in it", (_name, input) => {
    const ours = composeReport(input, NOW, t);
    expect(ours.language).toBe(locale);
    expect(languageOf(ours)).toBe(locale);
    const tables = ours.sections.flatMap((section) => section.blocks.filter((block) => block.kind === "keyValues"));
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) expect(table).toMatchObject({ columns: [t.report.renderers.setting, t.report.renderers.value] });
    expect(ours.sections.map((section) => section.heading)).toEqual(SECTIONS.map((id) => t.report.sections[id]));
  });
});

describe("a report in English", () => {
  it.each(BRANCHES)("%s: says it is English, and its tables of settings name no columns, as before", (_name, input) => {
    const doc = composeReport(input, NOW, en);
    expect(doc.language).toBe("en");
    for (const block of doc.sections.flatMap((section) => section.blocks)) if (block.kind === "keyValues") expect(block).not.toHaveProperty("columns");
  });
});

describe("the language of a stored document", () => {
  it("is its own when it names one of the four, and English when it names none or another", () => {
    expect([languageOf({ language: "es" }), languageOf({ language: "fr" }), languageOf({ language: "zh" }), languageOf({ language: "en" })]).toEqual(["es", "fr", "zh", "en"]);
    expect([languageOf({}), languageOf({ language: "de" }), languageOf({ language: "" }), languageOf({ language: "zh-Hans" })]).toEqual(["en", "en", "en", "en"]);
  });
});

describe("a report's title made from the scenario", () => {
  const withParams = params({ n_agents: 10000, sim_dur_years: 1, country: "KEN" });
  const library = params({ schema_version: 2, disease: { library: "covid", r0_target: 2.5 }, demographics: { country: "ITA" }, run: { n_agents: 20000, sim_dur_years: 0.5 } });
  const area = { name: "Example County", population: 2_000_000, countryIso3: "KEN", source: { kind: "user" as const } };
  // each shape: with and without a place (a country, an area of one, an area alone) and with and without the model and the length
  const SHAPES = [
    { ...emptyScenario(), disease: "measles" },
    { ...emptyScenario(), disease: "measles", countryIso3: "KEN" },
    { ...emptyScenario(), disease: "measles", countryIso3: "KEN", area },
    { ...emptyScenario(), disease: null, area: { ...area, countryIso3: null } },
    { ...emptyScenario(), disease: "measles", params: withParams },
    { ...emptyScenario(), disease: "measles", countryIso3: "KEN", params: withParams },
    { ...emptyScenario(), disease: "covid19", params: library },
    { ...emptyScenario(), disease: "covid19", countryIso3: "ITA", params: library },
  ];
  const titles = (t: Catalogue) => SHAPES.map((scenario) => composeReport({ ...FIXTURE, scenario, runs: [], literature: null, narrative: { ...FIXTURE.narrative, title: undefined } }, NOW, t).title);

  it("writes in English what it always wrote", () => {
    expect(titles(en)).toEqual([
      "Measles",
      "Measles in Kenya",
      "Measles in Example County, Kenya",
      "Epidemic in Example County",
      "Measles, SIR model, 1 year",
      "Measles in Kenya, SIR model, 1 year",
      "COVID-19, Starsim library model, 182 days",
      "COVID-19 in Italy, Starsim library model, 182 days",
    ]);
    expect(scenarioTitle(en, SHAPES[5], "Measles")).toBe("Measles in Kenya, SIR model, 1 year");
  });

  it.each(OTHERS)("in %s, names the disease, the place and the length in the language", (locale) => {
    const t = catalogueFor(locale);
    const ours = titles(t);
    expect(ours[0]).toBe(t.names.diseases.measles);
    expect(ours[1]).toBe(t.report.title.in(t.names.diseases.measles, t.names.countries.KEN));
    expect(ours[2]).toBe(t.report.title.in(t.names.diseases.measles, t.quantities.population.areaIn("Example County", t.names.countries.KEN)));
    expect(ours[3]).toBe(t.report.title.in(t.report.title.unnamed, "Example County"));
    expect(ours[4]).toBe(t.report.title.model(t.names.diseases.measles, "SIR", t.quantities.units.years(1)));
    expect(ours[5]).toBe(t.report.title.modelIn(t.names.diseases.measles, t.names.countries.KEN, "SIR", t.quantities.units.years(1)));
    expect(ours[6]).toBe(t.report.title.library(t.names.diseases.covid19, t.quantities.units.days(182)));
    expect(ours[7]).toBe(t.report.title.libraryIn(t.names.diseases.covid19, t.names.countries.ITA, t.quantities.units.days(182)));
    const english = titles(en);
    ours.slice(1).forEach((title, k) => expect(title).not.toBe(english[k + 1]));
  });
});

describe("a run's checks in a report", () => {
  const source = readFileSync("../epichat/sim/diagnostics.py", "utf8").replace(/\r\n/g, "\n");
  /** Each check the service gives as a warning, with the titles its code writes as plain strings (one, or two for a title that depends on the run). */
  const WARNINGS = [...source.matchAll(/Diagnostic\("([a-z_]+)", "warning", ((?:"[^"]*"|f"[^"]*"|[^,"])*),/g)].map(([, id, title]) => ({ id, titles: [...title.matchAll(/(?<!f)"([^"]*)"/g)].map((match) => match[1]) }));
  const checks = en.report.checks as Record<string, string | Record<string, string>>;
  const lowered = (title: string) => `${title.charAt(0).toLowerCase()}${title.slice(1)}`;

  it("has words in the catalogue for each check the service gives as a warning, but those that have a note of their own (NOTED)", () => {
    expect(WARNINGS.map(({ id }) => id).sort()).toEqual(["cfr_out_of_range", "early_fadeout", "instant_peak", "most_died_out", "sub_person_rebound", "unfinished"]);
    expect(WARNINGS.filter(({ id }) => !Object.hasOwn(checks, id) && !NOTED.includes(id)).map(({ id }) => id)).toEqual([]);
    // and none for a check the service does not give as a warning, or one with a note of its own
    expect(Object.keys(checks).filter((id) => NOTED.includes(id) || !WARNINGS.some((w) => w.id === id))).toEqual([]);
  });

  it("writes, in English, each title the service writes, as the middle of the note: the title with a small first letter", () => {
    for (const { id, titles } of WARNINGS.filter(({ id }) => !NOTED.includes(id))) {
      const words = checks[id];
      const forms = typeof words === "string" ? [words] : Object.values(words);
      expect(titles.map(lowered).sort(), id).toEqual([...forms].sort());
    }
  });

  /** The note a report writes on a run of FIXTURE's with this check. */
  const noteOn = (t: Catalogue, check: Pick<Diagnostic, "id" | "title" | "evidence">) => {
    const run = { ...FIXTURE.runs[0], diagnostics: [{ ...check, severity: "warning" as const, levers: [] }] };
    return composeReport({ ...FIXTURE, runs: [run] }, NOW, t).sections.find((s) => s.id === "results")!.blocks.flatMap((b) => (b.kind === "note" ? [b.text] : []));
  };

  it.each(OTHERS)("in %s, words the check in the language when the service's title is the one the catalogue knows", (locale) => {
    const t = catalogueFor(locale);
    const cfr = { id: "cfr_out_of_range", title: "The case fatality ratio is outside the literature range", evidence: {} };
    expect(noteOn(t, cfr)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.cfr_out_of_range)]);
    // the two titles of an early fade-out, chosen by the evidence as the service chooses them
    const nobody = { id: "early_fadeout", title: "The seeding infected nobody", evidence: { seeds: 0, total_infected: 0 } };
    expect(noteOn(t, nobody)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.early_fadeout.nobody)]);
    const died = { id: "early_fadeout", title: "The outbreak died out early", evidence: { seeds: 10, total_infected: 14 } };
    expect(noteOn(t, died)).toEqual([t.report.results.warningOn(t.common.run(1), t.report.checks.early_fadeout.diedOut)]);
  });

  it.each(OTHERS)("in %s, keeps the whole note in English, with the service's title, for a check the catalogue does not know or whose title has changed", (locale) => {
    const t = catalogueFor(locale);
    expect(noteOn(t, { id: "new_check", title: "Something new happened", evidence: {} })).toEqual(["Warning on Run 1: something new happened."]);
    expect(noteOn(t, { id: "cfr_out_of_range", title: "The case fatality ratio is above the literature range", evidence: {} })).toEqual(["Warning on Run 1: the case fatality ratio is above the literature range."]);
    // the evidence says the seeding reached people, but the title says it did not: the service's rule has moved on
    expect(noteOn(t, { id: "early_fadeout", title: "The seeding infected nobody", evidence: { seeds: 10, total_infected: 14 } })).toEqual(["Warning on Run 1: the seeding infected nobody."]);
  });

  it("writes in English what it always wrote, whether the catalogue knows the check or not", () => {
    expect(noteOn(en, { id: "new_check", title: "Something new happened", evidence: {} })).toEqual(["Warning on Run 1: something new happened."]);
    expect(noteOn(en, { id: "cfr_out_of_range", title: "The case fatality ratio is outside the literature range", evidence: {} })).toEqual(["Warning on Run 1: the case fatality ratio is outside the literature range."]);
  });
});

describe("the language's list", () => {
  it.each<[Locale, string[]]>([
    ["en", ["Run 1", "Run 1 and Run 2", "Run 1, Run 2 and Run 3"]],
    ["es", ["Simulación 1", "Simulación 1 y Simulación 2", "Simulación 1, Simulación 2 y Simulación 3"]],
    ["fr", ["Simulation 1", "Simulation 1 et Simulation 2", "Simulation 1, Simulation 2 et Simulation 3"]],
    ["zh", ["第 1 次运行", "第 1 次运行和第 2 次运行", "第 1 次运行、第 2 次运行和第 3 次运行"]],
  ])("joins whole items in %s: a, b and c", (locale, lists) => {
    const t = catalogueFor(locale);
    const runs = [1, 2, 3].map(t.common.run);
    expect([1, 2, 3].map((n) => t.report.list(runs.slice(0, n)))).toEqual(lists);
  });
});

describe("the French change in percentage points", () => {
  it("takes the singular below 2 and the plural from 2, read from the signed share as the report writes it", () => {
    const points = catalogueFor("fr").report.results.difference.points;
    // signedShare (lib/report/compose.ts): a sign, a minus sign U+2212 below zero, one decimal, no thousands separator
    expect([["+12", "+0.1"], ["+120", "+1.0"], ["+180", "+1.5"], ["+240", "+2.0"], ["\u22121,800", "\u221215.0"], ["+399", "+39900.0"]].map(([change, share]) => points(change, share))).toEqual([
      "+12 (+0.1 point de pourcentage du taux d'attaque)",
      "+120 (+1.0 point de pourcentage du taux d'attaque)",
      "+180 (+1.5 point de pourcentage du taux d'attaque)",
      "+240 (+2.0 points de pourcentage du taux d'attaque)",
      "\u22121,800 (\u221215.0 points de pourcentage du taux d'attaque)",
      "+399 (+39900.0 points de pourcentage du taux d'attaque)",
    ]);
  });
});
