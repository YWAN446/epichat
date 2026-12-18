/**
 * A scenario with three runs for the report tests: a baseline, a 90% vaccine run, and a run whose series was lost. And every
 * branch of a report (everyBranch): inputs that between them reach every fixed sentence of lib/report/compose.ts.
 */
import type { ReportRun } from "@/lib/db/runs";
import type { ComposeInput } from "@/lib/report/compose";
import type { ReportNarrative } from "@/lib/report/document";
import type { CalibrationResult } from "@/lib/sim/calibration";
import type { Diagnostic, ModelDiagram, RepairRecord, SimStats, Spread } from "@/lib/sim/client";
import type { SimParams } from "@/lib/sim/params";
import { emptyScenario, type DiseasePayload, type Scenario } from "@/lib/tools/types";
import { params, rf } from "../tools/helpers";

const DAYS = Array.from({ length: 366 }, (_, i) => i);
/** A bump peaking on `peakDay` at `peak`. */
const curve = (peak: number, peakDay: number) => DAYS.map((d) => Math.round(peak * Math.exp(-((d - peakDay) ** 2) / (2 * 20 ** 2))));

const stats = (peak: number, peakDay: number, total: number, deaths: number) => ({ peak_infections: peak, peak_day: peakDay, total_infected: total, total_deaths: deaths, n_agents: 10000, sim_days: 366, starsim_version: "3.3.2" });

function run(id: string, createdAt: string, over: Partial<ReportRun> = {}): ReportRun {
  return {
    id,
    createdAt,
    index: Number(id.split("-").at(-1)) || 1,
    effectiveParams: params({ n_agents: 10000, sim_dur_years: 1, country: "KEN" }),
    stats: stats(900, 40, 4000, 12),
    statsAgents: stats(900, 40, 4000, 12),
    popScale: 1,
    series: { day: DAYS, n_infected: curve(900, 40) },
    repairs: [],
    warnings: [],
    dataSources: [],
    ...over,
  };
}

export const LITERATURE: DiseasePayload = {
  kind: "disease",
  canonical_name: "measles",
  display_name: "Measles",
  parameters: { r0: { status: "ok", n_estimates: 11, unit: "dimensionless", min: 12, max: 18, typical: 15, source: "https://pubmed.ncbi.nlm.nih.gov/28757186/" } },
};

export const FIXTURE: ComposeInput = {
  scenario: {
    ...emptyScenario(),
    params: params({ n_agents: 10000, sim_dur_years: 1, country: "KEN" }),
    disease: "measles",
    countryIso3: "KEN",
    totalPopulation: 55_100_586,
    dataSources: [rf("birth_rate", 28.3, "https://population.un.org/"), rf("total_population", 55_100_586, "https://population.un.org/")],
    hasRun: true,
  },
  runs: [
    run("run-1", "2026-10-09T10:00:00Z"),
    run("run-2", "2026-10-09T10:05:00Z", {
      effectiveParams: params({ n_agents: 10000, sim_dur_years: 1, country: "KEN", interventions: [{ type: "vaccine", coverage: 0.9, start_day: 0 }] }),
      stats: stats(300, 55, 1250, 3),
      statsAgents: stats(300, 55, 1250, 3),
      series: { day: DAYS, n_infected: curve(300, 55) },
    }),
    run("run-3", "2026-10-09T10:10:00Z", { stats: stats(700, 45, 3000, 9), statsAgents: stats(700, 45, 3000, 9), series: null }),
  ],
  recap: ["Measles in Kenya, SIR model, one year", "UN demographics applied"],
  literature: LITERATURE,
  narrative: {
    summary: "Measles would spread fast.\n\nVaccination at 90% halves the peak.",
    meaning: "- Run 2 beats run 1\n- Deaths stay low",
    limitations: "Homogeneous mixing.",
    next_steps: "Try 95%.",
  },
  version: 2,
  conversationTitle: "Measles in Kenya",
};

/* Every branch of a report (multi-language stage 4): what English says in each is recorded (tests/i18n/englishUnchanged.test.ts) */

/** Every 14 days over half a year: few points, so that the recordings stay short. */
const FORTNIGHTS = Array.from({ length: 14 }, (_, i) => i * 14);
const hump = (peak: number, day: number) => FORTNIGHTS.map((d) => Math.round(peak * Math.exp(-((d - day) ** 2) / (2 * 28 ** 2))));
const times = (values: number[], f: number) => values.map((v) => Math.round(v * f));
const running = (values: number[]) => {
  let sum = 0;
  return values.map((v) => (sum += v));
};

/** A run's headline numbers, in people. */
type Shape = { peak: number; day: number; total: number; deaths: number };
type RunOver = { params?: SimParams; stats?: Partial<SimStats>; series?: Record<string, number[]> | null; diagnostics?: Diagnostic[]; popScale?: number; repairs?: RepairRecord[]; createdAt?: string };

/** The settings of a run of 20,000 agents in Kenya for half a year, with `over`. */
const settings = (over: Record<string, unknown> = {}): SimParams => params({ n_agents: 20000, sim_dur_years: 0.5, country: "KEN", ...over });
const replicated = (p: SimParams, n: number): SimParams => ({ ...p, run: { ...p.run, n_replicates: n } });

/**
 * A run of 20,000 agents for half a year, made with Starsim 4.0.0 since 7 December 2026 (it counts the infectious at their peak
 * apart), with the checks of `over` (none unless said; `diagnostics: undefined` for a run stored before them): its curve of
 * people infected, and the series of `over`. Its numbers in agents are those in people over popScale.
 */
function branchRun(index: number, shape: Shape, over: RunOver = {}): ReportRun {
  const popScale = over.popScale ?? 1;
  const stats: SimStats = {
    peak_infections: shape.peak, peak_day: shape.day, total_infected: shape.total, total_deaths: shape.deaths, peak_infectious: Math.round(shape.peak * 0.6), n_agents: 20000, sim_days: 183,
    solver: "abm", starsim_version: "4.0.0", ...over.stats,
  };
  const agents = (n: number) => Math.round(n / popScale);
  return {
    id: `run-${index}`, createdAt: over.createdAt ?? "2026-12-10T10:00:00Z", index, effectiveParams: over.params ?? settings(), popScale,
    stats, statsAgents: { ...stats, peak_infections: agents(stats.peak_infections), total_infected: agents(stats.total_infected), total_deaths: agents(stats.total_deaths) },
    ...("diagnostics" in over ? { diagnostics: over.diagnostics } : { diagnostics: [] }),
    series: over.series === null ? null : { day: FORTNIGHTS, n_infected: hump(shape.peak, shape.day), ...over.series },
    repairs: over.repairs ?? [], warnings: [], dataSources: [],
  };
}

/** A spread over replicates, with its median (since 7 December 2026) or without. */
const spread = (value: number, low: number, high: number, median: boolean): Spread => ({ mean: value, ...(median ? { median: value } : {}), min: low, max: high });
/** The headline numbers of `n` replicates, `died` of them died out early. */
function summary(n: number, died: number, shape: Shape, median = true): NonNullable<SimStats["replicate_summary"]> {
  const around = (value: number) => spread(value, Math.round(value * 0.8), Math.round(value * 1.2), median);
  return { n, ...(died > 0 ? { died_out: died } : {}), peak_day: spread(shape.day, shape.day - 4, shape.day + 6, median), peak_infections: around(shape.peak), total_infected: around(shape.total), total_deaths: around(shape.deaths), attack_rate_pct: around(shape.total / 200) };
}
/** The 10th and 90th percentiles of replicates under `key`. */
const replicateBand = (shape: Shape, key = "n_infected") => ({ [`${key}_p10`]: times(hump(shape.peak, shape.day), 0.8), [`${key}_p90`]: times(hump(shape.peak, shape.day), 1.2) });
/** The 95% range of a compartmental run's curve over its fit's posterior. */
const fitBand = (shape: Shape) => ({ n_infected_low95: times(hump(shape.peak, shape.day), 0.85), n_infected_high95: times(hump(shape.peak, shape.day), 1.15) });
const posterior = (shape: Shape, over: Partial<NonNullable<SimStats["posterior"]>> = {}): NonNullable<SimStats["posterior"]> => ({
  n: 200, level: 95, of: ["r0"], peak_day: [shape.day - 2, shape.day + 3], peak_infections: [Math.round(shape.peak * 0.9), Math.round(shape.peak * 1.1)],
  total_infected: [Math.round(shape.total * 0.9), Math.round(shape.total * 1.1)], total_deaths: [Math.round(shape.deaths * 0.9), Math.round(shape.deaths * 1.1)], ...over,
});
const check = (id: string, title: string, evidence: Record<string, unknown> = {}, severity: Diagnostic["severity"] = "warning"): Diagnostic => ({ id, severity, title, evidence, levers: [] });
/** Cumulative infections and Rt, for the figures beside the curve. */
const cumulativeAndRt = (shape: Shape, rt = true) => ({ cum_infections: running(times(hump(shape.peak, shape.day), shape.total / 6 / shape.peak)), ...(rt ? { rt: FORTNIGHTS.map((d) => Number((2.4 * Math.exp(-d / 70)).toFixed(2))) } : {}) });

const BASE: Shape = { peak: 3000, day: 56, total: 12_000, deaths: 40 };
const CAMPAIGN = { type: "vaccine", kind: "campaign", coverage: 0.6, start_day: 20, end_day: 60 };
const UN_KENYA = "UN WPP 2024, Kenya (KEN), 2024. https://population.un.org/dataportal/";
const KENYA: Scenario = {
  ...emptyScenario(), params: settings(), disease: "measles", countryIso3: "KEN", totalPopulation: 56_400_000, hasRun: true,
  dataSources: [rf("total_population", 56_400_000, UN_KENYA), rf("birth_rate", 27.4, UN_KENYA)],
};
const NARRATIVE: ReportNarrative = {
  summary: "An epidemic over half a year, run as agents and compared run by run.",
  meaning: "- The measures lower the peak.\n- Deaths stay low.",
  limitations: "Everyone mixes with everyone else at the same rate.",
  next_steps: "Try the measures earlier.",
};
/** The literature with a parameter of each status. */
const EVERY_STATUS: DiseasePayload = {
  kind: "disease", canonical_name: "measles", display_name: "Measles",
  parameters: {
    r0: { status: "ok", n_estimates: 11, unit: "dimensionless", min: 12, max: 18, typical: 15, source: "https://pubmed.ncbi.nlm.nih.gov/28757186/" },
    incubation_days: { status: "under_review", n_estimates: 4, unit: "days", min: 10, max: 14, source: "https://example.org/incubation" },
    infectious_days: { status: "estimates_only", n_estimates: 2, unit: "days", typical: 8 },
    fatality_rate: { status: "no_source", n_estimates: 0 },
  },
};

const branch = (over: Partial<ComposeInput> & Pick<ComposeInput, "runs">): ComposeInput => ({ scenario: KENYA, recap: [], literature: null, narrative: NARRATIVE, version: 1, conversationTitle: "Measles in Kenya", ...over });

const WEEKS = [0, 7, 14, 21, 28, 35, 42, 49];
const CASES = [12, 30, 75, 160, 310, 520, 640, 560];
const DEATHS = [0, 0, 1, 2, 4, 7, 9, 8];
/** A fit of R0 to weekly cases (with the 95% range of the fitted curve) and deaths (without one), whose curves follow them. */
const CALIBRATION = {
  r0: 14.2, r0_before: 15, r0_low: 13.6, r0_high: 14.8, interval_method: "curvature", interval_df: 6, reporting_rate: 0.25, start_day: 0, period_days: 7, population: 20000,
  series: ["cases", "deaths"], dispersion: 8.4, deaths_dispersion: 30, death_reporting_rate: 0.8, death_delay_days: 7, fitted: ["r0"], converged: true, stand_in: null, at_bound: [],
  days: WEEKS, observed: CASES, expected: times(CASES, 1.05), expected_low: times(CASES, 0.85), expected_high: times(CASES, 1.25), error: 0.08,
  deaths_observed: DEATHS, deaths_expected: DEATHS.map((v) => v * 1.1), deaths_error: 0.2,
} as CalibrationResult;
/** The same fit to the deaths alone. */
const DEATHS_ALONE = { ...CALIBRATION, series: ["deaths"], observed: undefined, expected: undefined, expected_low: undefined, expected_high: undefined, error: undefined, dispersion: undefined } as CalibrationResult;

/** SEIR as Starsim draws it, with or without the deaths from other causes that every state has. */
const seir = (births: boolean): ModelDiagram => ({
  states: ["S", "E", "I", "R"],
  flows: [
    { from: "S", to: "E", name: "infection", detail: "43.97 per year × I", transmission: true }, { from: "E", to: "I", name: "onset", detail: "11 days", transmission: false },
    { from: "I", to: "R", name: "recovery", detail: "8 days, p = 0.985", transmission: false }, { from: "I", to: null, name: "death", detail: "8 days, p = 0.015", transmission: false },
    ...(births ? [{ from: "S", to: null, name: "deaths", detail: "5.3 per 1,000 a year", transmission: false }] : []),
  ],
});
/** More states than Word and PDF can draw (DIAGRAM_LIMITS). */
const TOO_LARGE: ModelDiagram = {
  states: Array.from({ length: 41 }, (_, k) => `S${k}`),
  flows: Array.from({ length: 40 }, (_, k) => ({ from: `S${k}`, to: `S${k + 1}`, name: k === 0 ? "infection" : `stage_${k}`, detail: "2 days", transmission: k === 0 })),
};
/** A run as agents that stands for 1,170 people each, started from `seed` people. */
const seeded = (seed: number): SimParams => {
  const p = settings();
  return { ...p, disease: { ...p.disease, seed: { mode: "count", value: seed, day: 0 } }, run: { ...p.run, solver: "abm" } };
};
const LOMBARDY: Scenario = {
  ...emptyScenario(), disease: "covid19", countryIso3: "ITA", hasRun: true,
  params: params({ schema_version: 2, disease: { library: "covid", r0_target: 2.5 }, demographics: { country: "ITA" }, run: { n_agents: 20000, sim_dur_years: 0.5 } }),
  area: { name: "Lombardy", population: 10_000_000, countryIso3: "ITA", source: { kind: "web", title: "ISTAT, population on 1 January 2024", url: "https://example.org/istat" } },
};
const NIPAH = "Nipah virus outbreaks in Kerala: a review (2023). https://example.org/nipah-review";

/** Each input of everyBranch by the name of its recordings (report-branch-<name>.json.txt). */
export function namedBranches(): [name: string, input: ComposeInput][] {
  const D2: Shape = { peak: 2000, day: 59, total: 9000, deaths: 30 };
  const D4: Shape = { peak: 2999, day: 55, total: 11_995, deaths: 41 };
  const D5: Shape = { peak: 2500, day: 60, total: 10_000, deaths: 35 };
  const M2: Shape = { peak: 4000, day: 77, total: 26_000, deaths: 50 };
  const M1: Shape = { peak: 5000, day: 70, total: 30_000, deaths: 60 };
  const LIB: Shape = { peak: 4000, day: 80, total: 15_000, deaths: 90 };
  const R2: Shape = { peak: 2600, day: 60, total: 11_000, deaths: 35 };
  const DIED: Shape = { peak: 4, day: 6, total: 6, deaths: 0 };
  const PEOPLE: Shape = { peak: 300_000, day: 56, total: 1_200_000, deaths: 4000 };
  const routine = { type: "vaccine", coverage: 0.4, start_day: 10 };
  return [
    // one run, the title made from the scenario, the recap as the decisions, the literature with each status, one Starsim version;
    // its Rt, unshaded and drawn for every run
    ["one-run", branch({ runs: [branchRun(1, BASE, { series: { rt: cumulativeAndRt(BASE).rt! } })], recap: ["Measles in Kenya, SIR model, 182 days", "UN demographics applied"], literature: EVERY_STATUS })],
    // a baseline without interventions against four measures: a difference of days and of none, of one day, with and without a
    // share; the measures shaded, a measure in two runs shaded once; cumulative infections, Rt missing for a run; a run without a
    // curve; a title and decisions given; no data fetched
    ["differences", branch({
      scenario: { ...KENYA, totalPopulation: null, dataSources: [] }, version: 3,
      narrative: { ...NARRATIVE, title: "Measles in Kenya: four measures against none", decisions: ["Compared four measures with no measures", "Ran every run as agents"] },
      runs: [
        branchRun(1, BASE, { series: cumulativeAndRt(BASE) }),
        branchRun(2, D2, { params: settings({ interventions: [CAMPAIGN] }), series: cumulativeAndRt(D2) }),
        branchRun(3, BASE, { params: settings({ interventions: [CAMPAIGN, { type: "transmission_reduction", scale: 0.3, start_day: 30 }] }), series: cumulativeAndRt(BASE) }),
        branchRun(4, D4, { params: settings({ interventions: [{ type: "contact_reduction", scale: 0.4, start_day: 40, end_day: 82 }, { type: "treatment", coverage: 0.5, delay_days: 0 }] }), stats: { rt_missing: "measures" }, series: cumulativeAndRt(D4, false) }),
        branchRun(5, D5, { params: settings({ interventions: [{ type: "isolation", coverage: 0.5, start_day: 50 }] }), series: null }),
      ],
    })],
    // every run with interventions, so the first is the baseline, and a measure in both runs shaded once; people infected again
    // in every run; compartmental runs; cumulative infections and Rt shaded, Rt drawn for every run
    ["baseline-measures", branch({
      narrative: { ...NARRATIVE, decisions: ["Vaccinated 40% of people from day 10 in every run"] }, recap: ["A recap the decisions replace"],
      runs: [
        branchRun(1, M1, { params: settings({ interventions: [routine] }), stats: { repeat_infections: true, solver: "ode" }, series: cumulativeAndRt(M1) }),
        branchRun(2, M2, { params: settings({ interventions: [routine, { type: "transmission_reduction", scale: 0.3, start_day: 30 }] }), stats: { repeat_infections: true, solver: "ode" }, series: cumulativeAndRt(M2) }),
      ],
    })],
    // Starsim's library model with hospital and intensive care, people infected again in some runs, each of the five measures
    // delivered; an area whose population is from the web
    ["library-and-measures", branch({
      scenario: LOMBARDY, version: 2,
      runs: [
        branchRun(1, LIB, { params: LOMBARDY.params!, stats: { library: "covid", peak_hospital: 300, peak_hospital_day: 86, peak_icu: 40, peak_icu_day: 90, repeat_infections: true } }),
        branchRun(2, D5, {
          params: params({ schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 5 } }, demographics: { country: "ITA" }, run: { n_agents: 20000, sim_dur_years: 0.5 }, interventions: [
            { type: "vaccine", coverage: 0.4, start_day: 10 }, { type: "treatment", coverage: 0.5, delay_days: 1 }, { type: "testing", coverage: 0.2, every_days: 7 }, { type: "isolation", coverage: 0.5, start_day: 20 },
          ] }),
          stats: { delivered: { vaccine_0: 8000, treatment_1: 1200, testing_2: 30_000, positive_testing_2: 900, cured_testing_2: 850, isolation_3: 2000 } },
        }),
      ],
    })],
    // a warning of each check epichat/sim/diagnostics.py gives as one (most_died_out: "replicates"), two checks that are not
    // warnings, and runs that ended before their epidemic did: one while infections were still rising, one after its peak
    ["warnings", branch({
      runs: [
        branchRun(1, { peak: 5, day: 0, total: 5, deaths: 0 }, { diagnostics: [check("early_fadeout", "The seeding infected nobody"), check("what_if", "Interventions to try", {}, "info")] }),
        branchRun(2, { peak: 12, day: 6, total: 30, deaths: 0 }, { diagnostics: [check("early_fadeout", "The outbreak died out early")] }),
        branchRun(3, { peak: 2000, day: 0, total: 9000, deaths: 900 }, { diagnostics: [check("instant_peak", "The peak is the seeding itself"), check("cfr_out_of_range", "The case fatality ratio is outside the literature range"), check("coarse_step", "The one-day step is coarse for this disease", {}, "info")] }),
        branchRun(4, { peak: 3000, day: 40, total: 15_000, deaths: 30 }, { diagnostics: [check("sub_person_rebound", "Infections fell below one person and came back"), check("unfinished", "The run ended before the epidemic did", { still_rising: false })] }),
        branchRun(5, { peak: 4000, day: 182, total: 14_000, deaths: 20 }, { diagnostics: [check("unfinished", "The run ended before the epidemic did", { still_rising: true })] }),
      ],
    })],
    // runs stored before 7 December 2026 (the infectious counted at their peak and in their curve, means of replicates, a band
    // under the infectious; before 21 November without a Starsim version) beside a later one
    ["stored-before", branch({
      runs: [
        branchRun(1, BASE, { createdAt: "2026-12-01T10:00:00Z", params: replicated(settings(), 3), diagnostics: undefined, stats: { peak_infectious: undefined, starsim_version: "3.3.2", replicate_summary: summary(3, 0, BASE, false) }, series: replicateBand(BASE, "n_infectious") }),
        branchRun(2, D5, { createdAt: "2026-11-15T10:00:00Z", diagnostics: undefined, stats: { peak_infectious: undefined, starsim_version: undefined }, series: replicateBand(D5) }),
        branchRun(3, D2, { params: replicated(settings(), 3), stats: { replicate_summary: summary(3, 0, D2) }, series: replicateBand(D2) }),
      ],
    })],
    // replicates of which none, some and all died out early, each run's band
    ["replicates", branch({
      runs: [
        branchRun(1, BASE, { params: replicated(settings(), 3), stats: { replicate_summary: summary(3, 0, BASE) }, series: replicateBand(BASE) }),
        branchRun(2, R2, { params: replicated(settings(), 4), stats: { replicate_summary: summary(4, 2, R2) }, series: replicateBand(R2), diagnostics: [check("most_died_out", "2 of 4 replicates died out early")] }),
        branchRun(3, DIED, { params: replicated(settings(), 3), stats: { replicate_summary: summary(3, 3, DIED) }, series: replicateBand(DIED), diagnostics: [check("early_fadeout", "The outbreak died out early")] }),
      ],
    })],
    // a compartmental run fitted to counts alone: its band, its ranges and the runs they are of
    ["fit-band", branch({ runs: [branchRun(1, BASE, { stats: { solver: "ode", posterior: posterior(BASE) }, series: fitBand(BASE) })] })],
    // two fitted runs' bands and a band of replicates
    ["fit-bands-and-replicates", branch({
      runs: [
        branchRun(1, BASE, { stats: { solver: "ode", posterior: posterior(BASE, { of: ["r0", "reporting_rate"] }) }, series: fitBand(BASE) }),
        branchRun(2, D2, { stats: { solver: "ode", posterior: posterior(D2, { approximate: true, held: ["start_day"] }) }, series: fitBand(D2) }),
        branchRun(3, R2, { params: replicated(settings(), 3), stats: { replicate_summary: summary(3, 0, R2) }, series: replicateBand(R2) }),
      ],
    })],
    // a calibration to weekly cases and deaths; the model's diagram without deaths from other causes
    ["calibration", branch({ runs: [branchRun(1, BASE, { stats: { solver: "ode", calibration: CALIBRATION, diagram: seir(false) } })] })],
    ["calibration-deaths", branch({ runs: [branchRun(1, BASE, { stats: { solver: "ode", calibration: DEATHS_ALONE } })] })],
    // a model split by age
    ["by-age", branch({
      runs: [branchRun(1, BASE, {
        stats: { by_age: { groups: ["0-4", "5-17", "18-64", "65+"], people: [3000, 5600, 10_600, 800], infections: [2600, 4800, 4300, 300], deaths: [20, 8, 9, 3] } },
        series: Object.fromEntries([0, 1, 2, 3].map((k) => [`new_infections_age${k}`, times(hump(100 - k * 20, 50 + k * 4), 1)])),
      })],
    })],
    // an area of the country with the population the user set, and a fit to one number
    ["area-and-fit", branch({
      scenario: { ...KENYA, area: { name: "Example County", population: 2_000_000, countryIso3: "KEN", source: { kind: "user" } } },
      runs: [branchRun(1, BASE, { stats: { fit: { target: "attack_rate", wanted: 0.6, achieved: 0.59, lever: "disease.beta", value: 41.5, runs: 5 } } })],
    })],
    // no disease named and no country: an area alone
    ["no-disease", branch({
      scenario: { ...emptyScenario(), params: settings({ country: null }), hasRun: true, area: { name: "Example City", population: 2_000_000, countryIso3: null, source: { kind: "user" } } },
      runs: [branchRun(1, BASE, { params: settings({ country: null }) })],
    })],
    // data of every source, a literature value and a web value among them
    ["data-sources", branch({
      scenario: {
        ...KENYA,
        dataSources: [
          ...KENYA.dataSources, rf("mcv1_coverage", 89, "WHO/UNICEF estimates, KEN, 2024"), rf("mcv2_coverage", 64, "https://data.cdc.gov/Vaccinations/example"),
          rf("dtp3_coverage", 88, "WHO GHO, KEN, 2023. https://www.who.int/data/gho"), rf("treatment_capacity", 1.4, "WB WDI, KEN, 2021"), rf("death_rate", 5.3, "Kenya National Bureau of Statistics, 2019 census"),
          rf("ref:r0", 14, "The basic reproduction number (R0) of measles: a systematic review (2017). https://pubmed.ncbi.nlm.nih.gov/28757186/"), rf("web:infectious_days", 9, "A serosurvey of measles in Nairobi (2022). https://example.org/survey"),
        ],
      },
      runs: [branchRun(1, BASE)],
    })],
    // values from the web alone, of a disease the database does not know
    ["web-values", branch({
      scenario: { ...emptyScenario(), params: settings({ country: "IND" }), disease: "nipah", countryIso3: "IND", hasRun: true, dataSources: [rf("web:r0", 2, NIPAH), rf("web:infectious_days", 10, NIPAH)] },
      runs: [branchRun(1, BASE, { params: settings({ country: "IND" }) })],
    })],
    // the model's diagram with the deaths from other causes; repairs; a seed that ran as one agent and one that ran as several
    ["diagram", branch({
      runs: [
        branchRun(1, PEOPLE, { popScale: 1170, params: seeded(20), repairs: [
          { attempt: 1, error: "The transmission rate was too high for the network.", changes: [{ field: "disease.beta", from: 60, to: 43.97 }, { field: "network.n_contacts", from: 40, to: 20 }] },
          { attempt: 2, error: "Starsim stopped: the run took too long." },
        ] }),
        branchRun(2, PEOPLE, { popScale: 1170, params: seeded(3000), stats: { diagram: seir(true) } }),
      ],
    })],
    // a diagram too large to draw; no decisions and no recap; a title given
    ["diagram-too-large", branch({ narrative: { ...NARRATIVE, title: "A model of many stages" }, runs: [branchRun(1, BASE, { stats: { diagram: TOO_LARGE } })] })],
    // no runs: what composeReport writes for a scenario alone (write_report refuses before it)
    ["no-runs", branch({ scenario: { ...KENYA, params: settings({ country: null }), countryIso3: null, totalPopulation: null, dataSources: [] }, runs: [] })],
  ];
}

/** Inputs that between them reach every fixed sentence of lib/report/compose.ts, in the order of namedBranches. */
export function everyBranch(): ComposeInput[] {
  return namedBranches().map(([, input]) => input);
}
