/**
 * Words for what the details panel shows: the names of countries and diseases, the
 * literature parameters and their units, and the fields the data tools apply.
 * Values are formatted the way the Python app prints them (lib/sim/pyformat).
 * The builders take the catalogue first: the screen passes the page's, the tools, the report and the script pass `en`.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { libraryModel } from "@/lib/sim/library";
import { simDays, type Duration, type Seed, type SimParams } from "@/lib/sim/params";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import { entryOf } from "@/lib/records";
import type { ConfigPayload, PopulationView } from "@/lib/tools/types";

/** Which data source a citation came from, by its address. Citations stay English in this version: this matches English citation text. */
export function sourceOfCitation(citation: string): string {
  const url = citation.toLowerCase();
  const sources = en.data.sources;
  if (url.includes("population.un.org") || url.includes("un wpp")) return sources.un_wpp;
  if (url.includes("data.cdc.gov")) return sources.cdc_nis;
  if (url.includes("unicef")) return sources.unicef;
  if (url.includes("who.int")) return sources.who_gho;
  if (url.includes("worldbank") || url.includes("data360") || url.startsWith("wb ")) return sources.wb_data360;
  return en.parameters.populationView.source;
}

/** A country's or an area's name by its ISO3 code, in `t`'s language (English is the UN's name); the code itself when it is not a UN location. */
export function countryName(t: Catalogue, iso3: string): string {
  return entryOf<string>(t.names.countries, iso3.trim().toUpperCase()) ?? iso3;
}

/** A disease's name by its database key, in `t`'s language (English is the database's display name); `fallback` for a disease the database does not know. */
export function diseaseName(t: Catalogue, key: string | null | undefined, fallback: string): string {
  return (key ? entryOf<string>(t.names.diseases, key) : undefined) ?? fallback;
}

/** As diseaseName, inside a sentence: lower case in Spanish and French ("Enfermedad consultada: sarampión"); English writes the label. */
export function diseaseNameInText(t: Catalogue, key: string | null | undefined, fallback: string): string {
  return (key ? entryOf<string>(t.names.diseasesInText, key) : undefined) ?? fallback;
}

/** snake_case to a sentence-case phrase. */
function words(key: string): string {
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A data source's name, by its code; a code the catalogue does not name is shown as it is (who_gho: conversations stored before its API was retired). */
export function sourceLabel(t: Catalogue, source: string): string {
  return entryOf<string>(t.data.sources, source) ?? source;
}

export function parameterLabel(t: Catalogue, name: string): string {
  return entryOf<string>(t.quantities.parameterLabels, name) ?? words(name);
}

const plain = (value: number): string => fmtValue(value);

/** 15 (dimensionless), "10 days", "1 day", "0.1%" for a fraction, "15%" for a percentage; a unit the catalogue does not name follows the number as it is. */
export function formatQuantity(t: Catalogue, value: number, unit?: string): string {
  if (unit === undefined || unit === "dimensionless") return plain(value);
  if (unit === "fraction") return t.quantities.units.percentage(value * 100);
  const write = entryOf<(n: number) => string>(t.quantities.units, unit);
  return write ? write(value) : `${plain(value)} ${unit}`;
}

/** A library model's name in the page's language, by its key; one the catalogue does not name keeps the file's English. */
export function libraryModelName(t: Catalogue, key: string | null | undefined): string | null {
  const model = libraryModel(key);
  return model ? (entryOf<string>(t.parameters.libraryModels, key!) ?? model.label) : null;
}

const modelLabel = (t: Catalogue, c: ConfigPayload["config"]): string => libraryModelName(t, c.library) ?? c.disease_type.toUpperCase();

/**
 * A run's length as a person reads it: below a year in days, as the simulation counts them; from a year up in years when two
 * decimals hold the value, else in days ("180 days", "1 year", "1.5 years", "1,000 days"). A float's noise (1.2000000000000002)
 * does not count. What the assistant reads and the downloaded script keep the years.
 */
export function runDuration(t: Catalogue, years: number): string {
  const units = t.quantities.units;
  const hundredths = Math.round(years * 100);
  return years >= 1 && Math.abs(years * 100 - hundredths) < 1e-9 ? units.years(hundredths / 100) : units.days(simDays(years));
}

/** The rows of the Scenario section and of the report's "What was modelled", by their id (t.parameters.scenario names each). */
export type ViewRowId = "disease" | "model" | "country" | "population" | "agents" | "duration" | "r0" | "infectious_period" | "exposed_period" | "interventions" | "fitted_to" | "calibrated_to" | "ran_as";
/** A row of words: the code finds a row by its id, a person reads its label. */
export type ViewRow = { id: ViewRowId; label: string; value: string };

/** The kinds of intervention, each by its name in the page's language; a kind the catalogue does not know by its own name. */
const interventionKinds = (t: Catalogue, kinds: string[]): string =>
  kinds.length > 0 ? t.quantities.names(kinds.map((kind) => entryOf<string>(t.parameters.interventionTypes, kind) ?? kind)) : t.parameters.values.none;

/** The configuration as rows, shared by the panel's Scenario section and the report. */
export function configurationRows(t: Catalogue, c: ConfigPayload["config"], approxR0: number, diseaseName: string): ViewRow[] {
  const label = t.parameters.scenario;
  return [
    { id: "disease", label: label.disease, value: diseaseName },
    { id: "model", label: label.model, value: modelLabel(t, c) },
    { id: "country", label: label.country, value: c.country ? countryName(t, c.country) : "—" },
    { id: "agents", label: label.agents, value: c.compartmental ? t.parameters.values.noAgents : commaInt(c.n_agents) },
    { id: "duration", label: label.duration, value: runDuration(t, c.sim_dur_years) },
    { id: "r0", label: label.r0, value: approxR0.toFixed(1) },
    // a library model keeps its own durations (the Parameters section and the report's table list them)
    ...(c.library ? [] : [{ id: "infectious_period" as const, label: label.infectious_period, value: formatQuantity(t, c.dur_inf, "days") }]),
    ...(c.dur_exp && !c.library ? [{ id: "exposed_period" as const, label: label.exposed_period, value: formatQuantity(t, c.dur_exp, "days") }] : []),
    { id: "interventions", label: label.interventions, value: interventionKinds(t, c.interventions) },
  ];
}

/** What is being modelled, for the panel's Scenario section: the values live in Parameters. */
export function scenarioRows(t: Catalogue, c: ConfigPayload["config"], diseaseName: string): ViewRow[] {
  const label = t.parameters.scenario;
  return [
    { id: "disease", label: label.disease, value: diseaseName },
    { id: "model", label: label.model, value: modelLabel(t, c) },
    { id: "country", label: label.country, value: c.country ? countryName(t, c.country) : "—" },
    { id: "duration", label: label.duration, value: runDuration(t, c.sim_dur_years) },
    { id: "interventions", label: label.interventions, value: interventionKinds(t, c.interventions) },
  ];
}

/**
 * EpiChat's own words in a population's place and source (lib/tools/population.ts writes them in English, and a stored payload
 * keeps them so) in the page's language: a data source EpiChat names (sourceOfCitation) is named as the Data section names it.
 * A source's own title and an area's name stay as they are; the country's name is the page's (`iso3`, the scenario's country).
 */
function ownPopulationWords(t: Catalogue, view: PopulationView, iso3: string | null): { place: string; origin: string } {
  const english = en.parameters.populationView;
  const own = t.parameters.populationView;
  const source = (Object.keys(en.data.sources) as (keyof Catalogue["data"]["sources"])[]).find((code) => en.data.sources[code] === view.origin);
  const origin =
    view.origin === english.user ? own.user : view.origin === english.countryTotal ? own.countryTotal : view.origin === english.source ? own.source : source ? t.data.sources[source] : view.origin;
  return { place: view.place === english.country ? own.country : iso3 ? placeIn(t, view.place, iso3) : view.place, origin };
}

/** A place lib/tools/population.ts wrote ("Kenya", "Example County, Kenya") with the country's name in `t`'s language; another as it is. */
function placeIn(t: Catalogue, place: string, iso3: string): string {
  const english = countryName(en, iso3);
  if (place === english) return countryName(t, iso3);
  return place.endsWith(`, ${english}`) ? t.quantities.population.areaIn(place.slice(0, -english.length - 2), countryName(t, iso3)) : place;
}

/** Round-1 spec 1: "2,000,000, Example County, Kenya (you set it)", or the country's total and its source. `iso3` is the scenario's country. */
export function populationRow(t: Catalogue, view: PopulationView, iso3: string | null): ViewRow {
  const { place, origin } = ownPopulationWords(t, view, iso3);
  return { id: "population", label: t.parameters.scenario.population, value: populationText(t, view.value, place, origin) };
}

/** The population, its place and where it came from. A source title with brackets of its own follows "; source:" so brackets never nest. */
export function populationText(t: Catalogue, value: number, place: string, origin: string): string {
  return /[()]/.test(origin) ? t.quantities.population.sourced(value, place, origin) : t.quantities.population.inBrackets(value, place, origin);
}

/** Round-1 spec 1: what stays national in an area scenario; null for the whole country. */
export function nationalNote(t: Catalogue, view: PopulationView, iso3: string): string | null {
  if (view.national) return null;
  const n = t.quantities.national;
  const country = countryName(t, iso3);
  if (view.ownAges && view.ownCoverage) return n.agesAndCoverage(country);
  if (view.ownAges) return n.ages(country);
  if (view.ownCoverage) return n.coverage(country);
  return n.none(country);
}

/** "8 days", or "8 days, gamma (sd 2.4)" for a distributed period. */
export function durationText(t: Catalogue, d: Duration): string {
  const mean = formatQuantity(t, d.mean_days, "days");
  if (d.dist === "constant") return mean;
  return t.quantities.distributed(mean, entryOf<string>(t.quantities.distributions, d.dist) ?? d.dist, d.sd_days ?? 0);
}

/** Infections brought in from outside (disease.imports_per_day): people a day, or one every so many days below one a day. */
export function importsText(t: Catalogue, perDay: number): string {
  if (!(perDay > 0)) return t.quantities.imports.none;
  if (perDay >= 1) return t.quantities.imports.perDay(Number(perDay.toPrecision(3)));
  return t.quantities.imports.oneEvery(Number((1 / perDay).toPrecision(2)));
}

/** "1%", "20 people", "20 people on day 5" (round-1 spec 3: a count is people). */
export function seedText(t: Catalogue, s: Seed): string {
  const size = s.mode === "count" ? t.quantities.units.people(s.value) : formatQuantity(t, s.value, "fraction");
  return s.day > 0 ? t.quantities.seedOnDay(size, s.day) : size;
}

export function networkLabel(t: Catalogue, n: SimParams["network"]): string {
  return entryOf<string>(t.quantities.networks, n.network_type) ?? n.network_type.replace(/_/g, "-");
}

/** "illustrative default (not a country's)", "Prem 2021, Kenya" or "user-set" (Part 2, 5.3). A published matrix is named as cited. */
export function contactsSourceLabel(t: Catalogue, source: string): string {
  if (source === "polymod_default") return t.quantities.contactSources.illustrative;
  const prem = /^prem_(2021|2017):([A-Z]{3})$/.exec(source);
  if (prem) return `Prem ${prem[1]}, ${countryName(t, prem[2])}`;
  return source === "user" ? t.quantities.contactSources.user : source;
}

/** A fit outcome in its unit: "30%" for an attack rate, "60" for a peak day, "500 people" for a peak size (Part 2, 7.7). */
export function fitValueText(t: Catalogue, target: string, value: number): string {
  if (target === "attack_rate") return formatQuantity(t, value, "fraction");
  if (target === "peak_day") return fmtValue(value);
  return t.quantities.units.people(Math.trunc(value));                // round-1 spec 3: a peak-size target is people, written whole
}

/** "attack rate 30%", "peak day 60", "peak infected 500 people". */
export function fitText(t: Catalogue, target: string, value: number): string {
  const text = fitValueText(t, target, value);
  const write = entryOf<(value: string) => string>(t.quantities.fit, target);
  return write ? write(text) : `${words(target).toLowerCase()} ${text}`;
}

/** "from day 30" (open), "on day 0" (one day) or "days 10–40" (a stretch): the caller places it, after the head or as a part of its own. */
function windowText(t: Catalogue, start: number, end: number | null): string {
  if (end === null) return t.interventions.window.from(start);
  return end === start ? t.interventions.window.on(start) : t.interventions.window.days(start, end);
}

/** A head with its window: a day or an open start follows the head; a stretch of days is the next part of the line. */
function headWithWindow(t: Catalogue, head: string, start: number, end: number | null): string[] {
  const window = windowText(t, start, end);
  return end !== null && end !== start ? [head, window] : [t.interventions.withWindow(head, window)];
}

/** "at 9 months", "at 1 year", "at 5 years", "at 18 months", "at birth". */
function ageAtDose(t: Catalogue, months: number): string {
  const v = t.interventions.vaccination;
  if (months === 0) return v.atBirth;
  return months % 12 !== 0 ? v.atMonths(months) : v.atYears(months / 12);
}

function agesText(t: Catalogue, min: number | null, max: number | null): string {
  const v = t.interventions.vaccination;
  if (min !== null && max !== null) return v.agesBetween(min, max);
  return min !== null ? v.agesOver(min) : v.agesUnder(max as number);
}

/** "from day 30 to day 72", or "from day 30" when the reduction runs to the end. */
function spanText(t: Catalogue, start: number, end: number | null): string {
  return end === null ? t.interventions.window.from(start) : t.interventions.window.fromTo(start, end);
}

/**
 * One line per intervention (Part 2, 7.1): "Vaccination campaign: 70% coverage, days 10–40, efficacy 80%, ages 5–17, protection 180 days",
 * "Treatment: 100% coverage, capacity 20 people a day, after 3 days, efficacy 70%, half transmissibility while waiting, symptomatic only",
 * "School contacts reduced by 100% from day 30 to day 72", "Transmission reduced by 30% from day 0 to day 90", "Seasonality: amplitude 0.3, shift 0".
 * A line is a list of whole parts (the catalogue's quantities.phrases joins them).
 */
export function interventionLines(t: Catalogue, p: SimParams): string[] {
  const w = t.interventions;
  const share = (value: number): string => formatQuantity(t, value, "fraction");
  const days = (value: number): string => formatQuantity(t, value, "days");
  // a treatment, testing or isolation names its window last, and only when it has one
  const windowPart = (i: { start_day: number; end_day: number | null }): string[] => (i.start_day > 0 || i.end_day !== null ? [windowText(t, i.start_day, i.end_day)] : []);
  const delay = (delayDays: number): string => (delayDays > 0 ? w.afterInfectious(days(delayDays)) : w.fromInfectious);
  return p.interventions.map((i) => {
    if (i.type === "vaccine") {
      // A day-0 vaccine at full efficacy is disease.initial_immune_frac after validation (spec 18); a listed one has a window or a partial efficacy.
      const v = w.vaccination;
      const head = i.at_age_months !== null
        ? v.routine(i.coverage === null ? v.coverageNotSet : v.cohort(share(i.coverage)), ageAtDose(t, i.at_age_months))
        : (i.kind === "campaign" ? v.campaign : v.plain)(i.coverage === null ? v.coverageNotSet : v.coverage(share(i.coverage)));
      return t.quantities.phrases([
        ...headWithWindow(t, head, i.start_day, i.end_day),
        ...(i.efficacy < 1 ? [v.efficacy(share(i.efficacy))] : []),
        ...(i.age_min !== null || i.age_max !== null ? [agesText(t, i.age_min, i.age_max)] : []),
        ...(i.protection_days !== null ? [v.protection(days(i.protection_days))] : []),
        ...(i.leaky ? [] : [v.allOrNothing]),
      ]);
    }
    if (i.type === "treatment") {
      return t.quantities.phrases([
        i.coverage === null ? w.treatment.all : w.treatment.share(share(i.coverage)),
        i.capacity === null ? w.treatment.noCapacityLimit : w.treatment.capacity(i.capacity),
        delay(i.delay_days),
        ...(i.efficacy < 1 ? [w.treatment.efficacy(share(i.efficacy))] : []),
        ...(i.rel_trans_treated < 1 ? [i.rel_trans_treated === 0.5 ? w.treatment.halfWhileWaiting : w.treatment.whileWaiting(i.rel_trans_treated)] : []),
        ...(i.symptomatic_only ? [w.symptomaticOnly] : []),
        ...windowPart(i),
      ]);
    }
    if (i.type === "testing") {
      const coverage = share(i.coverage ?? 0);
      return t.quantities.phrases([
        i.every_days === 1 ? w.testing.everyDay(coverage) : w.testing.every(coverage, days(i.every_days)),
        i.efficacy < 1 ? w.testing.positivesTreatedWithEfficacy(share(i.efficacy)) : w.testing.positivesTreated,
        ...(i.sensitivity < 1 ? [w.testing.sensitivity(share(i.sensitivity))] : []),
        ...(i.specificity < 1 ? [w.testing.specificity(share(i.specificity))] : []),
        ...windowPart(i),
      ]);
    }
    if (i.type === "isolation") {
      return t.quantities.phrases([
        w.isolation.share(share(i.coverage ?? 0)),
        delay(i.delay_days),
        i.efficacy < 1 ? w.isolation.cuts(share(i.efficacy)) : w.isolation.passNothing,
        ...(i.symptomatic_only ? [w.symptomaticOnly] : []),
        ...windowPart(i),
      ]);
    }
    if (i.type === "contact_reduction") {
      const contacts = entryOf<string>(w.contacts, i.layer) ?? w.otherContacts(words(i.layer));
      return w.contactReduction(contacts, share(i.scale), spanText(t, i.start_day, i.end_day));
    }
    if (i.type === "transmission_reduction") return w.transmissionReduction(share(i.scale), spanText(t, i.start_day, i.end_day));
    if (i.type === "behavior_response") {
      // follow-up spec 5.5: people being careful as infections rise; the window only when it has one
      const line = w.behaviour(share(i.scale), share(i.half_prevalence), i.memory_days);
      return i.start_day > 0 || i.end_day !== null ? t.quantities.phrases(headWithWindow(t, line, i.start_day, i.end_day)) : line;
    }
    return w.seasonality(i.scale, i.shift);
  });
}

/** "12–18", "7–21 days", "0.1–0.3%": the unit once, at the end; a unit the catalogue does not name follows the range as it is. */
export function formatRange(t: Catalogue, min: number, max: number, unit?: string): string {
  if (min === max) return formatQuantity(t, min, unit);
  if (unit === undefined || unit === "dimensionless") return `${plain(min)}–${plain(max)}`;
  if (unit === "fraction") return t.quantities.ranges.percentage(min * 100, max * 100);
  const write = entryOf<(min: number, max: number) => string>(t.quantities.ranges, unit);
  return write ? write(min, max) : `${plain(min)}–${plain(max)} ${unit}`;
}

/**
 * How a field's value is written: in a unit of quantities.units, in the field's own unit ("own": data.values names it), or by
 * its kind; a field with neither is a plain number. A "flag" is yes or no (data.flags); a "note" is a tool's sentence, stored in
 * English and shown so.
 */
type FieldSpec = {
  unit?: "per 1,000 per year" | "people" | "percentage" | "own";
  kind?: "percent_of_one" | "reduction" | "age" | "network" | "contacts" | "age_source" | "fit" | "calibration" | "interventions" | "intervention_keys" | "flag" | "note";
};

type FieldKey = keyof Catalogue["data"]["fields"];

/**
 * Every field the demographics, health-system, and vaccination tools can apply (lib/data, lib/tools); t.data.fields names each.
 * tests/client/format.test.ts reads the tools for the keys they write, so a new one is named here before it reaches a page.
 */
const FIELDS: Record<FieldKey, FieldSpec> = {
  birth_rate: { unit: "per 1,000 per year" },
  death_rate: { unit: "per 1,000 per year" },
  total_population: {},
  age_structure_pct: { kind: "age" },
  network_type: { kind: "network" },
  beta_recalibrated_to_hold_r0: {},
  household_size: { unit: "people" },
  contact_matrix: { kind: "contacts" },
  age_source: { kind: "age_source" },
  treatment_capacity: { unit: "own" },
  applied_treatment_capacity: { unit: "own" },
  uhc_coverage: { unit: "own" },
  applied_vaccine_coverage: { kind: "percent_of_one" },
  applied_vaccine_efficacy: { kind: "percent_of_one" },
  applied_to_ages_under: { unit: "own" },
  behavior_response_min_factor: { kind: "reduction" },
  fit: { kind: "fit" },
  calibration: { kind: "calibration" },
  interventions: { kind: "interventions" },
  remove_interventions: { kind: "intervention_keys" },
  tb_incidence: { unit: "own" },
  malaria_incidence: { unit: "own" },
  hiv_prevalence: {},
  diabetes_prevalence: { unit: "own" },
  hepb_prevalence: { unit: "percentage" },
  // English shows these as before they were named: plain numbers, True or False, the note as stored
  age_distribution_pct: {},
  household_size_kept: {},
  contact_matrix_note: { kind: "note" },
  r0_unreachable_on_new_network: {},
  area_cleared: { kind: "flag" },
  vaccine_efficacy_not_applied: {},
  pab_coverage: { unit: "percentage" },
};

/** Every field a data tool can apply, by its key (the tests describe each). */
export const FIELD_KEYS = Object.keys(FIELDS) as FieldKey[];

export function ageStructure(t: Catalogue, value: unknown): string {
  if (typeof value !== "object" || value === null) return fmtValue(value);
  return t.quantities.phrases(Object.entries(value as Record<string, unknown>).map(([band, share]) => t.quantities.ageBand(band.replace("-", "–"), Math.round(Number(share)))));
}

/** A number written in a unit; a value that is not a number is shown as it is stored. */
const inUnit = (value: unknown, write: ((n: number) => string) | undefined): string => (typeof value === "number" && write ? write(value) : fmtValue(value));

/** "contact reduction (school)" for "contact_reduction:school" or an entry with a layer; "vaccine" otherwise. A type or a layer the catalogue does not name keeps its own name. */
function interventionName(t: Catalogue, type: string, layer?: unknown): string {
  const name = entryOf<string>(t.data.interventions, type) ?? type.replace(/_/g, " ");
  return layer && layer !== "all" ? t.data.inLayer(name, entryOf<string>(t.data.layers, String(layer)) ?? String(layer)) : name;
}

function fitFieldText(t: Catalogue, value: unknown): string {
  if (value === null || value === undefined) return t.data.fit.cleared;
  const f = value as { target?: string; value?: number; value_in_agents?: number };
  if (typeof f.target !== "string" || typeof f.value !== "number") return fmtValue(value);
  if (typeof f.value_in_agents === "number") {
    const written = t.data.fit.peopleAndAgents(f.value, f.value_in_agents);
    return entryOf<(value: string) => string>(t.quantities.fit, f.target)?.(written) ?? `${f.target} ${written}`;
  }
  return fitText(t, f.target, f.value);
}

/** How many counts a stored "12 counts" holds (lib/tools/configureSimulation.ts writes it so); null for anything else. */
function countsIn(stored: string): number | null {
  const match = /^(\d+) counts$/.exec(stored);
  return match ? Number(match[1]) : null;
}

/** What a configure call set of a calibration: "12 counts, weekly, 30% of infections reported, fitting the seed". */
function calibrationFieldText(t: Catalogue, value: unknown): string {
  const w = t.data.calibration;
  if (value === null || value === undefined) return w.ended;
  const c = value as Record<string, unknown>;
  const share = (rate: number): string => t.quantities.units.percentage(rate * 100);
  // a count stored in another form is shown as it is
  const counts = (stored: unknown, write: (n: number) => string): string | null => {
    if (typeof stored !== "string") return null;
    const n = countsIn(stored);
    return n === null ? stored : write(n);
  };
  const caseDelay = (days: number): string => (days > 0 ? (typeof c.case_delay_sd_days === "number" ? w.caseDelaySpread(days, c.case_delay_sd_days) : w.caseDelay(days)) : w.noCaseDelay);
  const deathDelay = (days: number): string => (days > 0 ? (typeof c.death_delay_sd_days === "number" ? w.deathDelaySpread(days, c.death_delay_sd_days) : t.parameters.calibration.deathDelay(days)) : w.noDeathDelay);
  const parts = [
    counts(c.cases, typeof c.deaths === "string" ? w.countsOfCases : w.counts),
    counts(c.deaths, w.countsOfDeaths),
    typeof c.case_delay_days === "number" ? caseDelay(c.case_delay_days) : null,
    typeof c.death_reporting_rate === "number" ? t.parameters.calibration.deathsReported(share(c.death_reporting_rate)) : null,
    typeof c.death_delay_days === "number" ? deathDelay(c.death_delay_days) : null,
    typeof c.period_days === "number" ? (c.period_days === 7 ? w.weekly : c.period_days === 1 ? w.daily : w.every(c.period_days)) : null,
    typeof c.start_day === "number" ? w.fromDay(c.start_day) : null,
    typeof c.reporting_rate === "number" ? t.parameters.calibration.infectionsReported(share(c.reporting_rate)) : null,
    ...(["reporting_rate", "seed", "start", "death_delay"] as const).map((name) => {
      const flag = c[`fit_${name}`];
      return flag === true ? w.fitting[name] : flag === false ? w.notFitting[name] : null;
    }),
    c.interval === false ? w.noInterval : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? t.quantities.phrases(parts) : w.set;
}

/** The simulation's unit of each database parameter a chosen reference sets (lib/tools/chosenReference.ts converts into it). */
const REFERENCE_UNITS: Record<string, string> = { incubation_days: "days", infectious_days: "days", immunity_duration: "days", fatality_rate: "fraction", asymptomatic_fraction: "fraction", past_infection: "fraction" };

/**
 * A field in words: `stored` is set when the value is a tool's note, shown as the tool stored it, in the language of its payload
 * (DataPayload.language; English when it names none), whatever the page's language.
 */
export type DescribedField = { label: string; value: string; stored?: true };

/**
 * A label and a readable value for a field a data tool applied, in the catalogue's language; an unknown field is shown as its
 * key in words and its value as it is.
 */
export function describeField(t: Catalogue, key: string, value: unknown): DescribedField {
  const d = t.data;
  const percentage = t.quantities.units.percentage;
  const vaccine = /^([a-z0-9]+)_coverage$/.exec(key);
  const vaccineName = vaccine ? entryOf<string>(d.vaccines, vaccine[1]) : undefined;
  if (vaccineName) return { label: d.vaccineCoverage(vaccineName), value: inUnit(value, percentage) };
  const fitted = /^(\w+)_fitted_to_(\w+)$/.exec(key);
  if (fitted) {
    const label = d.fittedTo(entryOf<string>(d.levers, fitted[1]) ?? words(fitted[1]), entryOf<string>(t.quantities.fitTargets, fitted[2]) ?? words(fitted[2]).toLowerCase());
    return { label, value: fitted[1] === "behavior_response" ? percentage(Number(value) * 100) : fmtValue(value) };      // the response's scale is a share
  }
  const chosen = /^(?:ref|web):(\w+)$/.exec(key);
  if (chosen) {
    // follow-up spec 9.4: a literature reference the participant chose, its value in the unit it was applied in;
    // disease scope: for a disease outside the database, a web value the participant confirmed
    const unit = entryOf<string>(REFERENCE_UNITS, chosen[1]);
    const parameter = parameterLabel(t, chosen[1]);
    return { label: key.startsWith("web:") ? d.fromWeb(parameter) : d.fromLiterature(parameter), value: unit && typeof value === "number" ? formatQuantity(t, value, unit) : fmtValue(value) };
  }
  const spec = entryOf<FieldSpec>(FIELDS, key);
  if (!spec) return { label: words(key), value: fmtValue(value) };
  const label = d.fields[key as FieldKey];
  if (spec.kind === "fit") return { label, value: fitFieldText(t, value) };
  if (spec.kind === "calibration") return { label, value: calibrationFieldText(t, value) };
  if (spec.kind === "interventions" && Array.isArray(value)) return { label, value: t.quantities.names(value.map((i) => interventionName(t, String((i as { type?: unknown })?.type ?? "?"), (i as { layer?: unknown })?.layer))) };
  if (spec.kind === "intervention_keys" && Array.isArray(value)) {
    return { label, value: t.quantities.names(value.map((k) => { const [type, layer] = String(k).split(":"); return interventionName(t, type, layer); })) };
  }
  if (spec.kind === "age") return { label, value: ageStructure(t, value) };
  if (spec.kind === "network") return { label, value: entryOf<string>(d.networks, String(value)) ?? String(value).replace(/_/g, "-") };
  if (spec.kind === "contacts") return { label, value: contactsSourceLabel(t, String(value)) };
  if (spec.kind === "age_source") return { label, value: entryOf<string>(t.parameters.ageSources, String(value)) ?? String(value) };
  if (spec.kind === "percent_of_one") return { label, value: percentage(Number(value) * 100) };
  if (spec.kind === "flag") return { label, value: typeof value === "boolean" ? d.flags[value ? "true" : "false"] : fmtValue(value) };
  if (spec.kind === "note") return { label, value: fmtValue(value), stored: true };
  if (spec.kind === "reduction") return { label, value: percentage(Math.round((1 - Number(value)) * 1000) / 10) };          // a factor of 0.53 is a reduction of 47%
  if (spec.unit === "own") return { label, value: inUnit(value, entryOf<(n: number) => string>(d.values, key)) };
  return { label, value: spec.unit ? inUnit(value, t.quantities.units[spec.unit]) : fmtValue(value) };
}
