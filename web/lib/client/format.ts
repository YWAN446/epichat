/**
 * Words for what the details panel shows: country names for ISO3 codes, the
 * literature parameters and their units, and the fields the data tools apply.
 * Values are formatted the way the Python app prints them (lib/sim/pyformat).
 */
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
  return "Source";
}

export function countryName(iso3: string): string {
  return NAMES[iso3.trim().toUpperCase()] ?? iso3;
}

const PARAMETER_LABELS: Record<string, string> = {
  past_infection: "Immune from past infection",
  r0: "R₀",
  incubation_days: "Incubation period",
  infectious_days: "Infectious period",
  fatality_rate: "Case fatality",
  average_contacts_daily: "Contacts per day",
  immunity_duration: "Immunity duration",
  asymptomatic_fraction: "Asymptomatic share",
};

/** snake_case to a sentence-case phrase. */
function words(key: string): string {
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function parameterLabel(name: string): string {
  return PARAMETER_LABELS[name] ?? words(name);
}

const plain = (value: number): string => fmtValue(value);
const PERIODS = new Set(["days", "weeks", "months", "years"]);

/** 15 (dimensionless), "10 days", "1 day", "0.1%" for a fraction, "15%" for a percentage. */
export function formatQuantity(value: number, unit?: string): string {
  if (unit === undefined || unit === "dimensionless") return plain(value);
  if (unit === "fraction") return `${plain(value * 100)}%`;
  if (unit === "percentage") return `${plain(value)}%`;
  if (PERIODS.has(unit)) return `${plain(value)} ${value === 1 ? unit.slice(0, -1) : unit}`;
  return `${plain(value)} ${unit}`;
}

/** What stands in the Agents row of a compartmental run. */
export const NO_AGENTS = "not used: a compartmental run is on the whole population";

const modelLabel = (c: ConfigPayload["config"]): string => libraryModel(c.library)?.label ?? c.disease_type.toUpperCase();

/** A row of words: the code finds a row by its id, a person reads its label. */
export type ViewRow = { id: string; label: string; value: string };

/** The configuration as rows, shared by the panel's Scenario section and the report. */
export function configurationRows(c: ConfigPayload["config"], approxR0: number, diseaseName: string): ViewRow[] {
  return [
    { id: "disease", label: "Disease", value: diseaseName },
    { id: "model", label: "Model", value: modelLabel(c) },
    { id: "country", label: "Country", value: c.country ? countryName(c.country) : "—" },
    { id: "agents", label: "Agents", value: c.compartmental ? NO_AGENTS : commaInt(c.n_agents) },
    { id: "duration", label: "Duration", value: formatQuantity(c.sim_dur_years, "years") },
    { id: "r0", label: "R₀ (approx.)", value: approxR0.toFixed(1) },
    // a library model keeps its own durations (the Parameters section and the report's table list them)
    ...(c.library ? [] : [{ id: "infectious_period", label: "Infectious period", value: formatQuantity(c.dur_inf, "days") }]),
    ...(c.dur_exp && !c.library ? [{ id: "exposed_period", label: "Exposed period", value: formatQuantity(c.dur_exp, "days") }] : []),
    { id: "interventions", label: "Interventions", value: c.interventions.length > 0 ? c.interventions.join(", ") : "none" },
  ];
}

/** What is being modelled, for the panel's Scenario section: the values live in Parameters. */
export function scenarioRows(c: ConfigPayload["config"], diseaseName: string): ViewRow[] {
  return [
    { id: "disease", label: "Disease", value: diseaseName },
    { id: "model", label: "Model", value: modelLabel(c) },
    { id: "country", label: "Country", value: c.country ? countryName(c.country) : "—" },
    { id: "duration", label: "Duration", value: formatQuantity(c.sim_dur_years, "years") },
    { id: "interventions", label: "Interventions", value: c.interventions.length > 0 ? c.interventions.join(", ") : "none" },
  ];
}

/** Round-1 spec 1: "2,000,000, Example County, Kenya (you set it)", or the country's total and its source. */
export function populationRow(view: PopulationView): ViewRow {
  return { id: "population", label: "Population", value: populationText(view.value, view.place, view.origin) };
}

/** The population, its place and where it came from. A source title with brackets of its own follows "; source:" so brackets never nest. */
export function populationText(value: number, place: string, origin: string): string {
  return /[()]/.test(origin) ? `${commaInt(value)}, ${place}; source: ${origin}` : `${commaInt(value)}, ${place} (${origin})`;
}

/** Round-1 spec 1: what stays national in an area scenario; null for the whole country. */
export function nationalNote(view: PopulationView, iso3: string): string | null {
  if (view.national) return null;
  const country = `${countryName(iso3)}'s national figures`;
  if (view.ownAges && view.ownCoverage) return `The ages and vaccination coverage are the area's own; contact patterns are ${country}.`;
  if (view.ownAges) return `The ages are the area's own; contact patterns and vaccination coverage are ${country}.`;
  if (view.ownCoverage) return `The vaccination coverage is the area's own; ages and contact patterns are ${country}.`;
  return `Ages, contact patterns and vaccination coverage are ${country}.`;
}

/** "8 days", or "8 days, gamma (sd 2.4)" for a distributed period. */
export function durationText(d: Duration): string {
  const mean = formatQuantity(d.mean_days, "days");
  return d.dist === "constant" ? mean : `${mean}, ${d.dist} (sd ${fmtValue(d.sd_days ?? 0)})`;
}

/** "1%", "20 people", "20 people on day 5" (round-1 spec 3: a count is people). */
/** Infections brought in from outside (disease.imports_per_day): people a day, or one every so many days below one a day. */
export function importsText(perDay: number): string {
  if (!(perDay > 0)) return "none";
  if (perDay >= 1) return `${fmtValue(Number(perDay.toPrecision(3)))} a day, from outside`;
  const every = 1 / perDay;
  return `1 every ${fmtValue(Number(every.toPrecision(2)))} days, from outside`;
}

export function seedText(s: Seed): string {
  const size = s.mode === "count" ? `${commaInt(s.value)} people` : formatQuantity(s.value, "fraction");
  return s.day > 0 ? `${size} on day ${fmtValue(s.day)}` : size;
}

export const AGE_SOURCE_LABELS: Record<string, string> = { default: "Starsim's default ages", shares: "the three shares", un_wpp: "UN WPP 2024 pyramid" };

export function networkLabel(n: SimParams["network"]): string {
  return n.network_type === "hybrid" ? "hybrid (households, schools, workplaces, community)" : n.network_type.replace(/_/g, "-");
}

/** "POLYMOD default (European)", "Prem 2021, Kenya" or "user-set" (Part 2, 5.3). */
export function contactsSourceLabel(source: string): string {
  if (source === "polymod_default") return "illustrative default (not a country's)";
  const prem = /^prem_(2021|2017):([A-Z]{3})$/.exec(source);
  if (prem) return `Prem ${prem[1]}, ${countryName(prem[2])}`;
  return source === "user" ? "user-set" : source;
}

/** How Starsim ran a scenario (stats.solver), in plain words for every reader: a compartmental model (deterministic, run once) or agents. */
export const SOLVER_LABELS: Record<"ode" | "abm", string> = { ode: "a compartmental model", abm: "agents (simulated people)" };

const FIT_TARGET_LABELS: Record<string, string> = { attack_rate: "attack rate", peak_day: "peak day", peak_infections: "peak infected" };
export const LEVER_LABELS: Record<string, string> = {
  "disease.beta": "the transmission rate",
  "network.network_beta": "the network multiplier",
  "disease.rel_sus_cv": "the variation in susceptibility",
  "behavior_response.scale": "the behaviour response",
};
const LEVER_NAMES: Record<string, string> = { beta: "Transmission rate", network_beta: "Network multiplier", rel_sus_cv: "Variation in susceptibility", behavior_response: "Behaviour response" };
const LAYER_WORDS: Record<string, string> = { all: "All", household: "Household", school: "School", work: "Workplace", community: "Community" };

/** A fit outcome in its unit: "30%" for an attack rate, "60" for a peak day, "500 agents" for a peak size (Part 2, 7.7). */
export function fitValueText(target: string, value: number): string {
  if (target === "attack_rate") return formatQuantity(value, "fraction");
  if (target === "peak_day") return fmtValue(value);
  return `${commaInt(value)} people`;                                 // round-1 spec 3: a peak-size target is people
}

/** "attack rate 30%", "peak day 60", "peak infections 500 agents". */
export function fitText(target: string, value: number): string {
  return `${FIT_TARGET_LABELS[target] ?? words(target).toLowerCase()} ${fitValueText(target, value)}`;
}

/** " from day 30" (open), " on day 0" (one day) or ", days 10–40" (a window), as the suffix of an intervention line. */
function windowText(start: number, end: number | null): string {
  if (end === null) return ` from day ${fmtValue(start)}`;
  return end === start ? ` on day ${fmtValue(start)}` : `, days ${fmtValue(start)}–${fmtValue(end)}`;
}

/** "9 months", "1 year", "5 years", "18 months". */
function monthsText(months: number): string {
  if (months === 0) return "birth";
  if (months % 12 !== 0) return `${fmtValue(months)} months`;
  return months === 12 ? "1 year" : `${fmtValue(months / 12)} years`;
}

function agesText(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `ages ${fmtValue(min)}–${fmtValue(max)}`;
  return min !== null ? `ages ${fmtValue(min)} and over` : `ages under ${fmtValue(max)}`;
}

/** "from day 30 to day 72", or "from day 30" when the reduction runs to the end. */
function spanText(start: number, end: number | null): string {
  return end === null ? `from day ${fmtValue(start)}` : `from day ${fmtValue(start)} to day ${fmtValue(end)}`;
}

/**
 * One line per intervention (Part 2, 7.1): "Vaccination campaign: 70% coverage, days 10–40, efficacy 80%, ages 5–17, protection 180 days",
 * "Treatment: 100% coverage, capacity 20 people a day, after 3 days, efficacy 70%, half transmissibility while waiting, symptomatic only",
 * "School contacts reduced by 100% from day 30 to day 72", "Transmission reduced by 30% from day 0 to day 90", "Seasonality: amplitude 0.3, shift 0".
 */
export function interventionLines(p: SimParams): string[] {
  return p.interventions.map((i) => {
    const coverage = i.coverage === null ? "coverage not set" : `${formatQuantity(i.coverage, "fraction")} coverage`;
    const efficacy = i.efficacy < 1 ? [`efficacy ${formatQuantity(i.efficacy, "fraction")}`] : [];
    if (i.type === "vaccine") {
      // A day-0 vaccine at full efficacy is disease.initial_immune_frac after validation (spec 18); a listed one has a window or a partial efficacy.
      const routine = i.at_age_months !== null;
      const head = routine
        ? `Routine vaccination: ${i.coverage === null ? "coverage not set" : `${formatQuantity(i.coverage, "fraction")} of each birth cohort`} at ${monthsText(i.at_age_months as number)}${windowText(i.start_day, i.end_day)}`
        : `Vaccination${i.kind === "campaign" ? " campaign" : ""}: ${coverage}${windowText(i.start_day, i.end_day)}`;
      const rest = [
        ...efficacy,
        ...(i.age_min !== null || i.age_max !== null ? [agesText(i.age_min, i.age_max)] : []),
        ...(i.protection_days !== null ? [`protection ${formatQuantity(i.protection_days, "days")}`] : []),
        ...(i.leaky ? [] : ["all-or-nothing"]),
      ];
      return [head, ...rest].join(", ");
    }
    if (i.type === "treatment") {
      const waiting = i.rel_trans_treated < 1 ? [`${i.rel_trans_treated === 0.5 ? "half" : `×${fmtValue(i.rel_trans_treated)}`} transmissibility while waiting`] : [];
      const parts = [
        `Treatment: ${i.coverage === null ? "all cases" : `${formatQuantity(i.coverage, "fraction")} of cases`}`,
        i.capacity === null ? "no capacity limit" : `capacity ${fmtValue(i.capacity)} people a day`,
        i.delay_days > 0 ? `from ${formatQuantity(i.delay_days, "days")} after becoming infectious` : "from when they become infectious",
        ...efficacy,
        ...waiting,
        ...(i.symptomatic_only ? ["symptomatic only"] : []),
      ];
      const window = i.start_day > 0 || i.end_day !== null ? windowText(i.start_day, i.end_day).replace(/^, /, "").trim() : "";
      return window ? `${parts.join(", ")}, ${window}` : parts.join(", ");
    }
    if (i.type === "testing") {
      const parts = [
        `Testing: ${formatQuantity(i.coverage ?? 0, "fraction")} of people ${i.every_days === 1 ? "every day" : `every ${formatQuantity(i.every_days, "days")}`}`,
        `positives treated${i.efficacy < 1 ? ` (efficacy ${formatQuantity(i.efficacy, "fraction")})` : ""}`,
        ...(i.sensitivity < 1 ? [`sensitivity ${formatQuantity(i.sensitivity, "fraction")}`] : []),
        ...(i.specificity < 1 ? [`specificity ${formatQuantity(i.specificity, "fraction")}`] : []),
      ];
      const window = i.start_day > 0 || i.end_day !== null ? windowText(i.start_day, i.end_day).replace(/^, /, "").trim() : "";
      return window ? `${parts.join(", ")}, ${window}` : parts.join(", ");
    }
    if (i.type === "isolation") {
      const parts = [
        `Isolation: ${formatQuantity(i.coverage ?? 0, "fraction")} of cases`,
        i.delay_days > 0 ? `from ${formatQuantity(i.delay_days, "days")} after becoming infectious` : "from when they become infectious",
        i.efficacy < 1 ? `cuts what they pass on by ${formatQuantity(i.efficacy, "fraction")}` : "they pass on nothing while isolated",
        ...(i.symptomatic_only ? ["symptomatic only"] : []),
      ];
      const window = i.start_day > 0 || i.end_day !== null ? windowText(i.start_day, i.end_day).replace(/^, /, "").trim() : "";
      return window ? `${parts.join(", ")}, ${window}` : parts.join(", ");
    }
    if (i.type === "contact_reduction") return `${LAYER_WORDS[i.layer] ?? words(i.layer)} contacts reduced by ${formatQuantity(i.scale, "fraction")} ${spanText(i.start_day, i.end_day)}`;
    if (i.type === "transmission_reduction") return `Transmission reduced by ${formatQuantity(i.scale, "fraction")} ${spanText(i.start_day, i.end_day)}`;
    if (i.type === "behavior_response") {
      // follow-up spec 5.5: people being careful as infections rise; the window only when it has one
      const window = i.start_day > 0 || i.end_day !== null ? windowText(i.start_day, i.end_day) : "";
      return `Behaviour response: transmission falls by up to ${formatQuantity(i.scale, "fraction")} as infections rise (half of that at ${formatQuantity(i.half_prevalence, "fraction")} infectious, ${fmtValue(i.memory_days)}-day memory)${window}`;
    }
    return `Seasonality: amplitude ${fmtValue(i.scale)}, shift ${fmtValue(i.shift)}`;
  });
}

/** "12–18", "7–21 days", "0.1–0.3%": the unit once, at the end. */
export function formatRange(min: number, max: number, unit?: string): string {
  if (min === max) return formatQuantity(min, unit);
  if (unit === undefined || unit === "dimensionless") return `${plain(min)}–${plain(max)}`;
  if (unit === "fraction") return `${plain(min * 100)}–${plain(max * 100)}%`;
  if (unit === "percentage") return `${plain(min)}–${plain(max)}%`;
  return `${plain(min)}–${plain(max)} ${unit}`;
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

export function ageStructure(value: unknown): string {
  if (typeof value !== "object" || value === null) return fmtValue(value);
  return Object.entries(value as Record<string, unknown>)
    .map(([band, share]) => `${band.replace("-", "–")}: ${Math.round(Number(share))}%`)
    .join(", ");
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
  if (typeof f.value_in_agents === "number") return `${FIT_TARGET_LABELS[f.target] ?? f.target} ${commaInt(f.value)} people (${commaInt(f.value_in_agents)} agents)`;
  return fitText(f.target, f.value);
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
    const label = `${LEVER_NAMES[fitted[1]] ?? words(fitted[1])} fitted to ${FIT_TARGET_LABELS[fitted[2]] ?? words(fitted[2]).toLowerCase()}`;
    return { label, value: fitted[1] === "behavior_response" ? `${plain(Number(value) * 100)}%` : fmtValue(value) };      // the response's scale is a share
  }
  const chosen = /^(?:ref|web):(\w+)$/.exec(key);
  if (chosen) {
    // follow-up spec 9.4: a literature reference the participant chose, its value in the unit it was applied in;
    // disease scope: for a disease outside the database, a web value the participant confirmed
    const unit = REFERENCE_UNITS[chosen[1]];
    return { label: `${parameterLabel(chosen[1])} (${key.startsWith("web:") ? "web source" : "literature"})`, value: unit && typeof value === "number" ? formatQuantity(value, unit) : fmtValue(value) };
  }
  const spec = FIELDS[key];
  if (!spec) return { label: words(key), value: fmtValue(value) };
  if (spec.kind === "fit") return { label: spec.label, value: fitFieldText(value) };
  if (spec.kind === "calibration") return { label: spec.label, value: calibrationFieldText(value) };
  if (spec.kind === "interventions" && Array.isArray(value)) return { label: spec.label, value: value.map((i) => interventionName(String((i as { type?: unknown })?.type ?? "?"), (i as { layer?: unknown })?.layer)).join(", ") };
  if (spec.kind === "intervention_keys" && Array.isArray(value)) return { label: spec.label, value: value.map((k) => { const [type, layer] = String(k).split(":"); return interventionName(type, layer); }).join(", ") };
  if (spec.kind === "age") return { label: spec.label, value: ageStructure(value) };
  if (spec.kind === "network") return { label: spec.label, value: String(value).replace(/_/g, "-") };
  if (spec.kind === "contacts") return { label: spec.label, value: contactsSourceLabel(String(value)) };
  if (spec.kind === "age_source") return { label: spec.label, value: AGE_SOURCE_LABELS[String(value)] ?? String(value) };
  if (spec.kind === "percent_of_one") return { label: spec.label, value: `${plain(Number(value) * 100)}%` };
  if (spec.kind === "reduction") return { label: spec.label, value: `${plain(Math.round((1 - Number(value)) * 1000) / 10)}%` };          // a factor of 0.53 is a reduction of 47%
  if (!spec.unit) return { label: spec.label, value: fmtValue(value) };
  return { label: spec.label, value: `${fmtValue(value)}${spec.unit.startsWith("%") ? "" : " "}${spec.unit}` };
}
