import { z } from "zod";
import { countryName, fitText } from "@/lib/client/format";
import { en } from "@/lib/i18n/catalogue/en";
import type { PreviousRun } from "@/lib/db/runs";
import { lookup, resolveDisease, type ParameterName } from "@/lib/disease/db";
import { CalibrationSchema, DELAY_FIT_CV, InterventionSchema, FitSchema, MAX_AGENTS, R0UnreachableError, approxR0, isRoutineVaccine, isV1Vaccine, recalibrateBeta, assumedTreatmentDelay, routineAgeMonths, validateParams, withR0, type Duration, type Intervention, type SimParams } from "@/lib/sim/params";
import { changedPaths, setPath, type PathChange } from "@/lib/sim/paths";
import { commaInt, fmtValue, pyRound } from "@/lib/sim/pyformat";
import { defaultOf } from "@/lib/sim/registry";
import { AGENT_CODES, recommendSolver } from "@/lib/sim/solver";
import { FIT_RUNS, compartmentalDefaultStart, defaultSharePeople, defaultStartView, isDefaultShare, popScaleFor, ruleView, runCost, runCount, scalingPopulation, smallSeed, willRunAsAgents } from "@/lib/sim/units";
import { referenceHref } from "@/lib/client/references";
import { US_STATE_AGES, findUnit, hasUnits, isStateAges, stateShares } from "@/lib/data/adminUnits";
import { countryDemographics, sharesFor } from "@/lib/data/countryDemographics";
import { resolved } from "@/lib/data/types";
import { BUNDLED_PYRAMID } from "./fetchDemographics";
import { applyAdvanced } from "./advanced";
import { REFERENCE_TARGETS, chosenReference, isParameter, type ChosenReference } from "./chosenReference";
import { configView } from "./configView";
import { durationFor, type DurationName } from "./durations";
import { matchedLevers } from "./options";
import { calibrationWarnings, errorOutcome, firstInfections, given, paramWarnings, scenarioDisease, upsertIntervention } from "./shared";
import { layerProblem } from "./contactSettings";
import { PAST_INFECTION_FIELD, chosenSources, near, pruneReferences, referenceNotes, sameUrl, scenarioReferences, scenarioSources } from "./sources";
import { populationView } from "./population";
import { fittedR0Text } from "@/lib/sim/calibration";
import { carryOverScenario, isUntouched, resetScenario, type Area, type ToolDeps, type ToolOutcome } from "./types";

const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish();

/** What the calibration field takes; the population and the seed in people are filled when a run starts. */
const CALIBRATION_INPUT = ["cases", "deaths", "death_reporting_rate", "death_delay_days", "death_delay_sd_days", "case_delay_days", "case_delay_sd_days", "period_days", "start_day", "reporting_rate", "fit_reporting_rate", "fit_seed", "fit_start", "fit_death_delay", "interval"];

/** The database disease each library model is for. */
const LIBRARY_DISEASE: Record<string, string> = { covid: "covid19" };

export const ConfigureSimulationInput = z.strictObject({
  disease: opt(z.string()),
  country_iso3: opt(z.string()),
  model: opt(z.string()),
  disease_type: opt(z.string()),
  library: opt(z.enum(["covid", "none"])),
  n_agents: opt(z.number()),
  sim_dur_years: opt(z.number()),
  r0: opt(z.number()),
  dur_inf_days: opt(z.number()),
  dur_exp_days: opt(z.number()),
  dur_immune_days: opt(z.number()),
  p_death: opt(z.number()),
  p_asymp: opt(z.number()),
  seed_fraction: opt(z.number()),
  seed_count: opt(z.number()),
  vaccine_coverage: opt(z.number()),
  past_infection: opt(z.strictObject({ share: z.number(), min_age: opt(z.number().int()), source_title: opt(z.string()), source_url: opt(z.string()), year: opt(z.number().int()) })),
  vaccine_start_day: opt(z.number()),
  treatment_capacity: opt(z.number()),
  seasonality_scale: opt(z.number()),
  network_type: opt(z.string()),
  household_size: opt(z.number()),
  interventions: opt(z.array(z.record(z.string(), z.unknown()))),
  remove_interventions: opt(z.array(z.string())),
  fit: z.record(z.string(), z.unknown()).nullable().optional(),
  calibration: z.record(z.string(), z.unknown()).nullable().optional(),
  use_reference: opt(z.strictObject({ parameter: z.string(), index: z.number(), disease: opt(z.string()), value: opt(z.number()) })),
  web_values: opt(z.array(z.strictObject({ parameter: z.string(), value: z.number(), source_title: z.string(), source_url: z.string(), year: opt(z.number()) }))),
  advanced: opt(z.record(z.string(), z.unknown())),
  start_new_scenario: opt(z.boolean()),
  solver: opt(z.enum(["abm", "ode"])),
  area: opt(z.strictObject({ name: z.string(), population: opt(z.number()), source_title: opt(z.string()), source_url: opt(z.string()) })),
  clear_area: opt(z.boolean()),
});
export type ConfigureSimulationArgs = z.infer<typeof ConfigureSimulationInput>;

type Obj = Record<string, unknown>;
/** The country's bundled age shares for a year, or null when the tables do not have the country. */
const sharesOf = (iso3: string, year: number): [number, number, number] | null => {
  const bundled = countryDemographics(iso3);
  return bundled ? sharesFor(bundled, year) : null;
};
/** A value for a disease outside the database, found on the web and confirmed by the user, in the simulation's unit. */
export const PAST_INFECTION_DESCRIPTION = "Share immune from past infection, found by web search and confirmed by the user";

type WebValue = { parameter: ParameterName; value: number; title: string; url: string; year?: number };
export const WEB_VALUE_DESCRIPTION = "Found by web search and confirmed by the user";
type DurationField = "dur_inf_days" | "dur_exp_days" | "dur_immune_days";
const DURATION_FIELDS: [DurationName, DurationField][] = [["dur_inf", "dur_inf_days"], ["dur_exp", "dur_exp_days"], ["dur_immune", "dur_immune_days"]];
/** A relative change of R0 above this is worth a warning. */
const R0_TOLERANCE = 0.01;

const block = (base: Obj, key: string): Obj => {
  if (typeof base[key] !== "object" || base[key] === null) base[key] = {};
  return base[key] as Obj;
};

/**
 * Ported from epichat/agent.py configure_simulation, on schema v2 with the
 * field names of spec 9.1, the advanced patch (applied after the fields,
 * validated once), `changed`, start_new_scenario, and the gamma defaults of
 * spec 7.3.
 */
const noted = (references: Record<string, string> | undefined) => (references ? { references } : {});

/**
 * The scenario with its fit ended and the value the fitted run found written into the lever, or null when the last run was not a
 * run of this fit (another target, value or lever, or no fit at all).
 */
function keepFittedValue(params: SimParams, previous: PreviousRun): { params: SimParams; note: string } | null {
  const fit = params.run.fit;
  const ran = previous.effectiveParams.run?.fit;
  const found = previous.stats.fit;
  if (!fit || !ran || !found || ran.target !== fit.target || ran.lever !== fit.lever || !near(ran.value, fit.value) || found.lever !== fit.lever) return null;
  const body = structuredClone(params) as unknown as Obj;
  (body.run as Obj).fit = null;
  if (fit.lever === "behavior_response.scale") {
    const response = (body.interventions as Obj[]).find((i) => i.type === "behavior_response");
    if (!response) return null;
    response.scale = found.value;
  } else {
    setPath(body, fit.lever, found.value);
  }
  const validated = validateParams(body);
  if (!validated.ok) return null;
  return {
    params: validated.params,
    note: `This change to the interventions ended the fit (${fitText(en, fit.target, fit.value)}) and kept the fitted value of ${fit.lever} (${fmtValue(found.value)}), so the next run shows the change against the fitted baseline. Pass fit again in the same call to fit with the change in place.`,
  };
}

/**
 * The scenario with its calibration ended and the values the calibrated run found kept (the transmission rate, and the seed when
 * it was fitted), or null when the last run was not a run of this calibration.
 */
/** The spread of a fitted death delay over its mean: as given, or half (schema_v2.py Calibration.death_delay_cv). */
const delayCv = (c: { death_delay_days?: number; death_delay_sd_days?: number | null }): number =>
  (c.death_delay_sd_days !== null && c.death_delay_sd_days !== undefined && (c.death_delay_days ?? 0) > 0 ? c.death_delay_sd_days / (c.death_delay_days as number) : DELAY_FIT_CV);

function keepCalibratedValues(params: SimParams, previous: PreviousRun): { params: SimParams; note: string } | null {
  const calibration = params.run.calibration;
  const ran = previous.effectiveParams.run?.calibration;
  const found = previous.stats.calibration;
  if (!calibration || !ran || !found) return null;
  // the same counts and settings as the run fitted; a value the run fitted itself (the rate, the start day) came back changed
  const same = JSON.stringify(ran.cases ?? null) === JSON.stringify(calibration.cases) && JSON.stringify(ran.deaths ?? null) === JSON.stringify(calibration.deaths)
    && near(ran.death_reporting_rate ?? 1, calibration.death_reporting_rate) && (ran.fit_death_delay ?? false) === calibration.fit_death_delay
    // (a fitted delay came back as the one found, and its spread with it: the share of the mean the spread is stays what was set)
    && (calibration.fit_death_delay ? Math.abs(delayCv(ran) - delayCv(calibration)) < 0.02 : ((ran.death_delay_days ?? 0) === calibration.death_delay_days && (ran.death_delay_sd_days ?? null) === calibration.death_delay_sd_days))
    && (ran.case_delay_days ?? 0) === calibration.case_delay_days
    && (ran.case_delay_sd_days ?? null) === calibration.case_delay_sd_days && ran.period_days === calibration.period_days
    && ran.fit_reporting_rate === calibration.fit_reporting_rate && ran.fit_seed === calibration.fit_seed && ran.fit_start === calibration.fit_start
    && (calibration.fit_reporting_rate || near(ran.reporting_rate, calibration.reporting_rate)) && (calibration.fit_start || ran.start_day === calibration.start_day);
  if (!same) return null;
  const body = structuredClone(params) as unknown as Obj;
  (body.run as Obj).calibration = null;
  if (found.fitted.includes("seed")) (body.disease as Obj).seed = structuredClone(previous.effectiveParams.disease.seed);
  let cleared = validateParams(body);
  if (!cleared.ok) return null;
  // review, 2026-12-15: the calibrated run started from the default share, and without its calibration a compartmental run
  // would start from the default number of people: the fitted curve shifted by weeks. The start it was fitted from is kept,
  // as the people that share was.
  const people = previous.effectiveParams.run.n_agents * (previous.popScale || 1);
  if (isDefaultShare(previous.effectiveParams) && compartmentalDefaultStart(cleared.params, people) !== null) {
    (body.disease as Obj).seed = { mode: "count", value: defaultSharePeople(people), day: cleared.params.disease.seed.day };
    cleared = validateParams(body);
    if (!cleared.ok) return null;
  }
  // the R0 the fit found, on the scenario as it is now (its contacts or periods may have changed since the run)
  let kept: SimParams;
  try {
    kept = withR0(cleared.params, found.r0);
  } catch (error) {
    if (!(error instanceof R0UnreachableError)) throw error;
    return null;
  }
  const validated = validateParams(kept);
  if (!validated.ok) return null;
  return {
    params: validated.params,
    note: `This change to the interventions ended the calibration and kept what it found (${fittedR0Text(en, found)}), so the next run shows the change against the calibrated baseline. Pass calibration again in the same call to fit with the change in place (right when the measure was in place while the cases were counted).`,
  };
}

/**
 * A failed call does not rename the scenario's disease (review of the follow-up's phase D): the disease is written before the
 * rest is validated, and a scenario left with another disease's name would read that disease's reference list on its own
 * parameters. A call that starts a new scenario keeps today's behaviour: the scenario is new whatever follows.
 */
export async function configureSimulation(input: ConfigureSimulationArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const diseaseBefore = deps.scenario.disease;
  // the pages this conversation's searches returned or fetched, read before a new scenario clears them
  const seen = deps.scenario.webSources.map((source) => source.url);
  const outcome = await configure(input, deps, seen, diseaseBefore);
  if (outcome.isError && input.start_new_scenario !== true) deps.scenario.disease = diseaseBefore;
  return outcome;
}

/** The configure_simulation field that carries each database parameter a model needs. */
const NEED_FIELDS: Record<string, string> = { incubation_days: "dur_exp_days", immunity_duration: "dur_immune_days", asymptomatic_fraction: "p_asymp" };
/** And the parameter's path, for a value that comes through the advanced patch. */
const NEED_PATHS: Record<string, string> = { incubation_days: "disease.dur_exp", immunity_duration: "disease.dur_immune", asymptomatic_fraction: "disease.p_asymp" };

/** For the assistant only, with a scenario that has no disease: nothing on the panel says so, and the checks against the literature are silently off. */
export const NO_DISEASE_NOTE = "No disease is set for this scenario, so its values are not checked against the literature and no reference values are offered. If the person named a disease for it, pass disease.";

async function configure(input: ConfigureSimulationArgs, deps: ToolDeps, seen: string[], diseaseBefore: string | null): Promise<ToolOutcome> {
  if (given(input.seed_fraction) && given(input.seed_count)) return errorOutcome("CONFIG ERROR: seed_fraction and seed_count are mutually exclusive; pass one of them.");
  const newScenario = input.start_new_scenario === true;
  if (newScenario) {
    // A scenario nothing was done in is still the conversation's first: asking for a new one there starts none, and it
    // keeps the first scenario's reading of the disease from what the person wrote (shared.ts scenarioDisease).
    if (!isUntouched(deps.scenario)) resetScenario(deps.scenario);
    deps.onScenarioStart();
  }
  const scenario = deps.scenario;
  const before = scenario.params;
  const fresh = before === null;
  const base: Obj = before ? (structuredClone(before) as unknown as Obj) : { schema_version: 2 };
  const disease = block(base, "disease");
  const run = block(base, "run");
  const demographics = block(base, "demographics");
  const network = block(base, "network");
  const applied: Obj = {};

  // Round-1 spec 1: an area within the country, checked here and written only when the call succeeds
  let nextArea: Area | null = scenario.area;
  if (given(input.country_iso3) && nextArea?.countryIso3 && !given(input.area) && input.country_iso3.trim().toUpperCase() !== nextArea.countryIso3.toUpperCase()) {
    nextArea = null;
    applied.area_cleared = true;
  }
  if (input.clear_area === true && nextArea) {
    nextArea = null;
    applied.area_cleared = true;
  }
  if (given(input.area)) {
    const name = input.area.name.trim();
    const stated = given(input.area.population) ? Math.round(input.area.population) : null;
    const url = given(input.area.source_url) ? input.area.source_url.trim() : "";
    const iso3 = (given(input.country_iso3) ? input.country_iso3 : scenario.countryIso3)?.trim().toUpperCase() ?? null;
    if (!name) return errorOutcome("CONFIG ERROR: an area needs its name.");
    // Place data (2026-12-04): a first-level unit (a state, county or province) takes its population from the bundled table. A
    // number the user stated stays theirs; one found on the web gives way to the table.
    const search = findUnit(name, iso3);
    const userFigure = stated !== null && !url;
    if (search.unit && !userFigure) {
      const unit = search.unit;
      nextArea = { name: unit.name, population: unit.population, countryIso3: unit.iso3, source: { kind: "table", title: unit.title, year: unit.year, code: unit.code } };
      applied.area = { name: unit.name, population: unit.population, source: unit.title, year: unit.year, ...(stated !== null ? { web_figure_not_used: stated } : {}) };
      if (!iso3) {
        (base.demographics as Obj).country = unit.iso3;                // the unit names its country
        applied.country = unit.iso3;
      }
    } else {
      if (stated !== null && stated < 1) return errorOutcome(`CONFIG ERROR: ${name}'s population must be at least 1.`);
      if (stated === null) {
        const country = iso3 ? countryName(iso3) : null;
        const why = search.unit === null && search.reason === "several"
          ? (search.countries ? `Several countries have a unit named ${name} (${search.countries.join(", ")}): pass country_iso3 with the area.` : `${country} has more than one unit that reads as ${name}, and the table cannot tell them apart.`)
          : !iso3 ? `No country's first-level units include ${name}; pass country_iso3 if it is one, since the table is searched by country.`
            : hasUnits(iso3) ? `${name} is not among ${country}'s first-level units (its states, counties or provinces): the bundled table has no cities or smaller districts.`
              : `The bundled table has no units for ${country}.`;
        return errorOutcome(`CONFIG ERROR: an area needs its population. ${why} Ask the user for the population, or find it with web_search and pass it with source_title and source_url.`);
      }
      if (scenario.totalPopulation && stated > scenario.totalPopulation) {
        const country = scenario.countryIso3 ? countryName(scenario.countryIso3) : "the country";
        return errorOutcome(`CONFIG ERROR: ${name}'s population (${commaInt(stated)}) is larger than ${country}'s (${commaInt(scenario.totalPopulation)}).`);
      }
      // a unit the user gave their own number for keeps the table's name, so a US state keeps its ages
      const named = search.unit ? search.unit.name : name;
      nextArea = { name: named, population: stated, countryIso3: iso3 ?? search.unit?.iso3 ?? null, source: url ? { kind: "web", title: input.area.source_title?.trim() || name, url } : { kind: "user" } };
      if (search.unit && !iso3) {
        (base.demographics as Obj).country = search.unit.iso3;
        applied.country = search.unit.iso3;
      }
      applied.area = { name: named, population: stated, ...(nextArea.source.kind === "web" ? { source: nextArea.source.title } : {}), ...(search.unit ? { table_population: search.unit.population, table_year: search.unit.year } : {}) };
    }
  }
  const areaChanged = (nextArea?.name ?? null) !== (scenario.area?.name ?? null) || (nextArea?.population ?? null) !== (scenario.area?.population ?? null);

  if (given(input.disease)) {
    scenario.disease = resolveDisease(input.disease).key ?? input.disease.trim().toLowerCase();
    applied.disease = scenario.disease;
  }
  const model = given(input.model) ? input.model : input.disease_type;
  // The disease's default model (2026-12-05): a new scenario for a database disease, or a scenario given another database disease,
  // takes that disease's model unless the call names one. A model the call names is the user's.
  // Review of the default model: a model set through advanced is named too; and on a change of disease the model follows only when
  // it was the earlier disease's default, so a model the user chose, or a scenario that had no disease, keeps its model.
  const entry = scenario.disease ? lookup(scenario.disease) : null;
  const named = given(model) || (given(input.advanced) && Object.hasOwn(input.advanced, "disease.model"));
  const diseaseWas = diseaseBefore ? lookup(diseaseBefore) : null;
  const followed = before !== null && given(input.disease) && scenario.disease !== diseaseBefore && diseaseWas?.default_model?.model === before.disease.model;
  // Starsim's library disease in place of EpiChat's structures (the trial of 2026-12-05): COVID-19 only, on the user's choice.
  // It keeps its own values and takes a target R0; leaving it (asked, or by a change of disease) gives the R0 back to beta.
  let libraryR0: number | undefined;
  const libraryWas = before?.disease.library ?? null;
  const leaving = libraryWas !== null && (input.library === "none" || (!given(input.library) && scenario.disease !== LIBRARY_DISEASE[libraryWas]));
  if (given(input.library) && input.library !== "none") {
    if (scenario.disease !== LIBRARY_DISEASE[input.library]) return errorOutcome(`CONFIG ERROR: the library model "${input.library}" is for ${LIBRARY_DISEASE[input.library]}; name that disease in the same call.`);
    disease.library = input.library;
    // the R0 of this call (the field, a chosen reference, a confirmed web value) is set below; otherwise the scenario's own
    disease.r0_target = given(input.r0) ? input.r0 : before ? pyRound(approxR0(before), 4) : null;
    applied.library = input.library;
    // it mixes with no network: a country's fetched ages moved the scenario to the age-structured network, which goes back
    const network = base.network as Obj;
    if (network.network_type === "age_structured" && !given(input.network_type)) {
      network.network_type = "random";
      applied.network_type = "random";
    }
  } else if (leaving) {
    // review: the standard model comes back with the disease's own values, as a new scenario's are, not with generic ones
    if (input.library === "none" && !given(input.dur_inf_days)) {
      return errorOutcome("CONFIG ERROR: going back to the standard model needs the disease's values from lookup_disease in the same call: dur_inf_days, p_death, and what its default model needs (dur_exp_days, p_asymp or dur_immune_days).");
    }
    libraryR0 = before?.disease.r0_target ?? undefined;
    disease.library = null;
    disease.r0_target = null;
    applied.library = null;
  }
  const usingLibrary = disease.library != null;
  const patchPaths = given(input.advanced) ? Object.keys(input.advanced) : [];
  // review: the library fields are set by `library` and `r0`, which check the disease and hand the R0 over; never by a path
  if (patchPaths.some((path) => path === "disease.library" || path === "disease.r0_target")) {
    return errorOutcome("CONFIG ERROR: set the library model with the library field (\"covid\" or \"none\") and its R0 with r0, not through advanced.");
  }
  if (usingLibrary) {
    // review: the library model keeps its own values, so a standard-model value given with it would be reported and not used
    const own = (["model", "disease_type", "dur_inf_days", "dur_exp_days", "dur_immune_days", "p_death", "p_asymp"] as const).filter((field) => given(input[field]));
    const paths = patchPaths.filter((path) => path.startsWith("disease.") && !path.startsWith("disease.seed.") && path !== "disease.imports_per_day" && path !== "disease.initial_immune_frac" && path !== "disease.past_infection_frac");
    const reference = given(input.use_reference) && input.use_reference.parameter !== "r0" ? [`use_reference for ${input.use_reference.parameter}`] : [];
    const refused = [...own, ...paths.map((path) => `advanced["${path}"]`), ...reference];
    if (refused.length > 0) {
      return errorOutcome(`CONFIG ERROR: the library model keeps its own durations and severity, so ${refused.join(", ")} cannot be set with it. Leave ${refused.length > 1 ? "them" : "it"} out, or go back to the standard model (library "none") to set ${refused.length > 1 ? "them" : "it"}.`);
    }
  }
  const defaulted = !named && !usingLibrary && entry?.default_model && (fresh || followed || leaving) ? entry.default_model : null;
  if (given(model)) {
    disease.model = model;
    applied.model = model;
  } else if (defaulted) {
    disease.model = defaulted.model;
    applied.model = defaulted.model;
    applied.default_model = { model: defaulted.model, reason: defaulted.reason, follows_starsim_library: defaulted.follows_starsim_library };
  }
  if (given(input.n_agents)) {
    // the registry's bound is the people a compartmental run can be sent; the scenario's own agents stay within a run as agents
    if (input.n_agents > MAX_AGENTS) return errorOutcome(`CONFIG ERROR: n_agents is at most ${commaInt(MAX_AGENTS)}. A compartmental run does not use it: it runs on the whole population.`);
    run.n_agents = input.n_agents;
    applied.n_agents = input.n_agents;
  }
  if (given(input.sim_dur_years)) {
    run.sim_dur_years = input.sim_dur_years;
    applied.sim_dur_years = input.sim_dur_years;
  }
  if (given(input.solver)) {
    run.solver = input.solver;
    applied.solver = input.solver;
  }
  for (const [name, field] of DURATION_FIELDS) {
    const value = input[field];
    if (given(value)) {
      disease[name] = durationFor(disease[name] as Duration | null | undefined, value, name, scenario.disease);
      applied[field] = value;
    }
  }
  if (fresh && !given(input.dur_inf_days)) disease.dur_inf = durationFor(undefined, 10, "dur_inf", scenario.disease);
  if (given(input.p_death)) {
    disease.p_death = input.p_death;
    applied.p_death = input.p_death;
  }
  if (given(input.p_asymp)) {
    disease.p_asymp = input.p_asymp;
    applied.p_asymp = input.p_asymp;
  }
  const seedDay = ((disease.seed as Obj | undefined)?.day as number | undefined) ?? 0;
  if (given(input.seed_fraction)) {
    disease.seed = { mode: "fraction", value: input.seed_fraction, day: seedDay };
    applied.seed_fraction = input.seed_fraction;
  }
  // Immunity from past infection (the owner's decision of 2026-12-05): the user's figure, or a serosurvey the assistant found and the
  // user confirmed, kept apart from vaccination
  let pastInfection: { share: number; citation: string | null } | null = null;
  if (given(input.past_infection)) {
    const { share } = input.past_infection;
    const title = given(input.past_infection.source_title) ? input.past_infection.source_title.trim() : "";
    const url = given(input.past_infection.source_url) ? input.past_infection.source_url.trim() : "";
    if (!Number.isFinite(share) || share < 0 || share > 0.99) return errorOutcome(`CONFIG ERROR: past_infection.share is a fraction from 0 to 0.99 (40% is 0.4), not ${share}.`);
    if (Boolean(title) !== Boolean(url)) return errorOutcome("CONFIG ERROR: past_infection: a source needs both source_title and source_url; leave both out for a figure the user gave.");
    if (url) {
      if (!/^https?:\/\/\S+$/.test(url)) return errorOutcome("CONFIG ERROR: past_infection: source_url must be an http or https address.");
      if (!seen.some((address) => sameUrl(address, url))) return errorOutcome(`CONFIG ERROR: past_infection: ${url} is not a page your web searches returned or you fetched in this conversation. Cite the page the figure came from, exactly as given.`);
    }
    const minAge = given(input.past_infection.min_age) ? input.past_infection.min_age : null;
    if (minAge !== null && (minAge < 1 || minAge > 120)) return errorOutcome(`CONFIG ERROR: past_infection.min_age is an age in years from 1 to 120, not ${minAge}.`);
    disease.past_infection_frac = share;
    disease.past_infection_min_age = share > 0 ? minAge : null;      // the ages the share holds for: everyone unless given
    const year = given(input.past_infection.year) ? ` (${input.past_infection.year})` : "";
    pastInfection = { share, citation: url ? `${title}${year}. ${url}` : null };
    applied.past_infection = { share, ...(minAge !== null && share > 0 ? { ages_from: minAge } : {}), ...(url && share > 0 ? { source: title } : {}) };
    if (given(input.advanced) && Object.hasOwn(input.advanced, "disease.past_infection_frac")) return errorOutcome("CONFIG ERROR: pass one of past_infection and advanced[\"disease.past_infection_frac\"], not both.");
  } else if (before !== null && before.disease.past_infection_frac > 0 && given(input.disease) && scenario.disease !== diseaseBefore && !(given(input.advanced) && Object.hasOwn(input.advanced, "disease.past_infection_frac"))) {
    // review: a share of people infected before is one disease's; another disease starts without it, and the result says so
    disease.past_infection_frac = 0;
    disease.past_infection_min_age = null;
    applied.past_infection_cleared = true;
  }
  if (given(input.seed_count)) {
    disease.seed = { mode: "count", value: input.seed_count, day: seedDay };
    applied.seed_count = input.seed_count;
  }
  if (given(input.country_iso3)) {
    demographics.country = input.country_iso3;
    applied.country = input.country_iso3;
  }
  if (given(input.network_type)) {
    network.network_type = input.network_type;
    applied.network_type = input.network_type;
  }
  if (given(input.household_size)) {
    network.household_size = input.household_size;
    applied.household_size = input.household_size;
  }

  // Follow-up spec 9.3: one literature estimate from the reference list. The tool reads the value and the citation from the
  // reference data itself; a refusal says what to do and writes nothing.
  let chosen: ChosenReference | null = null;
  if (given(input.use_reference)) {
    // the model and the network the same call sets through advanced count; the disease may come from the conversation, as it does for the other tools
    const patch = (given(input.advanced) ? input.advanced : {}) as Record<string, unknown>;
    const result = chosenReference(input.use_reference, scenarioDisease(scenario, deps.contextText),
      String(patch["disease.model"] ?? disease.model ?? "sir"), String(patch["network.network_type"] ?? network.network_type ?? "random"));
    if (typeof result === "string") return errorOutcome(`CONFIG ERROR: ${result}.`);
    // one value from one place: a field or a patch for the same value beside the reference would be applied or recorded wrongly
    const target = REFERENCE_TARGETS[result.parameter];
    const beside = target.field !== null && given((input as Record<string, unknown>)[target.field]) ? target.field : Object.hasOwn(patch, target.path) ? `advanced["${target.path}"]` : null;
    if (beside) return errorOutcome(`CONFIG ERROR: pass one of ${beside} and use_reference for ${result.parameter}, not both.`);
    chosen = result;
    if (chosen.parameter === "incubation_days") disease.dur_exp = durationFor(disease.dur_exp as Duration | null | undefined, chosen.value, "dur_exp", scenario.disease);
    else if (chosen.parameter === "infectious_days") disease.dur_inf = durationFor(disease.dur_inf as Duration | null | undefined, chosen.value, "dur_inf", scenario.disease);
    else if (chosen.parameter === "immunity_duration") disease.dur_immune = durationFor(disease.dur_immune as Duration | null | undefined, chosen.value, "dur_immune", scenario.disease);
    else if (chosen.parameter === "fatality_rate") disease.p_death = chosen.value;
    else if (chosen.parameter === "asymptomatic_fraction") disease.p_asymp = chosen.value;
    else if (chosen.parameter === "average_contacts_daily") network.n_contacts = chosen.value;
    const e = chosen.estimate;
    applied.use_reference = {
      parameter: chosen.parameter, index: chosen.index, value: chosen.value, title: e.title,
      ...(e.year !== undefined ? { year: e.year } : {}), ...(e.metric ? { metric: e.metric } : {}), ...(e.population ? { population: e.population } : {}),
      ...(e.country ? { country: e.country } : {}), ...(e.notes ? { notes: e.notes } : {}),
    };
  }
  // Disease scope (2026-12-04): for a disease the database does not cover, values found on the web that the user confirmed, each
  // with its source. They are applied as the fields would be and recorded as cited sources; a refusal writes nothing.
  const webValues: WebValue[] = [];
  if (given(input.web_values) && input.web_values.length > 0) {
    const key = scenario.disease;
    if (!key) return errorOutcome("CONFIG ERROR: web_values needs the disease; pass disease in the same call.");
    if (lookup(key)) return errorOutcome(`CONFIG ERROR: ${key} is in the database; use the values lookup_disease gives or the Data section's reference list. web_values is for a disease the database does not cover.`);
    const patch = (given(input.advanced) ? input.advanced : {}) as Record<string, unknown>;
    const model = String(patch["disease.model"] ?? disease.model ?? "sir");
    const net = String(patch["network.network_type"] ?? network.network_type ?? "random");
    for (const entry of input.web_values) {
      const { parameter, value } = entry;
      if (!isParameter(parameter)) return errorOutcome(`CONFIG ERROR: web_values: unknown parameter ${JSON.stringify(parameter)}; it is one of ${Object.keys(REFERENCE_TARGETS).join(", ")}.`);
      if (webValues.some((w) => w.parameter === parameter)) return errorOutcome(`CONFIG ERROR: web_values gives ${parameter} twice; pass the one the user confirmed.`);
      const title = entry.source_title.trim();
      const url = entry.source_url.trim();
      if (!title || !/^https?:\/\/\S+$/.test(url)) return errorOutcome(`CONFIG ERROR: web_values: ${parameter} needs the source's title and its address (http or https).`);
      // the address is one a search of this conversation returned or the assistant fetched: not proof the value is on the page, but the page is real
      if (!seen.some((address) => sameUrl(address, url))) return errorOutcome(`CONFIG ERROR: web_values: ${url} is not a page your web searches returned or you fetched in this conversation. Cite the page the value came from, exactly as the search gave its address, or fetch it with web_fetch first.`);
      if (!Number.isFinite(value) || value < 0) return errorOutcome(`CONFIG ERROR: web_values: ${parameter} is not a usable number.`);
      if ((parameter === "fatality_rate" || parameter === "asymptomatic_fraction") && value > 1) return errorOutcome(`CONFIG ERROR: web_values: ${parameter} is a fraction of 1 (2% is 0.02), not ${value}.`);
      const target = REFERENCE_TARGETS[parameter];
      const beside = target.field !== null && given((input as Record<string, unknown>)[target.field]) ? target.field : Object.hasOwn(patch, target.path) ? `advanced["${target.path}"]` : chosen?.parameter === parameter ? "use_reference" : null;
      if (beside) return errorOutcome(`CONFIG ERROR: pass one of ${beside} and web_values for ${parameter}, not both.`);
      if (target.models && !target.models.includes(model)) return errorOutcome(`CONFIG ERROR: web_values: the ${model} model ${target.lacking}.`);
      if (parameter === "average_contacts_daily" && net !== "random") return errorOutcome(`CONFIG ERROR: web_values: contacts per day is a parameter of the random network; the ${net.replace(/_/g, "-")} network takes its contacts from its matrix or its layers.`);
      const applies = parameter === "average_contacts_daily" ? Math.round(value) : value;
      if (parameter === "incubation_days") disease.dur_exp = durationFor(disease.dur_exp as Duration | null | undefined, applies, "dur_exp", scenario.disease);
      else if (parameter === "infectious_days") disease.dur_inf = durationFor(disease.dur_inf as Duration | null | undefined, applies, "dur_inf", scenario.disease);
      else if (parameter === "immunity_duration") disease.dur_immune = durationFor(disease.dur_immune as Duration | null | undefined, applies, "dur_immune", scenario.disease);
      else if (parameter === "fatality_rate") disease.p_death = applies;
      else if (parameter === "asymptomatic_fraction") disease.p_asymp = applies;
      else if (parameter === "average_contacts_daily") network.n_contacts = applies;
      webValues.push({ parameter, value: applies, title, url, ...(given(entry.year) ? { year: entry.year } : {}) });
    }
    applied.web_values = webValues.map(({ parameter, value, title, year }) => ({ parameter, value, source: title, ...(year !== undefined ? { year } : {}) }));
  }
  // an R0 from the field, from a chosen reference or from a confirmed web value is applied the same way
  const webR0 = webValues.find((w) => w.parameter === "r0")?.value;
  const r0Target = given(input.r0) ? input.r0 : chosen?.parameter === "r0" ? chosen.value : (webR0 ?? libraryR0);
  if (usingLibrary) {
    if (r0Target !== undefined) disease.r0_target = r0Target;
    if (disease.r0_target == null) return errorOutcome("CONFIG ERROR: the library model needs an R0: give r0 in the same call.");
  }

  let interventions = [...((base.interventions as Obj[] | undefined) ?? [])];
  if (given(input.vaccine_coverage) || given(input.vaccine_start_day)) {
    // A day-0 vaccine lives in disease.initial_immune_frac (spec 6.1, section 18); a later start is a routine campaign. An entry with an
    // efficacy, a window, ages or waning (the database efficacy path, Part 2 7.4) keeps them and takes the new coverage or start (2C review, I6).
    const immune = Number(disease.initial_immune_frac ?? 0);
    // routine vaccination of birth cohorts is its own entry: the shortcut fields are the coverage at the start, or a campaign
    const notRoutine = (i: Obj) => !isRoutineVaccine(i);
    const existing = interventions.find((i) => i.type === "vaccine" && notRoutine(i));
    const campaignOnTop = immune > 0 && existing !== undefined && !isV1Vaccine(existing as unknown as Intervention);
    if (campaignOnTop && given(input.vaccine_start_day)) {
      // Review of the follow-up's phase B: routine immunity and a campaign on top of it (what_if offers one) are two things, and a
      // start day does not say which one moves.
      return errorOutcome(`CONFIG ERROR: the scenario has routine immunity (${fmtValue(immune)}) and a vaccination campaign (coverage ${fmtValue(existing.coverage)} from day ${fmtValue(existing.start_day)}); `
        + "vaccine_coverage alone sets the routine immunity, and the campaign is changed through interventions [{type: vaccine, ...}] or removed with remove_interventions.");
    }
    const current = existing ?? (immune > 0 ? { coverage: immune, start_day: 0 } : {});
    const coverage = given(input.vaccine_coverage) ? input.vaccine_coverage : (current.coverage as number | null | undefined);
    const startDay = given(input.vaccine_start_day) ? input.vaccine_start_day : ((current.start_day as number | undefined) ?? 0);
    if (!given(coverage)) {
      return errorOutcome("CONFIG ERROR: a vaccination campaign needs a coverage level — pass vaccine_coverage alongside vaccine_start_day.");
    }
    // the shortcut's own campaign (a coverage from a start day, nothing else) is not rich: start day 0 takes it back to immunity at the start (review)
    const e = existing as unknown as Intervention | undefined;
    const shortcut = e !== undefined && e.kind === "campaign" && e.end_day == null && (e.efficacy ?? 1) >= 1 && e.leaky !== false && e.age_min == null && e.age_max == null && e.protection_days == null;
    const rich = existing !== undefined && !isV1Vaccine(existing as unknown as Intervention) && !shortcut;
    if (campaignOnTop) {
      disease.initial_immune_frac = Math.min(coverage, 0.99);        // the routine coverage; the campaign keeps its own
    } else if (rich) {
      interventions = interventions.filter((i) => i.type !== "vaccine" || !notRoutine(i));
      // the window moves with the start: a one-day campaign stays one day, a window that would end before the new start ends on it
      const endDay = existing.end_day as number | null | undefined;
      const end = endDay === null || endDay === undefined ? null : Math.max(endDay, startDay);
      interventions = [...interventions, { ...existing, coverage, start_day: startDay, end_day: end }];
      disease.initial_immune_frac = 0;
    } else if (startDay > 0) {
      // a campaign reaching the coverage between its start and the run's end
      interventions = [...interventions.filter((i) => i.type !== "vaccine" || !notRoutine(i)), { type: "vaccine", kind: "campaign", coverage, start_day: startDay }];
      disease.initial_immune_frac = 0;
    } else {
      interventions = interventions.filter((i) => i.type !== "vaccine" || !notRoutine(i));
      disease.initial_immune_frac = Math.min(coverage, 0.99);
    }
    // a coverage the user gives holds for everyone: the age limit of a fetched figure goes, unless this call sets one
    if (given(input.vaccine_coverage) && !(given(input.advanced) && Object.hasOwn(input.advanced, "disease.vaccinated_under_age"))) disease.vaccinated_under_age = null;
    applied.vaccine_coverage = coverage;
    applied.vaccine_start_day = campaignOnTop ? 0 : startDay;
  }
  if (given(input.treatment_capacity)) {
    // the capacity alone: an existing treatment keeps its other fields; a new one treats every case, the assumed days after becoming infectious
    const current = interventions.find((i) => i.type === "treatment");
    const delay = assumedTreatmentDelay(Number((disease.dur_inf as Duration | undefined)?.mean_days ?? 10));
    if (current === undefined) applied.treatment_delay_days = { days: delay, assumed: true };
    interventions = upsertIntervention(interventions, "treatment", current === undefined ? { coverage: 1.0, delay_days: delay, capacity: input.treatment_capacity } : { ...current, capacity: input.treatment_capacity });
    applied.treatment_capacity = input.treatment_capacity;
  }
  if (given(input.seasonality_scale)) {
    interventions = upsertIntervention(interventions, "seasonality", { scale: input.seasonality_scale });
    applied.seasonality_scale = input.seasonality_scale;
  }
  if (given(input.interventions)) {
    // Part 2, 7.4: structured entries, each replacing the one of its type (and layer for a contact reduction)
    for (const given_ of input.interventions) {
      let raw = given_ as Obj;
      // "routine" asked for by name with no age: the disease's usual age (the result says so, for the assistant to tell the user)
      if (typeof raw === "object" && raw !== null && raw.kind === "routine" && (raw.at_age_months === undefined || raw.at_age_months === null)) {
        raw = { ...raw, at_age_months: routineAgeMonths(scenario.disease) };
        applied.routine_age_months = { months: raw.at_age_months, assumed: true };
      }
      // a treatment with no delay given: the assumed days from becoming infectious to treatment (the result says so)
      // (review) the delay of the treatment it replaces is kept, as is the capacity set by treatment_capacity in this call
      if (typeof raw === "object" && raw !== null && raw.type === "treatment") {
        const earlier = interventions.find((i) => i.type === "treatment");
        if (given(input.treatment_capacity) && (raw.capacity === undefined || raw.capacity === null)) raw = { ...raw, capacity: input.treatment_capacity };
        if (raw.delay_days !== undefined && raw.delay_days !== null) delete applied.treatment_delay_days;
        else if (earlier !== undefined && applied.treatment_delay_days === undefined) raw = { ...raw, delay_days: earlier.delay_days ?? 0 };
        else {
          const delay = assumedTreatmentDelay(Number((disease.dur_inf as Duration | undefined)?.mean_days ?? 10));
          raw = { ...raw, delay_days: delay };
          applied.treatment_delay_days = { days: delay, assumed: true };
        }
      }
      const parsed = InterventionSchema.safeParse(raw);
      if (!parsed.success) return errorOutcome(`CONFIG ERROR: interventions entry ${JSON.stringify(raw)}: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      const entry = parsed.data as unknown as Obj;
      if (entry.type === "vaccine") {
        // one routine entry and one other (a campaign, or the coverage at the start with an efficacy): each replaces its own kind
        const routine = isRoutineVaccine(entry);
        interventions = [...interventions.filter((i) => i.type !== "vaccine" || isRoutineVaccine(i) !== routine), entry];
      } else {
        interventions = upsertIntervention(interventions, String(entry.type), entry, entry.type === "contact_reduction" ? String(entry.layer) : undefined);
      }
    }
    applied.interventions = input.interventions;
  }
  if (given(input.remove_interventions)) {
    for (const key of input.remove_interventions) {
      const [type, layer] = key.split(":");
      if (type === "vaccine" && (layer === "routine" || layer === "campaign")) {      // vaccine:routine or vaccine:campaign drops one of the two
        interventions = interventions.filter((i) => !(i.type === "vaccine" && isRoutineVaccine(i) === (layer === "routine")));
        continue;
      }
      interventions = interventions.filter((i) => !(i.type === type && (layer === undefined || (i.layer ?? "all") === layer)));
    }
    applied.remove_interventions = input.remove_interventions;
  }
  base.interventions = interventions;
  if (input.fit !== undefined) {
    // Part 2, 7.7: one outcome the user knows; a peak size stays in people and becomes agents when a run starts (round-1 spec 3)
    if (input.fit === null) {
      run.fit = null;
      applied.fit = null;
    } else {
      const parsed = FitSchema.safeParse(input.fit);
      if (!parsed.success) return errorOutcome(`CONFIG ERROR: fit: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      run.fit = parsed.data;
      applied.fit = input.fit;
    }
  }
  if (input.calibration !== undefined) {
    // reported cases over time, in people, which the service fits the R0 to (epichat/sim/calibrate.py)
    if (input.calibration === null) {
      run.calibration = null;
      applied.calibration = null;
    } else {
      // a call that changes one setting keeps the counts and the other settings already given; a null field is one not given
      const given: Obj = Object.fromEntries(Object.entries(input.calibration).filter(([, value]) => value !== null && value !== undefined));
      // a delay's spread is removed with 0 (null is a field not given), and goes with a delay set to 0
      for (const series of ["case", "death"]) {
        if (given[`${series}_delay_sd_days`] === 0 || (given[`${series}_delay_days`] === 0 && given[`${series}_delay_sd_days`] === undefined)) given[`${series}_delay_sd_days`] = null;
      }
      // a delay given on its own is the delay: it ends the fitting of it (a call that passes fit_death_delay too starts the search there)
      const stored = run.calibration as Obj | null | undefined;
      const endsDelayFit = stored?.fit_death_delay === true && given.death_delay_days !== undefined && given.fit_death_delay === undefined;
      if (endsDelayFit) given.fit_death_delay = false;
      const unknown = Object.keys(given).filter((key) => !CALIBRATION_INPUT.includes(key));
      if (unknown.length > 0) return errorOutcome(`CONFIG ERROR: calibration: unknown field ${unknown.join(", ")}; it takes ${CALIBRATION_INPUT.join(", ")}`);
      const parsed = CalibrationSchema.safeParse({ ...(run.calibration as Obj | null | undefined ?? {}), ...given, population: null, seed_people: null });
      if (!parsed.success) return errorOutcome(`CONFIG ERROR: calibration: ${parsed.error.issues.map((i) => `${i.path.join(".")}${i.path.length ? ": " : ""}${i.message.replace(/^Value error, /, "")}`).join("; ")}`);
      run.calibration = parsed.data;
      applied.calibration = { ...input.calibration, ...(endsDelayFit ? { fit_death_delay: false } : {}), ...(Array.isArray(input.calibration.cases) ? { cases: `${input.calibration.cases.length} counts` } : {}), ...(Array.isArray(input.calibration.deaths) ? { deaths: `${input.calibration.deaths.length} counts` } : {}) };
    }
  }

  if (given(input.advanced) && Object.keys(input.advanced).length > 0) {
    // Found on 2026-12-15: a seeding day (or mode) set on its own in a scenario's first call made a seed without its size, and the
    // call was refused: the schema fills the default seed only when there is none at all. Such a setting is of the default seed.
    if ((disease.seed ?? null) === null && Object.keys(input.advanced).some((path) => path.startsWith("disease.seed."))) {
      disease.seed = { mode: "fraction", value: defaultOf<number>("disease.seed.value"), day: defaultOf<number>("disease.seed.day") };
    }
    // After the core fields, so a path given both ways takes the patch's value (spec 19); checked whole before anything is written.
    const problem = applyAdvanced(base, input.advanced);
    if (problem) return errorOutcome(`CONFIG ERROR: ${problem}`);
    Object.assign(applied, input.advanced); // flat, by path, so the chat line reads them like the fields
    // Part 2, 6.1: a share the user edits is theirs; the builder draws uniform ages within the shares from then on.
    const keys = Object.keys(input.advanced);
    if (keys.some((k) => k.startsWith("demographics.age_pct_")) && !keys.includes("demographics.age_source")) (base.demographics as Obj).age_source = "shares";
    // Part 2, 5.3: an edited matrix cell is the user's matrix.
    if (keys.some((k) => k.startsWith("network.contacts.")) && !keys.includes("network.contacts_source")) (base.network as Obj).contacts_source = "user";
  }

  if (defaulted) {
    // The values a default model needs come with it, in the same call: a field, a chosen reference or an advanced path. Nothing is
    // guessed (the asymptomatic share has a generic default) and nothing is kept from the disease the scenario had before.
    const patch = (given(input.advanced) ? input.advanced : {}) as Record<string, unknown>;
    const passed = (need: string) => given((input as Record<string, unknown>)[NEED_FIELDS[need]]) || chosen?.parameter === need || Object.keys(patch).some((path) => path === NEED_PATHS[need] || path.startsWith(`${NEED_PATHS[need]}.`));
    const missing = defaulted.needs.filter((need) => !passed(need));
    if (missing.length > 0) {
      return errorOutcome(`CONFIG ERROR: ${entry!.display_name}'s default model is ${defaulted.model}, which needs ${missing.join(" and ")} from lookup_disease: pass ${missing.map((n) => NEED_FIELDS[n]).join(" and ")} in the same call as disease. Pass model only when the user asked for a different one.`);
    }
  }
  // Place data: a US state runs with its own ages (the Census's), as shares; leaving the state goes back to the country's ages
  // when its data was fetched, or to the default. Ages the same call sets by hand stay.
  const agesByHand = given(input.advanced) && Object.keys(input.advanced).some((k) => k.startsWith("demographics.age_"));
  const hadStateAges = scenario.dataSources.some((f) => f.field === "age_distribution_pct" && isStateAges(f.citation));
  const ownShares = nextArea ? stateShares(nextArea.countryIso3, nextArea.name) : null;
  let agesNow: "state" | "country" | "default" | "hand" | null = null;
  // review of the place data: shares the user set by hand are theirs; a state neither replaces them nor, when it is left, resets them
  const handShares = !hadStateAges && before?.demographics.age_source === "shares";
  if (agesByHand) {
    if (hadStateAges) agesNow = "hand";
  } else if ((areaChanged || (hadStateAges && !ownShares)) && !handShares) {
    const g = base.demographics as Obj;
    const country = String(g.country ?? "") || null;
    // the country's own ages again only when it is the country whose data was fetched: a change of country leaves no other country's figures behind
    const sameCountry = country !== null && scenario.countryIso3 !== null && scenario.countryIso3.toUpperCase() === country.toUpperCase();
    const countryShares = country && sameCountry && scenario.dataSources.some((f) => f.field === "total_population" || f.field === "birth_rate") ? sharesOf(country, Number(g.demographics_year ?? 2024)) : null;
    if (ownShares) {
      [g.age_pct_under18, g.age_pct_18_64, g.age_pct_over65] = ownShares;
      g.age_source = "shares";
      agesNow = "state";
      applied.age_structure_pct = { "0-17": ownShares[0], "18-64": ownShares[1], "65+": ownShares[2] };
      applied.age_source = "us_census_state";
    } else if (hadStateAges && countryShares) {
      [g.age_pct_under18, g.age_pct_18_64, g.age_pct_over65] = countryShares;
      g.age_source = "un_wpp";
      agesNow = "country";
      applied.age_source = "un_wpp";
    } else if (hadStateAges) {
      g.age_pct_under18 = g.age_pct_18_64 = g.age_pct_over65 = null;
      g.age_source = "default";
      agesNow = "default";
      applied.age_source = "default";
    }
  }

  // an age limit goes with its share: none without one, and none for a library disease, whose shares hold for everyone (review)
  const settled = base.disease as Obj | undefined;
  if (settled) {
    const library = settled.library !== undefined && settled.library !== null;
    if (library || !(Number(settled.initial_immune_frac ?? 0) > 0)) settled.vaccinated_under_age = null;
    if (library || !(Number(settled.past_infection_frac ?? 0) > 0)) settled.past_infection_min_age = null;
  }
  const validated = validateParams(base);
  if (!validated.ok) return errorOutcome(`CONFIG ERROR: ${validated.error}`);
  const unsettled = layerProblem(validated.params);
  if (unsettled) return errorOutcome(`CONFIG ERROR: ${unsettled}`);
  let params: SimParams = validated.params;
  // Round-1 spec 1: an agent never stands for less than one person, so a small area lowers the run size
  const population = scalingPopulation({ area: nextArea, totalPopulation: scenario.totalPopulation });
  if (population !== null && params.run.n_agents > population) {
    const lowered = validateParams({ ...params, run: { ...params.run, n_agents: population } });
    if (!lowered.ok) return errorOutcome(`CONFIG ERROR: ${lowered.error}`);
    params = lowered.params;
    applied.n_agents_lowered_to_population = population;
  }
  // Test on real counts, 2026-12-12: with a fitted start day the run starts with its seed and the fit places the counts later,
  // so the seed is the outbreak's first cases. The default share (0.05% of the people: 2,050 of Liberia's 4.1 million, against
  // first counts of 1 to 18) starts the model above the counts, and no day fits (an R0 of 0.86 where one person gives 1.71).
  // So while the start day is fitted and the seed is still that default, and it is more people than the infections behind the
  // first count, the seed becomes one person, and the result says so. It stays as it is:
  // - when this call gives a seed (a share equal to the default, given in an earlier call, cannot be told from the default);
  // - when the default is no more than those infections, as for counts that begin mid-outbreak in a small population: the fit
  //   can place them, and from one person the run would need the time to grow to them;
  // - when the scenario runs as agents (review): one agent stands for more than one person, so the run would start from more
  //   people than the fit did and be held back for a question about a seed the user never gave. The warning says what to do.
  const seedGiven = given(input.seed_fraction) || given(input.seed_count)
    || (given(input.advanced) && Object.keys(input.advanced).some((path) => path.startsWith("disease.seed") && path !== "disease.seed.day"));
  if (params.run.calibration?.fit_start === true && !seedGiven && params.disease.seed.mode === "fraction" && params.disease.seed.value === defaultOf<number>("disease.seed.value")) {
    const people = population ?? params.run.n_agents;
    const behind = firstInfections(params);
    const one = validateParams({ ...params, disease: { ...params.disease, seed: { ...params.disease.seed, mode: "count", value: 1 } } });
    if (behind !== null && Math.round(params.disease.seed.value * people) > Math.max(1, Math.ceil(behind)) && one.ok && !willRunAsAgents(one.params, popScaleFor(population, one.params.run.n_agents))) {
      params = one.params;
      applied.seed_count = 1;
      applied.seed_set_for_fitted_start_day = true;
    }
  }
  // a calibration's counts are of this population (or of the agents when there is none): they cannot hold more infections than people
  const counts = params.run.calibration;
  if (counts) {
    const people = population ?? params.run.n_agents;
    const died = (counts.deaths ?? []).reduce((a, b) => a + b, 0) / counts.death_reporting_rate;
    if (died > people) return errorOutcome(`CONFIG ERROR: calibration: the deaths add up to ${commaInt(Math.round(died))} at the reporting rate given, more than the ${commaInt(people)} people ${population === null ? "in the run (no population is set: set the country or the area the counts are of)" : "they are of"}; check the counts and the population`);
    const infections = (counts.cases ?? []).reduce((a, b) => a + b, 0) / (counts.fit_reporting_rate ? 1 : counts.reporting_rate);
    if (infections > people) {
      return errorOutcome(`CONFIG ERROR: calibration: the counts add up to ${commaInt(Math.round(infections))} infections at the reporting rate given, more than the ${commaInt(people)} people ${population === null ? "in the run (no population is set: set the country or the area the counts are of)" : "they are of"}; check the counts, the reporting rate and the population.`);
    }
  }
  // Final review 4: a capacity the health-system data gave (per 1,000 people) follows a change of area; one the user typed stays
  const rate = scenario.dataSources.find((f) => f.field === "treatment_capacity");
  if (areaChanged && rate && Number.isFinite(Number(rate.value))) {
    const fromData = (pop: number) => Math.max(1, pyRound((Number(rate.value) * pop) / 1000, 0));
    const was = fromData(scalingPopulation(scenario) ?? params.run.n_agents);
    const now = fromData(population ?? params.run.n_agents);
    if (params.interventions.some((i) => i.type === "treatment" && i.capacity === was) && now !== was) {
      const rescaled = validateParams({ ...params, interventions: params.interventions.map((i) => (i.type === "treatment" && i.capacity === was ? { ...i, capacity: now } : i)) });
      if (!rescaled.ok) return errorOutcome(`CONFIG ERROR: ${rescaled.error}`);
      params = rescaled.params;
      applied.treatment_capacity_rescaled_to_area = now;
    }
  }
  // Round-1 spec 3: initial cases are people, so they are checked against the population (the agents, without one)
  if (params.disease.seed.mode === "count") {
    const limit = population ?? params.run.n_agents;
    if (params.disease.seed.value > limit) return errorOutcome(`CONFIG ERROR: ${commaInt(params.disease.seed.value)} initial cases is more than the population (${commaInt(limit)}).`);
  }
  // Review of 2026-12-05: replicates exist only as agents, so asking for several on a compartmental scenario (a first run
  // records that mode) is asking for agents; without this the request would give one deterministic run and no band
  if (params.run.n_replicates > 1 && params.run.n_replicates !== scenario.params?.run.n_replicates && params.run.solver === "ode" && !given(input.solver)) {
    params = { ...params, run: { ...params.run, solver: "abm" } };
    applied.solver = "abm";
    applied.solver_changed_for_replicates = true;
  }
  // Round-1 spec 7: the service refuses a run above its cap, so refuse the configuration and name the largest run that fits
  // a compartmental run is not counted (2026-12-05): choosing agents later is checked then, by this same line
  const cost = runCost(params, popScaleFor(scalingPopulation(scenario), params.run.n_agents));
  if (cost > deps.limits.maxAgentYears) {
    const { n_agents, sim_dur_years, n_replicates } = params.run;
    const runs = runCount(params);
    const largest = Math.floor(deps.limits.maxAgentYears / (sim_dur_years * runs));
    return errorOutcome(`CONFIG ERROR: ${commaInt(n_agents)} agents × ${fmtValue(sim_dur_years)} years × ${params.run.fit ? `${runs} runs (${n_replicates} replicates and up to ${FIT_RUNS} for the fit)` : `${n_replicates} replicates`} = ${commaInt(Math.round(cost))} agent-years, above the simulation service's cap of ${commaInt(deps.limits.maxAgentYears)} agent-years. The largest run that fits is ${commaInt(largest)} agents. Offer that or a shorter run.`);
  }
  if (before && r0Target === undefined) {
    // Part 2, 5.9: a change of the network's structure (its type, its matrix, the age shares) alters what R0 a beta implies; hold the R0
    // the user confirmed when the new network can carry it. A change of contact counts or multipliers keeps beta, as in Part 1.
    const r0Before = approxR0(before);
    // (contact_duration_days decides whether Poisson contacts are counted once; rel_sus_cv lowers the R0 a beta gives on a network of real contacts: review)
    const structural = (path: string) => path === "network.network_type" || path.startsWith("network.contacts") || path.startsWith("demographics.age_")
      || path === "network.contact_duration_days" || path === "disease.rel_sus_cv";
    const formulaInputsChanged = changedPaths(before as unknown as Obj, params as unknown as Obj).some((c) => structural(c.path));
    if (formulaInputsChanged && Math.abs(approxR0(params) - r0Before) > 1e-9 * Math.max(1, r0Before)) {
      const held = recalibrateBeta(params, r0Before, before);
      if (held.disease.beta !== params.disease.beta) {
        params = held;
        applied.beta_recalibrated_to_hold_r0 = pyRound(r0Before, 2);
      } else {
        applied.r0_unreachable_on_new_network = pyRound(r0Before, 2);
      }
    }
  }
  if (r0Target !== undefined) {
    try {
      params = withR0(params, r0Target);
    } catch (error) {
      if (error instanceof R0UnreachableError) return errorOutcome(`CONFIG ERROR: ${error.message}.`);
      throw error;
    }
    const revalidated = validateParams(params);
    if (!revalidated.ok) return errorOutcome(`CONFIG ERROR: ${revalidated.error}`);
    params = revalidated.params;
    if (given(input.r0)) applied.r0 = input.r0;
  }

  // Review of the follow-up's phase B: the scenario keeps its fit, so the next run would fit an added intervention away (a baseline
  // fitted to 45% infected still showed 45% with distancing). A change to the interventions after a fitted run ends the fit and
  // keeps the fitted value; a call that passes fit fits again with the change in place.
  let previous: PreviousRun | null | undefined;
  let fitEnded: string | null = null;
  if (before?.run.fit && params.run.fit && input.fit === undefined && scenario.hasRun
    && JSON.stringify(before.interventions) !== JSON.stringify(params.interventions)) {
    previous = await deps.previousRun();
    const kept = previous ? keepFittedValue(params, previous) : null;
    if (kept) {
      params = kept.params;
      fitEnded = kept.note;
    }
  }
  if (before?.run.calibration && params.run.calibration && input.calibration === undefined && scenario.hasRun
    && JSON.stringify(before.interventions) !== JSON.stringify(params.interventions)) {
    previous = previous ?? await deps.previousRun();
    const kept = previous ? keepCalibratedValues(params, previous) : null;
    if (kept) {
      params = kept.params;
      fitEnded = kept.note;
    }
  }

  // Round-1 spec 1: after a run, a change of area starts the next scenario with the same settings
  let carried = false;
  if (areaChanged) {
    if (scenario.hasRun && !newScenario) {
      carryOverScenario(scenario, scenarioDisease(scenario, deps.contextText));
      deps.onScenarioStart();
      carried = true;
    }
    scenario.area = nextArea;
    // review: within the US a fetched coverage is one area's (a state's own, or the country's); the result says to fetch it again
    if (params.demographics.country?.toUpperCase() === "USA" && scenario.dataSources.some((f) => f.field.endsWith("_coverage") && f.field !== "uhc_coverage")) {
      applied.vaccination_coverage_note = "The vaccination coverage in the scenario was fetched before the area changed: call fetch_vaccination_coverage again so that it is the new area's (a US state has its own; any other area takes the country's).";
    }
  }
  scenario.params = params;
  scenario.countryIso3 = params.demographics.country;
  if (agesNow) {
    // the ages' source follows them: the state's, the country's bundled pyramid again, or none
    scenario.dataSources = scenario.dataSources.filter((f) => f.field !== "age_distribution_pct");
    const g = params.demographics;
    const ages = { "0-17": g.age_pct_under18, "18-64": g.age_pct_18_64, "65+": g.age_pct_over65 };
    if (agesNow === "state") scenario.dataSources.push(resolved("age_distribution_pct", ages, US_STATE_AGES));
    else if (agesNow === "country") scenario.dataSources.push(resolved("age_distribution_pct", ages, BUNDLED_PYRAMID));
    // "hand" and "default": no source; the ages are the user's or the default
  }
  const warnings = paramWarnings(scenario, params, deps.contextText);
  if (fitEnded) warnings.push(fitEnded);
  warnings.push(...calibrationWarnings(params, population ?? params.run.n_agents));
  for (const i of params.interventions) {
    if (i.type === "treatment" && i.delay_days > 0 && i.delay_days >= params.disease.dur_inf.mean_days) {
      warnings.push(`The treatment starts ${i.delay_days} days after a person becomes infectious, but the infectious period is ${params.disease.dur_inf.mean_days} days on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`);
    }
    if (i.type === "isolation" && i.delay_days > 0 && i.delay_days >= params.disease.dur_inf.mean_days) {
      warnings.push(`The isolation starts ${i.delay_days} days after a person becomes infectious, but the infectious period is ${params.disease.dur_inf.mean_days} days on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`);
    }
  }
  const approx_r0 = pyRound(approxR0(params), 2);
  const webOnly = webValues.length > 0 && webR0 === undefined && !given(input.r0);
  if (((chosen && chosen.parameter !== "r0") || webOnly) && before) {
    // Review of phase D: a reference for the infectious period, the contacts or the asymptomatic share keeps beta, as a typed value
    // does, so R0 moves; one press must not do that silently, least of all to an R0 the user chose from the same list.
    const r0Before = approxR0(before);
    if (Math.abs(approxR0(params) - r0Before) > R0_TOLERANCE * r0Before) {
      const earlier = scenario.dataSources.find((f) => f.field === "ref:r0" || f.field === "web:r0");
      const what = earlier?.field === "web:r0" ? "R0 from the web source confirmed earlier" : "R0 reference chosen earlier";
      const lost = earlier && !Object.hasOwn(referenceNotes(params, scenario), "disease.beta") ? ` The ${what} (${fmtValue(earlier.value)}) no longer stands.` : "";
      warnings.push(chosen
        ? `Applying this reference kept beta, so R0 moved from ${pyRound(r0Before, 2)} to ${approx_r0}.${lost} Pass r0, or choose an R0 reference again, to set it.`
        : `Applying these web values kept beta, so R0 moved from ${pyRound(r0Before, 2)} to ${approx_r0}.${lost} Pass r0, or the R0 in web_values again, to set it.`);
    }
  }
  if (chosen) {
    // Follow-up spec 9.4: the choice is a data source, replacing an earlier choice for the same parameter; its value is in the
    // unit it was applied in, so the tag can tell whether the value still stands.
    const e = chosen.estimate;
    const link = referenceHref(e);
    const field = `ref:${chosen.parameter}`;
    scenario.dataSources = scenario.dataSources.filter((f) => f.field !== field && f.field !== `web:${chosen.parameter}`);
    scenario.dataSources.push({ field, value: chosen.value, citation: `${e.title}${e.year !== undefined ? ` (${e.year})` : ""}.${link ? ` ${link}` : ""}`, description: "Chosen from the literature table", alternatives: [] });
  }
  for (const w of webValues) {
    // recorded like a chosen reference, under web: instead of ref:, replacing any earlier source for the same parameter
    scenario.dataSources = scenario.dataSources.filter((f) => f.field !== `ref:${w.parameter}` && f.field !== `web:${w.parameter}`);
    scenario.dataSources.push({ field: `web:${w.parameter}`, value: w.value, citation: `${w.title}${w.year !== undefined ? ` (${w.year})` : ""}. ${w.url}`, description: WEB_VALUE_DESCRIPTION, alternatives: [] });
  }
  // a survey is cited only while its share stands (pruneReferences below): a new figure, or one set another way, ends it
  if (pastInfection) {
    scenario.dataSources = scenario.dataSources.filter((f) => f.field !== PAST_INFECTION_FIELD);
    if (pastInfection.citation && pastInfection.share > 0) scenario.dataSources.push({ field: PAST_INFECTION_FIELD, value: pastInfection.share, citation: pastInfection.citation, description: PAST_INFECTION_DESCRIPTION, alternatives: [] });
  }
  // review of the disease scope: a scenario renamed to a disease the database covers does not keep another disease's web sources
  if (scenario.disease && lookup(scenario.disease)) scenario.dataSources = scenario.dataSources.filter((f) => !f.field.startsWith("web:") || f.field === PAST_INFECTION_FIELD);
  pruneReferences(scenario);                                          // a reference is cited only while its value stands
  const changed: PathChange[] = before ? changedPaths(before as unknown as Obj, params as unknown as Obj) : [];
  if (scenario.hasRun && changed.length > 0) {
    // Spec 11: a lever is taken when the applied patch carries every one of its paths with its value.
    if (previous === undefined) previous = await deps.previousRun();
    for (const match of matchedLevers(previous, changed, params)) deps.onOptionChosen(previous!.id, match.diagnosticId, match.patch, match.interventions);
  }
  const config = configView(params, scenario.disease);
  // The run mode (spec 2026-11-20): what the rule recommends and why, and which reasons for agents this change added, so EpiChat
  // knows whether to ask, and whether to ask again after a compartmental choice
  // the rule reads the scenario without its chosen mode and with its initial infections in people (ruleView, 2026-12-05)
  const inAgents = (p: SimParams) => ruleView(p, popScaleFor(scalingPopulation(scenario), p.run.n_agents));
  const advice = recommendSolver(inAgents(params));
  const agentCodes = (a: typeof advice) => a.reasons.map((r) => r.code).filter((c) => (AGENT_CODES as readonly string[]).includes(c));
  // (review, 2026-12-12: the rule gives no early_dieout while the start day is fitted; when that calibration ends, on a lever
  // or a change of interventions, the seed is still the outbreak's first cases and the run it is compared with was
  // compartmental, so the reason is not one this change added: it is read from the scenario before without its calibration too)
  const earlier = before ? [...agentCodes(recommendSolver(inAgents(before))), ...(before.run.calibration?.fit_start ? agentCodes(recommendSolver(inAgents({ ...before, run: { ...before.run, calibration: null } }))) : [])] : null;
  // test run of 2026-12-11: a scenario that needs agents (a treatment with a delay) after a compartmental run would be compared
  // with that run across the modes, so the result says the baseline has to be run again as agents. The mode is the one the last
  // run was made in, not the one chosen (review: a repair can run as agents, and the mode can be changed without a run), and the
  // flag stays until that run is made, so a question asked in between does not lose it.
  if (scenario.hasRun && advice.required && previous === undefined) previous = await deps.previousRun();
  const acrossModes = scenario.hasRun && advice.required && previous?.stats?.solver === "ode";
  const solver = { chosen: params.run.solver, ...advice, new_reasons: earlier ? agentCodes(advice).filter((c) => !earlier.includes(c)) : [], ...(acrossModes ? { baseline_was_compartmental: true } : {}) };
  // owner's test 2026-12-04: initial cases below one agent, and the ways to run them, for EpiChat to ask before running
  const small = smallSeed(params, popScaleFor(scalingPopulation(scenario), params.run.n_agents), advice.required, deps.limits.maxAgentYears);
  // the owner's decision of 2026-12-15: a compartmental run with the default seeding starts from 10 people, said before the run too
  const defaultStart = defaultStartView(params, scalingPopulation(scenario));
  const place = nextArea ? nextArea.name : `${scenario.countryIso3 ? countryName(scenario.countryIso3) : "the country"} as a whole`;
  const started = carried ? { new_scenario: `A new scenario started for ${place} with the same settings; earlier runs stay under the previous scenario.` } : {};
  return {
    content: JSON.stringify({ applied, changed, approx_r0, config, warnings, solver, ...(small ? { small_seed: small } : {}), ...defaultStart, ...started, ...(scenarioDisease(scenario, deps.contextText) === null ? { disease_note: NO_DISEASE_NOTE } : {}) }),
    payload: { kind: "config", applied, changed, approx_r0, config, warnings, new_scenario: newScenario || carried, ...(carried ? { carried_over: true } : {}), population: populationView(scenario), params, sources: scenarioSources(scenario, deps.contextText), ...noted(scenarioReferences(scenario)), chosen: chosenSources(scenario) },
  };
}
