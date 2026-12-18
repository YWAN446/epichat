import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EnTexts } from "@/components/i18n/EnTexts";
import { EsTexts } from "@/components/i18n/EsTexts";
import { FrTexts } from "@/components/i18n/FrTexts";
import { ZhTexts } from "@/components/i18n/ZhTexts";
import { SHARED, catalogueFor } from "@/lib/i18n/catalogue";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { EXAMPLES } from "@/lib/i18n/examples";
import { MARK_OPEN } from "@/lib/i18n/marks";

// The providers themselves, not Texts: Texts loads the other languages with next/dynamic, which renders only in a stream.
const PROVIDERS: Record<Locale, ComponentType<{ children: ReactNode }>> = { en: EnTexts, es: EsTexts, fr: FrTexts, zh: ZhTexts };

/** `node` inside that language's provider, as the layout gives it. */
export function inLanguage(locale: Locale): (node: ReactNode) => ReactNode {
  return function inProvider(node: ReactNode): ReactNode {
    return createElement(PROVIDERS[locale], null, node);
  };
}

/** Static markup of `node` inside that language's provider, as the layout gives it. */
export function renderIn(locale: Locale, node: ReactNode): string {
  return renderToStaticMarkup(createElement(PROVIDERS[locale], null, node));
}

/** The countries and areas whose name in `locale` (the Unicode list's) is written as the UN's English name: Malawi, Kenya in French. */
const countriesAsInEnglish = (locale: Locale): string[] =>
  Object.entries(catalogueFor(locale).names.countries)
    .filter(([iso3, name]) => name === en.names.countries[iso3])
    .map(([iso3]) => `names.countries.${iso3}`);

/**
 * Entries a language may write exactly as in English, besides the shared names (SHARED): by language, by key, each with
 * its reason. A translation that equals its English anywhere else fails the catalogue test.
 */
export const SAME_AS_ENGLISH: Partial<Record<Locale, readonly string[]>> = {
  es: [
    "sidebar.account.tutorial", // "Tutorial" is also the Spanish word, the one the Real Academia gives for a guide to a program
    "tutorial.name", // the same word, as the name of the tutorial's card
    "activity.seconds", // "42 s": s is the symbol of the second in Spanish too
    "activity.minutes", // "1.8 min": min is the symbol of the minute in Spanish too
    "quantities.names", // names joined by a comma and a space, as in English
    "quantities.phrases", // phrases joined by a comma and a space, as in English
    "quantities.population.inBrackets", // "2,000,000, Example County, Kenya (you set it)": a number, a place and a source in brackets, no word of its own
    "notes.sentences", // the sentences of a warning joined by a space, as in English
    "parameters.values.perGroup", // "niños ×1.5": an age group and its value side by side, no word of its own
    "parameters.values.parts", // the parts of a line that are lists of their own, joined by a semicolon and a space, as in English
    "parameters.values.no", // "no" is also the Spanish word
    "parameters.libraryByAge", // "0-4: 7": an age group, a colon and its value, no word of its own
    "parameters.inUnit", // "0-4: 7, 5-14: 7.1 (días)": values and their unit in brackets, no word of its own
    "data.vaccines.bcg", // "BCG": the vaccine's name in Spanish too
    "data.vaccines.dtp3", // "DTP3": the indicator's name in Spanish too, as the PAHO writes it
    "data.vaccines.hib3", // "Hib3": the indicator's name in Spanish too
    "data.inLayer", // "reducción de contactos (escuela)": an intervention and its setting in brackets, no word of its own
    "data.references.withRange", // "10 días (7–21 días)": an estimate and its range in brackets, no word of its own
    "data.references.withMetric", // "CFR 10 %": what a study measured, as it names it, and its estimate, no word of its own
    "charts.views.hospital", // "Hospital" is also the Spanish word, a view's short name
    "charts.readout", // "Infectados actualmente: 1.2k": a line's name and its value after a colon, no word of its own
    "charts.compare.figure", // "Infectados actualmente: Simulación 1, Simulación 2": a view and its lines after a colon, no word of its own
    "charts.diagram.transition", // "pérdida de inmunidad (Recuperados → Susceptibles): 200 days": an arrow, its states in brackets and its rate after a colon, no word of its own
    "results.fit.sentence", // "… ajustado a 12 semanas de casos notificados.": what was fitted and a full stop, no word of its own
    "results.fit.r0", // "R₀ 1.81": the symbol and its value, no word of its own
    "quantities.population.areaIn", // "Example County, Kenia": an area and its country, no word of its own
    "suggestions.counts.line", // "cases: 12, 30, 75": a column's name and its values after a colon, no word of its own
    "names.diseases.hepatitis_a", // "Hepatitis A" is also the Spanish name
    "names.diseases.dengue", // "Dengue" is also the Spanish name
    "names.diseases.tuberculosis", // "Tuberculosis" is also the Spanish name
    "names.diseases.mpox", // "Mpox": the name WHO gives in Spanish too
    "report.results.withRange", // "Día 42 (38 a 47)": a report's number and its range in brackets, no word of its own
    "report.results.posterior", // "Simulación 1: los paréntesis …": a run's name and a sentence after a colon, no word of its own
    "report.results.rt.level", // "Rt = 1": the figure's dashed level, a symbol and its value, no word of its own
    "report.modelled.ofRun", // "Simulación 1: 500,000 personas": a run's name and its value after a colon, no word of its own
    "report.modelled.calibrated", // "R₀ 1.81 ajustado a … (Simulación 2)": a fit and its run in brackets, no word of its own
    "report.appendix.version", // "4.0.0 (Simulación 1)": a version and its runs in brackets, no word of its own
    "report.appendix.repairs.columns.error", // "Error" is also the Spanish word
    ...countriesAsInEnglish("es"), // the Unicode list's Spanish name, as it is (scripts/countryNames.mjs)
  ],
  fr: [
    "header.conversations", // "Conversations" is also the French word, the one fr.ts uses for a person's chats throughout
    "chat.composer.label", // "Message" is also the French word for what the box holds
    "activity.tools.run_simulation", // "Simulation" is also the French word, the one fr.ts uses for a run throughout
    "quantities.names", // names joined by a comma and a space, as in English
    "quantities.phrases", // phrases joined by a comma and a space, as in English
    "quantities.population.inBrackets", // "2,000,000, Example County, Kenya (you set it)": a number, a place and a source in brackets, no word of its own
    "notes.sentences", // the sentences of a warning joined by a space, as in English
    "interventions.spans.names.vaccine", // "vaccination" is also the French word, the one the glossary gives
    "parameters.values.perGroup", // "enfants ×1.5": an age group and its value side by side, no word of its own
    "parameters.inUnit", // "0-4 : 7, 5-14 : 7.1 (jours)": values and their unit in brackets, no word of its own
    "parameters.groups.interventions.title", // "Interventions" is also the French word, the one the glossary gives
    "parameters.scenario.interventions", // the same word, as the Scenario section's row
    "parameters.scenario.population", // "Population" is also the French word, the one the glossary gives
    "parameters.populationView.source", // "Source" is also the French word, the one the glossary gives
    "parameters.runPopulation", // "population" is also the French word, the one the glossary gives
    "parameters.rows.r0", // "R₀ (approx.)": "approx." is also the French abbreviation of "approximativement"
    "parameters.scenario.r0", // the same, as the Scenario section's row
    "data.fields.calibration", // "Calibration" is also the French word, the one the glossary gives
    "data.vaccines.bcg", // "BCG": the vaccine's name in French too
    "data.vaccines.hib3", // "Hib3": the indicator's name in French too
    "data.references.consensus", // "source" is also the French word, the one the glossary gives
    "data.references.sourceTypes.surveillance", // "surveillance" is also the French word for a study of reported cases
    "data.inLayer", // "réduction des contacts (école)": an intervention and its setting in brackets, no word of its own
    "data.references.withRange", // "10 jours (7–21 jours)": an estimate and its range in brackets, no word of its own
    "data.references.withMetric", // "CFR 10 %": what a study measured, as it names it, and its estimate, no word of its own
    "charts.views.incidence", // "Incidence" is also the French word, the one the glossary gives
    "charts.byAge.columns.infections", // "Infections" is also the French word, the one fr.ts uses throughout
    "charts.diagram.flows.infection", // "infection" is also the French word, the name of the arrow out of the susceptible
    "charts.card.interventions", // "interventions" is also the French word, the one the glossary gives
    "results.fit.sentence", // "… ajusté sur 12 semaines de cas déclarés.": what was fitted and a full stop, no word of its own
    "results.fit.r0", // "R₀ 1.81": the symbol and its value, no word of its own
    "quantities.population.areaIn", // "Example County, Kenya": an area and its country, no word of its own
    "names.diseases.dengue", // "Dengue" is also the French name
    "names.diseases.mpox", // "Mpox": the name WHO gives in French too
    "report.results.withRange", // "Jour 42 (38 à 47)": a report's number and its range in brackets, no word of its own
    "report.results.difference.columns.infections", // "Infections" is also the French word, the one fr.ts uses throughout
    "report.results.rt.level", // "Rt = 1": the figure's dashed level, a symbol and its value, no word of its own
    "report.modelled.approx", // "2.5 (approx.)": "approx." is also the French abbreviation of "approximativement", as parameters.rows.r0 writes it
    "report.modelled.calibrated", // "R₀ 1.81 ajusté sur … (Simulation 2)": a fit and its run in brackets, no word of its own
    "report.modelled.sources.columns.source", // "Source" is also the French word, the one the glossary gives
    "report.structure.columns.transition", // "Transition" is also the French word for a passage from one state to another
    "report.appendix.version", // "4.0.0 (Simulation 1)": a version and its runs in brackets, no word of its own
    ...countriesAsInEnglish("fr"), // the Unicode list's French name, as it is (scripts/countryNames.mjs)
  ],
  zh: [
    "quantities.units.percentage", // "15%": Chinese writes the percent sign after the number with no space, as English does
    "parameters.values.perGroup", // "儿童 ×1.5": an age group and its value side by side, no word of its own
    "data.references.withMetric", // "CFR 10%": what a study measured, as it names it, and its estimate, no word of its own
    "charts.byAge.share", // "97.4%": Chinese writes the percent sign after the number with no space, as English does
    "charts.card.withCoverage", // "疫苗接种 80%": a measure and its coverage side by side, no word of its own
    "results.fit.r0", // "R₀ 1.81": the symbol and its value, no word of its own
    "suggestions.counts.line", // "cases: 12, 30, 75": a column's name and its values after a colon, as the file's own name stands, no word of its own
    "report.results.rt.level", // "Rt = 1": the figure's dashed level, a symbol and its value, no word of its own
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

const CLIMB_DAYS = "the days of the climb to the peak, bare as English writes them today: in 12345 days";
const DELAY_DAYS = "a measure's delay in days, bare as English writes it today: starts 12345 days after";
const INFECTIOUS_DAYS = "the mean infectious period in days, bare as English writes it today: is 12345 days on average";
const ROUNDED_R0 = "an R0 rounded to two decimals, bare as English writes it today: R0 moved from 12345 to 9.6";
const START_DAY = "the start day a fit's search found, a day of the run named by its number, bare as English writes it today: so day 12345 may be a few days off";

/**
 * Numbers an entry writes bare, as English does today: a run, a day, a version, a year. Every other number is written
 * with commaInt or fmtValue (12,345). Each with its reason; a number here that is written 12,345 fails the catalogue test.
 */
export const BARE_NUMBERS: ByPlace<string> = {
  "common.run": { 0: "a run is named by its number: Run 12345, as the Runs section and the report write it" },
  "chat.attach.raggedLine": { 0: "a line of a file is named by its number, as an editor shows it: Line 2 of raw.csv" },
  "chat.attach.tooManyRows": { 1: "the rows of a file over the limit, bare as English writes them today: daily.csv has 1095 rows" },
  "chat.attach.unnamedPictureTooManyRows": { 0: "the rows of a picture over the limit, bare as English writes them today: picture has 1095 rows" },
  "chat.attach.countsTooLong": {
    0: "the length of the message, bare as English writes it today: 6004 characters long",
    1: "the longest message, bare as English writes it today: a message holds 6000",
  },
  "activity.summary.wroteVersion": { 0: "a report's version is named by its number, as the report writes it: version 12345" },
  "report.subtitle": { 0: "a report's version is named by its number, as the report writes it: version 12345" },
  "dashboard.report.facts": {
    0: "a report's version is named by its number, as the report writes it: Version 12345",
    2: "the report's words, bare as English writes them today: about 1500 words of narrative",
  },
  "dashboard.report.factsInCharacters": { 0: "a report's version is named by its number, as the report writes it: Version 12345" },
  "dashboard.report.ready": { 2: "a report's version is named by its number, as the report writes it: version 12345" },
  "interventions.spans.days": {
    1: "a day of the run on a chart's shaded stretch, bare as English writes it today: days 12345 to 182",
    2: "a day of the run on a chart's shaded stretch, bare as English writes it today: days 50 to 12345",
  },
  "interventions.spans.day": { 1: "a day of the run on a chart's shaded stretch, bare as English writes it today: day 12345" },
  "parameters.calibration.countsFrom": { 3: "the day of the run the counts start on, bare as English writes it today: from day 12345" },
  "data.calibration.fromDay": { 0: "the day of the run the counts start on, bare as English writes it today: from day 12345" },
  "charts.day": { 0: "the day of the run under the pointer, bare as English writes it today: Day 12345" },
  "charts.ageGroup": { 0: "an age group named by its place among the groups, bare as English writes it today: Age group 12345" },
  "charts.ageGroups": {
    0: "an age group named by its place among the groups, bare as English writes it today: Age groups 12345 to 6",
    1: "an age group named by its place among the groups, bare as English writes it today: Age groups 1 to 12345",
  },
  "charts.replicate": { 0: "a replicate named by its place among the run's, bare as a run is: Run 12345 in the replicates view" },
  "charts.rt.run": { 0: "a run is named by its number: Run 12345, as the Runs section writes it" },
  "charts.rt.runBecause": { 0: "a run is named by its number: Run 12345, as the Runs section writes it" },
  "charts.compare.against": { 0: "a run is named by its number: Run 12345", 1: "the baseline is a run, named by its number: Run 12345" },
  "charts.compare.measureOfRun": { 0: "a run is named by its number: Run 12345" },
  "charts.compare.averted": { 0: "a run is named by its number: Run 12345", 1: "the baseline is a run, named by its number: Run 12345" },
  "charts.compare.avertedShare": { 0: "a run is named by its number: Run 12345", 1: "the baseline is a run, named by its number: Run 12345" },
  "charts.compare.more": { 0: "a run is named by its number: Run 12345", 1: "the baseline is a run, named by its number: Run 12345" },
  "charts.compare.moreShare": { 0: "a run is named by its number: Run 12345", 1: "the baseline is a run, named by its number: Run 12345" },
  "results.onDay": { 0: "the day of a peak in hospital, bare as English writes it today: day 12345" },
  "results.fit.also.start": { 0: "the day of the run the counts start on, bare as English writes it today: counts starting on day 12345" },
  "suggestions.options.campaign": { 1: "a day of the run, bare as the service writes it in its option: from day 12345", 2: "a day of the run, bare as the service writes it in its option: to day 12345" },
  "suggestions.options.closeSchools": { 0: "a day of the run, bare as the service writes it in its option: from day 12345" },
  "suggestions.options.cutContacts": { 1: "a day of the run, bare as the service writes it in its option: from day 12345" },
  "suggestions.options.cutCommunityContacts": { 1: "a day of the run, bare as the service writes it in its option: from day 12345" },
  "suggestions.options.masks": { 1: "a day of the run, bare as the service writes it in its option: from day 12345" },
  "suggestions.reference.use": { 1: "an estimate is named by its number in the reference list, bare as English writes it today: reference 12345" },
  "suggestions.reference.useWithoutDisease": { 0: "an estimate is named by its number in the reference list, bare as English writes it today: reference 12345" },
  "suggestions.counts.column": { 0: "a column is named by its place in the table, bare as English writes it today: column 12345" },
  "notes.turn.climb.week": { 2: CLIMB_DAYS },
  "notes.turn.climb.perDays": { 3: CLIMB_DAYS },
  "notes.turn.climb.addedUp": { 4: CLIMB_DAYS },
  "notes.late.treatment": { 0: DELAY_DAYS, 1: INFECTIOUS_DAYS },
  "notes.late.isolation": { 0: DELAY_DAYS, 1: INFECTIOUS_DAYS },
  "notes.keptBeta.reference": { 0: ROUNDED_R0, 1: ROUNDED_R0 },
  "notes.keptBeta.web": { 0: ROUNDED_R0, 1: ROUNDED_R0 },
  "notes.fit.startSearchCut.counted": { 1: START_DAY },
  "notes.fit.startSearchCut.uncounted": { 0: START_DAY },
  "tutorial.band.step": { 0: "a step of the tutorial is named by its number, as a run is: Step 12345 of 10" },
};

/**
 * Numbers an entry writes twice, each with its reason: every other number is written once. One written once for every
 * example fails the catalogue test.
 */
export const WRITTEN_TWICE: ByPlace<string> = {
  "results.scale": { 0: "the people an agent stands for are also the steps a count moves in: 1 agent = 12,345 people, so counts move in steps of 12,345" },
  "report.results.allDiedOut": { 1: "every replicate of the run died out: those that died out are all its replicates, 5 of 5" },
};

/**
 * Counts that a language, for some value, writes as a word ("one run") or leaves out: by language, each with its reason.
 * One that the language writes for every value it is given fails the catalogue test.
 */
export const SPELLED_OUT: ByPlace<Partial<Record<Locale, string>>> = {};

const SUMMED_DAYS = "the days of the step periods of 2 to 6 days are added up to, 8, 9, 10 or 12 (a week is said as a week): never one, never a million";
const REPLICATES = "a run's replicates, two to a hundred (n_replicates; a summary needs two): never one, never a million";
const FIT_LEVEL = "the share of a fit's simulations the band holds, 95 (POSTERIOR_LEVEL): no other value";
const FIT_DRAWS = "the simulations behind a fit's band, 50 to 200 (POSTERIOR_LEAST, POSTERIOR_RUNS): never one, never a million";
const R0 = "a reproduction number, a plain number after its symbol: no noun agrees with it";
const PERIOD_DAYS = "the days of a calibration's period, 2 to 31 but 7, which is a week (CALIBRATION_PERIOD_DAYS): never one, never a million";
const LEFT_OUT = "the first periods of a series left out of a fit, two or more (one is day, week or ofDays), as many as its delay covers: never near a million";
const DELAY_SD = "a standard deviation in days, a plain number after its abbreviation: no noun agrees with it";

/**
 * Numbers that cannot take a value of every plural class (0, 1, 2 and 1,000,000 reach them all), each with its reason:
 * their examples need not reach every class. One whose examples reach every class fails the catalogue test.
 */
export const NARROW_COUNTS: ByPlace<string> = {
  "activity.seconds": { 0: "a step's seconds are under a minute, from 1 to 59, and no language here counts them with a plural" },
  "activity.minutes": { 0: "a step's minutes, from 1 with one decimal; a run stops within minutes, never near a million" },
  "activity.summary.searched": { 0: "searches in a row, two or more: one is searchedOnce" },
  "quantities.distributed": { 2: "a standard deviation in days, a plain number after its abbreviation: no noun agrees with it" },
  "quantities.seedOnDay": { 1: "a day of the run, named by its number: no noun agrees with it" },
  "quantities.imports.oneEvery": { 0: "more than one day between imported cases: below one a day only (one a day or more is perDay)" },
  "quantities.ageBand": { 1: "a share in percent, before the percent sign: no noun agrees with it" },
  "interventions.window.from": { 0: "a day of the run, named by its number: no noun agrees with it" },
  "interventions.window.on": { 0: "a day of the run, named by its number: no noun agrees with it" },
  "interventions.window.days": { 0: "a day of the run, named by its number: no noun agrees with it", 1: "a day of the run, named by its number: no noun agrees with it" },
  "interventions.window.fromTo": { 0: "a day of the run, named by its number: no noun agrees with it", 1: "a day of the run, named by its number: no noun agrees with it" },
  "interventions.treatment.whileWaiting": { 0: "a factor below one, after ×: no noun agrees with it" },
  "interventions.seasonality": { 0: "an amplitude, a plain number below one: no noun agrees with it", 1: "a shift, a fraction of a year after its name: no noun agrees with it" },
  "parameters.calibration.counts": { 0: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "parameters.calibration.countsFrom": { 0: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "data.calibration.counts": { 0: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "data.calibration.countsOfCases": { 0: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "data.calibration.countsOfDeaths": { 0: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "data.calibration.every": { 0: "the days between a calibration's counts, 2 to 31 (1 is daily, 7 weekly: CALIBRATION_PERIOD_DAYS): never one, never a million" },
  "parameters.values.schoolAndWorkAges": {
    0: "an age at which school starts, a few years: never a million",
    1: "an age at which school ends, in the teens or twenties: never a million",
    2: "an age at which work starts, in the teens or twenties: never a million",
    3: "an age at which work ends, near retirement: never a million",
  },
  "charts.replicates.each": { 0: "the replicates drawn faint, two or more (the view is offered for a run of several): never one, never a million" },
  "charts.replicates.eachOf": {
    0: "the replicates drawn faint, two or more (the view is offered for a run of several): never one, never a million",
    1: "a run's replicates in all, more than those drawn: never one, never a million",
  },
  "charts.replicates.eachWithDiedOut": { 0: "the replicates drawn faint, two or more (the view is offered for a run of several): never one, never a million" },
  "charts.replicates.eachOfWithDiedOut": {
    0: "the replicates drawn faint, two or more (the view is offered for a run of several): never one, never a million",
    1: "a run's replicates in all, more than those drawn: never one, never a million",
  },
  "charts.card.withCoverage": { 1: "a coverage in percent, 0 to 100, before the percent sign: no noun agrees with it" },
  "suggestions.options.campaign": { 0: "a share in percent, 0 to 100, before the percent sign: no noun agrees with it" },
  "suggestions.options.cutContacts": { 0: "a share in percent, 0 to 100, before the percent sign: no noun agrees with it" },
  "suggestions.options.cutCommunityContacts": { 0: "a share in percent, 0 to 100, before the percent sign: no noun agrees with it" },
  "suggestions.options.masks": { 0: "a share in percent, 0 to 100, before the percent sign: no noun agrees with it" },
  "suggestions.counts.fromFile": { 1: "the rows of a table added to a message, 1 to 400 (MAX_ROWS; a longer one is refused): never a million" },
  "suggestions.counts.fromPicture": { 1: "the rows of a table added to a message, 1 to 400 (MAX_ROWS; a longer one is refused): never a million" },
  "results.replicates.mean": { 0: REPLICATES },
  "results.replicates.median": { 0: REPLICATES },
  "results.replicates.allDiedOut": { 0: REPLICATES },
  "results.replicates.oneTookOff": { 0: "the replicates that died out, all but one of a run's, one to 99: never a million", 1: REPLICATES },
  "results.replicates.someDiedOut": { 0: "the replicates that died out, one to 98: never a million", 1: "a run's replicates with two that took off, three to a hundred: never one, never a million", 2: "the replicates that took off, two or more (one is oneTookOff): never one, never a million" },
  "results.posterior.note.plain": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.note.approximate": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.note.held": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.note.approximateHeld": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.brackets.plain": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.brackets.approximate": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.brackets.held": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.posterior.brackets.approximateHeld": { 0: FIT_LEVEL, 1: FIT_DRAWS },
  "results.fit.r0": { 0: R0 },
  "report.modelled.fitted": { 2: "the runs of a fit's search, 1 to 8 (MAX_RUNS in sim/fit.py): never none, never a million" },
  "results.fit.r0Interval": { 0: R0, 1: R0, 2: R0 },
  "results.fit.text": { 1: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "results.fit.textAlso": { 1: "a calibration's counts, 4 to 400 of them (CALIBRATION_POINTS): never one, never a million" },
  "profile.memory.forgetAll": { 0: "the memories in a person's list, one to 30 (MEMORY_CAP), asked only when there is one: never none, never a million" },
  "tutorial.band.step": { 1: "the tutorial's last step, 10 (TUTORIAL_LAST_STEP): no other value" },
  "notes.seedAbove.inFirst.days": { 0: "the days of a calibration's period, 2 to 31 but 7, which is a week (CALIBRATION_PERIOD_DAYS): never one, never a million" },
  "notes.turn.climb.perDays": { 2: "the days of a calibration's period read as it is, 8 to 31 (CALIBRATION_PERIOD_DAYS; a week is climb.week): never one, never a million" },
  "notes.turn.climb.addedUp": {
    2: SUMMED_DAYS,
    3: "the periods of 2 to 6 days added up to a step of about a week, 2 to 4 of them: never one, never a million",
  },
  "notes.rate.end.underTwoSpans": { 0: SUMMED_DAYS },
  "notes.rate.end.lastTwoSpans": { 0: SUMMED_DAYS },
  "notes.fit.leftOut.cases.ofDays": { 0: PERIOD_DAYS },
  "notes.fit.leftOut.cases.days": { 0: LEFT_OUT },
  "notes.fit.leftOut.cases.weeks": { 0: LEFT_OUT },
  "notes.fit.leftOut.cases.ofDaysPlural": { 0: LEFT_OUT, 1: PERIOD_DAYS },
  "notes.fit.leftOut.deaths.ofDays": { 0: PERIOD_DAYS },
  "notes.fit.leftOut.deaths.days": { 0: LEFT_OUT },
  "notes.fit.leftOut.deaths.weeks": { 0: LEFT_OUT },
  "notes.fit.leftOut.deaths.ofDaysPlural": { 0: LEFT_OUT, 1: PERIOD_DAYS },
  "notes.fit.caseDelay.spread": { 1: DELAY_SD },
  "notes.fit.deaths.delayFitted.spread": { 1: DELAY_SD },
  "notes.fit.deaths.delaySet.spread": { 1: DELAY_SD },
  "notes.fit.r0Top": { 0: R0, 1: R0 },
  "notes.fit.startSearchCut.counted": { 0: "the days the search for the start day fitted, two or more (epichat/sim/calibrate.py _best_start), never near a million" },
  "notes.fit.immune.plain": { 0: R0, 1: R0 },
  "notes.fit.immune.withInterval": { 0: R0, 1: R0, 2: R0, 3: R0 },
  "report.results.diedOut": { 1: "the replicates that died out, one to all but one of a run's, 1 to 99: never a million", 2: "a run's replicates, two to a hundred, more than those that died out: never one, never a million" },
  "report.results.allDiedOut": { 1: REPLICATES },
  "report.results.band.ofRun": { 1: REPLICATES },
  "report.results.band.ofRunTookOff": { 1: "the replicates that took off, two or more (with one, the band is ofRunUncounted's), at most 99: never one, never a million" },
  "report.results.band.fit": { 1: FIT_DRAWS },
};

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
  const call = (place: unknown) => (value as (...args: unknown[]) => string)(...Array.from({ length: value.length }, () => place));
  let text: string;
  try {
    text = call(MARK_OPEN);
  } catch {
    text = call([MARK_OPEN]); // an entry that takes a list (quantities.names, quantities.phrases) is given a list of one value
  }
  return text.split(new RegExp(`${MARK_OPEN}|NaN`)).map((part) => part.trim());
}

/** The page's text with the entities React writes read. */
const entitiesRead = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** `words` as words, made once for each, and tried only where the text holds them: a page's check looks for some 2,000 texts of the catalogue in every screen. */
const AS_WORDS = new Map<string, RegExp>();
function asWords(words: string): RegExp {
  let pattern = AS_WORDS.get(words);
  if (!pattern) AS_WORDS.set(words, (pattern = new RegExp(`(?<![\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u")));
  return pattern;
}

/** Whether the page's text shows `words` as words: not inside a longer word ("Chat" in "EpiChat"), entities read. */
export function showsText(html: string, words: string): boolean {
  const text = entitiesRead(html);
  return text.includes(words) && asWords(words).test(text);
}

/**
 * Words a language writes as English does where they are a part of an entry (English writes them alone or in another
 * entry): by language, each with why. englishOf leaves them out.
 */
const SAME_WORDS: Partial<Record<Locale, readonly string[]>> = {
  es: [
    "R₀ ≈", // "R₀ ≈ 2.5": the symbol and the sign of an approximate value, which English writes before a value outside the literature's range (notes.literature.r0)
    "gamma", // "distribución gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
    "Student", // "la t de Student": the distribution's name, as English writes it in "Student's t" (notes.fit.normal.widened); English writes the word alone as a role (profile.roles.student)
  ],
  fr: [
    "R₀ ≈", // "R₀ ≈ 2.5": the symbol and the sign of an approximate value, which English writes before a value outside the literature's range (notes.literature.r0)
    // "Contacts par jour", "réduction des contacts": the French word, which English writes in "Market contacts"
    // (interventions.otherContacts) and "School contacts reduced by…"
    "contacts",
    "gamma", // "loi gamma": the distribution's name, which English writes alone (quantities.distributions.gamma)
    "Student", // "la loi t de Student": the distribution's name, as English writes it in "Student's t" (notes.fit.normal.widened); English writes the word alone as a role (profile.roles.student)
    "protection", // "protection de 180 jours": the French word, which English writes before a vaccine's days of protection (interventions.vaccination.protection)
    "agents)", // "(500 agents)": the glossary's French word for simulated people, as English writes it before the bracket (data.fit.peopleAndAgents)
    "sources", // "11 sources": the French word, the glossary's, which English writes after the count of a parameter's studies (data.references.count)
    "Version", // "Version 2 · 8 sections · …": the French word for a report's version (dashboard.report.facts, factsInCharacters)
    "1 agent =", // "1 agent = 5,864 personnes": "agent" is also the French word, the glossary's (results.scale)
    // "environ 70 infections au cours de la première semaine": the French word, the glossary's ("infections initiales"), which
    // English writes alone between a count and the period it falls in (notes.seedAbove.makes)
    "infections",
    "Doses", // "Doses administrées": the French word, which English writes alone as a report's column (report.results.columns.delivered.vaccine)
    "Tests", // "Tests réalisés": the French word, which English writes alone as a report's column (report.results.columns.delivered.testing)
  ],
  zh: [
    "DTP3", // the indicators' names in brackets after the vaccines' Chinese names, as WHO writes them
    "Hib3",
    "R₀ ≈", // "R₀ ≈ 2.5": the symbol and the sign of an approximate value, which English writes before a value outside the literature's range (notes.literature.r0)
  ],
};

/**
 * The English a reader of `locale` would notice in these areas of the catalogue (an object of areas, such as
 * { chat: en.chat }): each sentence, and each function's fixed words, less the shared names, words of three letters or
 * fewer, the entries the language may keep as in English and the words it writes as English does (SAME_WORDS). A page in
 * `locale` shows none of them.
 */
export function englishOf(locale: Locale, areas: object): string[] {
  return leaves(areas)
    .filter(([key]) => !SAME_AS_ENGLISH[locale]?.includes(key))
    .flatMap(([, value]) => fixedParts(value))
    .filter((words) => !SHARED.includes(words) && !SAME_WORDS[locale]?.includes(words) && words.length > 3);
}

/**
 * The attributes that are the code's, never shown or read: an element's names ("panel-parameters" is no English a reader
 * sees), its kind (type="file") and its styling (class="leading-none", fill="none").
 */
const CODE_NAMES = /\s(?:id|for|type|class|style|fill|stroke|aria-controls|aria-labelledby|aria-describedby|data-[\w-]+)="[^"]*"/g;

/** The value of a choice in a list or of a box to tick: what the form sends (an id such as "none"), never what it shows. */
const CODE_VALUES = /(<(?:option\b|input type="(?:radio|checkbox)")[^>]*?)\svalue="[^"]*"/g;

/** The words of `english` that the page shows (showsText), less the names of its elements and the values its choices send. */
export function englishShown(html: string, english: readonly string[]): string[] {
  const shown = entitiesRead(html.replace(CODE_VALUES, "$1").replace(CODE_NAMES, ""));
  return english.filter((words) => shown.includes(words) && asWords(words).test(shown));
}

const VOID_ELEMENTS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** The markup without each element whose start tag `drop` picks, contents and all (an element of the same name inside it included). */
export function withoutElements(html: string, drop: (startTag: string) => boolean): string {
  const starts = /<([a-zA-Z][\w-]*)\b[^>]*>/g;
  let out = html;
  let from = 0;
  for (;;) {
    starts.lastIndex = from;
    const start = starts.exec(out);
    if (!start) return out;
    if (!drop(start[0])) {
      from = start.index + start[0].length;
      continue;
    }
    const name = start[1].toLowerCase();
    let end = start.index + start[0].length;
    if (!VOID_ELEMENTS.has(name) && !start[0].endsWith("/>")) {
      const tags = new RegExp(`<(/?)${name}\\b[^>]*>`, "gi");
      tags.lastIndex = end;
      for (let depth = 1; depth > 0; ) {
        const tag = tags.exec(out);
        if (!tag) throw new Error(`${start[0]} is not closed`);
        if (!tag[0].endsWith("/>")) depth += tag[1] ? -1 : 1;
        end = tag.index + tag[0].length;
      }
    }
    out = out.slice(0, start.index) + out.slice(end);
    from = start.index;
  }
}

/** The markup without what says it is in another language: text that stays English (lang="en") and a person's or the assistant's words (lang=""). */
export function withoutKeptText(html: string): string {
  return withoutElements(html, (tag) => /\slang="(en)?"/.test(tag));
}

/** As the page writes a text: what React escapes, escaped. */
export const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

/**
 * A number on a chart's axis or in its readout, written by compact (lib/client/chart.ts: 500k, 1.5M, -352.3k): one way in
 * every language (the controller's decision). Its plain numbers (12, 3.5) have no letter, so no check sees them.
 */
export const isCompact = (text: string) => /^-?\d+(?:\.\d)?[kM]$/.test(text);

const SHOWN_ATTRIBUTES = /\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g;
const decoded = (text: string) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** What the markup says to a reader: each text between tags, and each aria-label, title, placeholder and alt; read, trimmed, and only those with a letter (numbers and punctuation alone say nothing in a language). */
export function shownTexts(html: string): string[] {
  const attributes = [...html.matchAll(SHOWN_ATTRIBUTES)].map((match) => match[1]);
  const between = html.replace(/<!--[\s\S]*?-->/g, "").split(/<[^>]*>/);
  return [...attributes, ...between].map((text) => decoded(text).trim()).filter((text) => /\p{L}/u.test(text));
}

/** Each text between tags, with the lang of the nearest element that gives one, or null where none does (the page's language); React's comments between two texts are taken out. */
export function textsWithLang(html: string): { text: string; lang: string | null }[] {
  const open: (string | null)[] = [];
  const out: { text: string; lang: string | null }[] = [];
  for (const [, tag, text] of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/(<[^>]*>)|([^<]+)/g)) {
    if (text !== undefined) {
      out.push({ text: decoded(text), lang: open.findLast((lang) => lang !== null) ?? null });
      continue;
    }
    if (tag.startsWith("</")) open.pop();
    else if (!tag.endsWith("/>") && !VOID_ELEMENTS.has(/^<([\w-]+)/.exec(tag)![1].toLowerCase())) open.push(/\slang="([^"]*)"/.exec(tag)?.[1] ?? null);
  }
  return out;
}

/** The English examples of a function entry, by its dotted key (lib/i18n/examples.ts). */
function englishExamples(key: string): unknown[][] {
  const found = key.split(".").reduce<unknown>((group, name) => (group && typeof group === "object" ? (group as Record<string, unknown>)[name] : undefined), EXAMPLES);
  return Array.isArray(found) ? (found as unknown[][]) : [];
}

/** The English of the entries `locale` may write as in English (SAME_AS_ENGLISH): a text, or what a function writes with its English examples. */
export const keptAsEnglish = (locale: Locale): string[] =>
  leaves(en)
    .filter(([key]) => SAME_AS_ENGLISH[locale]?.includes(key))
    .flatMap(([key, value]) => (typeof value === "string" ? [value] : typeof value === "function" ? englishExamples(key).map((args) => (value as (...args: unknown[]) => string)(...args)) : []));

/**
 * What the `locale` render of an element tree shows in the very words of the English render of the same tree: a text or a
 * name that never reached the catalogue, which englishShown cannot see. Not counted: what says it is in another language
 * (withoutKeptText), the shared names, the entries the language keeps as in English, and the test's own sample data
 * (`samples`: each text with why it is the same in every language), each also after an icon or a bullet ("▶️ Simulation").
 */
export function sameAsEnglish(locale: Locale, english: string, translated: string, samples: Readonly<Record<string, string>>): string[] {
  const kept = new Set<string>([...SHARED, ...keptAsEnglish(locale), ...Object.keys(samples)]);
  const inEnglish = new Set(shownTexts(withoutKeptText(english)));
  return [...new Set(shownTexts(withoutKeptText(translated)))].filter((text) => inEnglish.has(text) && !kept.has(text) && !kept.has(text.replace(/^[^\p{L}\p{N}]+/u, "")));
}
