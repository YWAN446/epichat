/**
 * Words for what the details panel shows: country names for ISO3 codes, the
 * literature parameters and their units, and the fields the data tools apply.
 * Values are formatted the way the Python app prints them (lib/sim/pyformat).
 * The builders take the catalogue first: the screen passes the page's, the tools, the report and the script pass `en`.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { libraryModel } from "@/lib/sim/library";
import names from "@/data/country_names.json";
import type { Duration, Seed, SimParams } from "@/lib/sim/params";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import type { ConfigPayload, DataPayload, PopulationView } from "@/lib/tools/types";

const NAMES = names as Record<string, string>;

/** The data sources, by the field's source key. */
export const SOURCE_LABELS: Record<DataPayload["source"], string> = {
  un_wpp: "UN World Population Prospects",
  wb_data360: "World Bank Data360",
  unicef: "WHO/UNICEF immunization estimates",
  who_gho: "WHO Global Health Observatory",                       // conversations stored before its API was retired
  sim_fallback: "Built-in fallback",
  cdc_nis: "CDC National Immunization Survey",
};

/** The UN's English name for an ISO3 code; the code itself when it is not a UN location. */
/** Which data source a citation came from, by its address. Citations stay English in this version: this matches English citation text. */
export function sourceOfCitation(citation: string): string {
  const url = citation.toLowerCase();
  if (url.includes("population.un.org") || url.includes("un wpp")) return SOURCE_LABELS.un_wpp;
  if (url.includes("data.cdc.gov")) return SOURCE_LABELS.cdc_nis;
  if (url.includes("unicef")) return SOURCE_LABELS.unicef;
  if (url.includes("who.int")) return SOURCE_LABELS.who_gho;
  if (url.includes("worldbank") || url.includes("data360") || url.startsWith("wb ")) return SOURCE_LABELS.wb_data360;
  return en.parameters.populationView.source;
}

export function countryName(iso3: string): string {
  return NAMES[iso3.trim().toUpperCase()] ?? iso3;
}

/** snake_case to a sentence-case phrase. */
function words(key: string): string {
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The entry of a record by a key that comes from data, or undefined for a key it does not name (never a property of every object). */
export function entryOf<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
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

/** The rows of the Scenario section and of the report's "What was modelled", by their id (t.parameters.scenario names each). */
export type ViewRowId = "disease" | "model" | "country" | "population" | "agents" | "duration" | "r0" | "infectious_period" | "exposed_period" | "interventions" | "fitted_to" | "calibrated_to" | "ran_as";
/** A row of words: the code finds a row by its id, a person reads its label. */
export type ViewRow = { id: ViewRowId; label: string; value: string };

/** The kinds of intervention, each by its name in the page's language; a kind the catalogue does not know by its own name. */
const interventionKinds = (t: Catalogue, kinds: string[]): string =>
  kinds.length > 0 ? t.quantities.list(kinds.map((kind) => entryOf<string>(t.parameters.interventionTypes, kind) ?? kind)) : t.parameters.values.none;

/** The configuration as rows, shared by the panel's Scenario section and the report. */
export function configurationRows(t: Catalogue, c: ConfigPayload["config"], approxR0: number, diseaseName: string): ViewRow[] {
  const label = t.parameters.scenario;
  return [
    { id: "disease", label: label.disease, value: diseaseName },
    { id: "model", label: label.model, value: modelLabel(t, c) },
    { id: "country", label: label.country, value: c.country ? countryName(c.country) : "—" },
    { id: "agents", label: label.agents, value: c.compartmental ? t.parameters.values.noAgents : commaInt(c.n_agents) },
    { id: "duration", label: label.duration, value: formatQuantity(t, c.sim_dur_years, "years") },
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
    { id: "country", label: label.country, value: c.country ? countryName(c.country) : "—" },
    { id: "duration", label: label.duration, value: formatQuantity(t, c.sim_dur_years, "years") },
    { id: "interventions", label: label.interventions, value: interventionKinds(t, c.interventions) },
  ];
}

/**
 * EpiChat's own words in a population's place and source (lib/tools/population.ts writes them in English, and a stored payload
 * keeps them so) in the page's language; a source's own title, a place's name, stay as they are.
 */
function ownPopulationWords(t: Catalogue, view: PopulationView): { place: string; origin: string } {
  const english = en.parameters.populationView;
  const own = t.parameters.populationView;
  const origin = view.origin === english.user ? own.user : view.origin === english.countryTotal ? own.countryTotal : view.origin === english.source ? own.source : view.origin;
  return { place: view.place === english.country ? own.country : view.place, origin };
}

/** Round-1 spec 1: "2,000,000, Example County, Kenya (you set it)", or the country's total and its source. */
export function populationRow(t: Catalogue, view: PopulationView): ViewRow {
  const { place, origin } = ownPopulationWords(t, view);
  return { id: "population", label: t.parameters.scenario.population, value: populationText(t, view.value, place, origin) };
}

/** The population, its place and where it came from. A source title with brackets of its own follows "; source:" so brackets never nest. */
export function populationText(t: Catalogue, value: number, place: string, origin: string): string {
  return /[()]/.test(origin) ? t.quantities.population.sourced(value, place, origin) : t.quantities.population.inBrackets(value, place, origin);
}

/** Round-1 spec 1: what stays national in an area scenario; null for the whole country. The country keeps its English name for now. */
export function nationalNote(t: Catalogue, view: PopulationView, iso3: string): string | null {
  if (view.national) return null;
  const n = t.quantities.national;
  const country = countryName(iso3);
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

const AGE_SOURCE_LABELS: Record<string, string> = en.parameters.ageSources;

export function networkLabel(t: Catalogue, n: SimParams["network"]): string {
  return entryOf<string>(t.quantities.networks, n.network_type) ?? n.network_type.replace(/_/g, "-");
}

/** "illustrative default (not a country's)", "Prem 2021, Kenya" or "user-set" (Part 2, 5.3). A published matrix is named as cited. */
export function contactsSourceLabel(t: Catalogue, source: string): string {
  if (source === "polymod_default") return t.quantities.contactSources.illustrative;
  const prem = /^prem_(2021|2017):([A-Z]{3})$/.exec(source);
  if (prem) return `Prem ${prem[1]}, ${countryName(prem[2])}`;
  return source === "user" ? t.quantities.contactSources.user : source;
}

const LEVER_NAMES: Record<string, string> = { beta: "Transmission rate", network_beta: "Network multiplier", rel_sus_cv: "Variation in susceptibility", behavior_response: "Behaviour response" };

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
 * A line is a list of whole parts (the catalogue's quantities.list joins them).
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
      return t.quantities.list([
        ...headWithWindow(t, head, i.start_day, i.end_day),
        ...(i.efficacy < 1 ? [v.efficacy(share(i.efficacy))] : []),
        ...(i.age_min !== null || i.age_max !== null ? [agesText(t, i.age_min, i.age_max)] : []),
        ...(i.protection_days !== null ? [v.protection(days(i.protection_days))] : []),
        ...(i.leaky ? [] : [v.allOrNothing]),
      ]);
    }
    if (i.type === "treatment") {
      return t.quantities.list([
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
      return t.quantities.list([
        i.every_days === 1 ? w.testing.everyDay(coverage) : w.testing.every(coverage, days(i.every_days)),
        i.efficacy < 1 ? w.testing.positivesTreatedWithEfficacy(share(i.efficacy)) : w.testing.positivesTreated,
        ...(i.sensitivity < 1 ? [w.testing.sensitivity(share(i.sensitivity))] : []),
        ...(i.specificity < 1 ? [w.testing.specificity(share(i.specificity))] : []),
        ...windowPart(i),
      ]);
    }
    if (i.type === "isolation") {
      return t.quantities.list([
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
      return i.start_day > 0 || i.end_day !== null ? t.quantities.list(headWithWindow(t, line, i.start_day, i.end_day)) : line;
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

type FieldSpec = { label: string; unit?: string; kind?: "percent_of_one" | "reduction" | "age" | "network" | "contacts" | "age_source" | "fit" | "calibration" | "interventions" | "intervention_keys" };

/** WHO routine-immunization indicators, by the prefix of the field the adapter names. */
const VACCINES: Record<string, string> = {
  bcg: "BCG",
  dtp3: "DTP3",
  polio: "Polio (Pol3)",
  hepb3: "Hepatitis B (HepB3)",
  hib3: "Hib3",
  mcv1: "Measles, first dose (MCV1)",
  mcv2: "Measles, second dose (MCV2)",
  rcv1: "Rubella, first dose (RCV1)",
  pcv3: "Pneumococcal (PCV3)",
  rotac: "Rotavirus",
  hpv: "HPV",
  menga: "Meningococcal A (MenA)",
  yfv: "Yellow fever",
  pab: "Tetanus, protected at birth (PAB)",
};

/** Every field the demographics, health-system, and vaccination tools can apply (lib/data, lib/tools). */
const FIELDS: Record<string, FieldSpec> = {
  birth_rate: { label: "Birth rate", unit: "per 1,000 per year" },
  death_rate: { label: "Death rate", unit: "per 1,000 per year" },
  total_population: { label: "Country population" },
  age_structure_pct: { label: "Age structure", kind: "age" },
  network_type: { label: "Contact network", kind: "network" },
  beta_recalibrated_to_hold_r0: { label: "Transmission rate recalibrated to hold R₀" },
  household_size: { label: "Household size", unit: "people" },
  contact_matrix: { label: "Contact matrix", kind: "contacts" },
  age_source: { label: "Age source", kind: "age_source" },
  treatment_capacity: { label: "Treatment capacity", unit: "per 1,000 people" },
  applied_treatment_capacity: { label: "Treatment capacity applied", unit: "people a day" },
  uhc_coverage: { label: "UHC service coverage index", unit: "of 100" },
  applied_vaccine_coverage: { label: "Vaccine coverage applied", kind: "percent_of_one" },
  applied_vaccine_efficacy: { label: "Vaccine efficacy applied", kind: "percent_of_one" },
  applied_to_ages_under: { label: "Coverage applied to people under", unit: "years" },
  behavior_response_min_factor: { label: "Strongest reduction by the behaviour response", kind: "reduction" },
  fit: { label: "Fit", kind: "fit" },
  calibration: { label: "Calibration", kind: "calibration" },
  interventions: { label: "Interventions set", kind: "interventions" },
  remove_interventions: { label: "Interventions removed", kind: "intervention_keys" },
  tb_incidence: { label: "TB incidence", unit: "per 100,000 per year" },
  malaria_incidence: { label: "Malaria incidence", unit: "per 1,000 at risk per year" },
  hiv_prevalence: { label: "HIV prevalence" },
  diabetes_prevalence: { label: "Diabetes prevalence", unit: "% of adults" },
  hepb_prevalence: { label: "Hepatitis B prevalence", unit: "%" },
};

export function ageStructure(t: Catalogue, value: unknown): string {
  if (typeof value !== "object" || value === null) return fmtValue(value);
  return t.quantities.list(Object.entries(value as Record<string, unknown>).map(([band, share]) => t.quantities.ageBand(band.replace("-", "–"), Math.round(Number(share)))));
}

/** "contact reduction (school)" for "contact_reduction:school" or an entry with a layer; "vaccine" otherwise. */
function interventionName(type: string, layer?: unknown): string {
  const name = type.replace(/_/g, " ");
  return layer && layer !== "all" ? `${name} (${layer})` : name;
}

function fitFieldText(value: unknown): string {
  if (value === null || value === undefined) return "cleared";
  const f = value as { target?: string; value?: number; value_in_agents?: number };
  if (typeof f.target !== "string" || typeof f.value !== "number") return fmtValue(value);
  if (typeof f.value_in_agents === "number") {
    const written = `${commaInt(f.value)} people (${commaInt(f.value_in_agents)} agents)`;
    return entryOf<(value: string) => string>(en.quantities.fit, f.target)?.(written) ?? `${f.target} ${written}`;
  }
  return fitText(en, f.target, f.value);
}

/** What a configure call set of a calibration: "12 counts, weekly, 30% of infections reported, fitting the seed". */
function calibrationFieldText(value: unknown): string {
  if (value === null || value === undefined) return "ended";
  const c = value as Record<string, unknown>;
  const parts = [
    typeof c.cases === "string" ? (typeof c.deaths === "string" ? `${c.cases} of cases` : c.cases) : null,
    typeof c.deaths === "string" ? `${c.deaths} of deaths` : null,
    typeof c.case_delay_days === "number" ? (c.case_delay_days > 0 ? `cases reported ${plain(c.case_delay_days)} days after infection${typeof c.case_delay_sd_days === "number" ? ` (sd ${plain(c.case_delay_sd_days)})` : ""}` : "no case delay") : null,
    typeof c.death_reporting_rate === "number" ? `${plain(c.death_reporting_rate * 100)}% of deaths reported` : null,
    typeof c.death_delay_days === "number" ? (c.death_delay_days > 0 ? `deaths ${plain(c.death_delay_days)} days after the infectious period${typeof c.death_delay_sd_days === "number" ? ` (sd ${plain(c.death_delay_sd_days)})` : ""}` : "no death delay") : null,
    typeof c.period_days === "number" ? (c.period_days === 7 ? "weekly" : c.period_days === 1 ? "daily" : `every ${c.period_days} days`) : null,
    typeof c.start_day === "number" ? `from day ${c.start_day}` : null,
    typeof c.reporting_rate === "number" ? `${plain(c.reporting_rate * 100)}% of infections reported` : null,
    ...([["fit_reporting_rate", "the reporting rate"], ["fit_seed", "the seed"], ["fit_start", "the start day"], ["fit_death_delay", "the delay of the reported deaths"]] as const).map(([key, name]) => (c[key] === true ? `fitting ${name}` : c[key] === false ? `not fitting ${name}` : null)),
    c.interval === false ? "no interval" : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(", ") : "set";
}

/** The simulation's unit of each database parameter a chosen reference sets (lib/tools/chosenReference.ts converts into it). */
const REFERENCE_UNITS: Record<string, string> = { incubation_days: "days", infectious_days: "days", immunity_duration: "days", fatality_rate: "fraction", asymptomatic_fraction: "fraction", past_infection: "fraction" };

/** A label and a readable value for a field a data tool applied; unknown fields fall back to the key in words. */
export function describeField(key: string, value: unknown): { label: string; value: string } {
  const vaccine = /^([a-z0-9]+)_coverage$/.exec(key);
  if (vaccine && VACCINES[vaccine[1]]) return { label: `${VACCINES[vaccine[1]]} coverage`, value: `${fmtValue(value)}%` };
  const fitted = /^(\w+)_fitted_to_(\w+)$/.exec(key);
  if (fitted) {
    const label = `${LEVER_NAMES[fitted[1]] ?? words(fitted[1])} fitted to ${entryOf<string>(en.quantities.fitTargets, fitted[2]) ?? words(fitted[2]).toLowerCase()}`;
    return { label, value: fitted[1] === "behavior_response" ? `${plain(Number(value) * 100)}%` : fmtValue(value) };      // the response's scale is a share
  }
  const chosen = /^(?:ref|web):(\w+)$/.exec(key);
  if (chosen) {
    // follow-up spec 9.4: a literature reference the participant chose, its value in the unit it was applied in;
    // disease scope: for a disease outside the database, a web value the participant confirmed
    const unit = REFERENCE_UNITS[chosen[1]];
    return { label: `${parameterLabel(en, chosen[1])} (${key.startsWith("web:") ? "web source" : "literature"})`, value: unit && typeof value === "number" ? formatQuantity(en, value, unit) : fmtValue(value) };
  }
  const spec = FIELDS[key];
  if (!spec) return { label: words(key), value: fmtValue(value) };
  if (spec.kind === "fit") return { label: spec.label, value: fitFieldText(value) };
  if (spec.kind === "calibration") return { label: spec.label, value: calibrationFieldText(value) };
  if (spec.kind === "interventions" && Array.isArray(value)) return { label: spec.label, value: value.map((i) => interventionName(String((i as { type?: unknown })?.type ?? "?"), (i as { layer?: unknown })?.layer)).join(", ") };
  if (spec.kind === "intervention_keys" && Array.isArray(value)) return { label: spec.label, value: value.map((k) => { const [type, layer] = String(k).split(":"); return interventionName(type, layer); }).join(", ") };
  if (spec.kind === "age") return { label: spec.label, value: ageStructure(en, value) };
  if (spec.kind === "network") return { label: spec.label, value: String(value).replace(/_/g, "-") };
  if (spec.kind === "contacts") return { label: spec.label, value: contactsSourceLabel(en, String(value)) };
  if (spec.kind === "age_source") return { label: spec.label, value: AGE_SOURCE_LABELS[String(value)] ?? String(value) };
  if (spec.kind === "percent_of_one") return { label: spec.label, value: `${plain(Number(value) * 100)}%` };
  if (spec.kind === "reduction") return { label: spec.label, value: `${plain(Math.round((1 - Number(value)) * 1000) / 10)}%` };          // a factor of 0.53 is a reduction of 47%
  if (!spec.unit) return { label: spec.label, value: fmtValue(value) };
  return { label: spec.label, value: `${fmtValue(value)}${spec.unit.startsWith("%") ? "" : " "}${spec.unit}` };
}
