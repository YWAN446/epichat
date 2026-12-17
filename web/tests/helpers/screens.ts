/**
 * What EpiChat says in English today, kept to prove that moving its texts into the catalogue changes none of them
 * (tests/i18n/englishUnchanged.test.ts), and the pages to render in every language: a conversation through every tool, and
 * every screen of the interface as a static render can reach it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createElement as h, createRef, type ReactNode } from "react";
import { expect, vi } from "vitest";

const page = vi.hoisted(() => ({ participant: null as unknown, locale: "en" as "en" | "es" | "fr" | "zh" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {} }),
  redirect: (to: string) => { throw new Error(`redirected to ${to}`); },
  notFound: () => { throw new Error("not found"); },
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: {} }) }));
vi.mock("@/lib/participant.server", () => ({ loadParticipant: async () => page.participant }));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));

import ConsentPage from "@/app/consent/page";
import ProfilePage from "@/app/profile/page";
import { Chart } from "@/components/Chart";
import { Chat } from "@/components/Chat";
import { Composer } from "@/components/Composer";
import { ConsentForm } from "@/components/ConsentForm";
import { OwnRunsProvider } from "@/components/RunCode";
import { ShareDialog } from "@/components/ShareDialog";
import { SharedConversation } from "@/components/SharedConversation";
import type { DisplayTurn } from "@/components/Turn";
import { CompareRuns } from "@/components/panel/CompareRuns";
import { DetailsPanel, type DetailsSection } from "@/components/panel/DetailsPanel";
import { MemoryItem, Preferences, ProfilePanel } from "@/components/panel/ProfilePanel";
import { ReportSection } from "@/components/panel/ReportSection";
import { RunsSection } from "@/components/panel/RunsSection";
import { TutorialWorkspace } from "@/components/tutorial/TutorialWorkspace";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { COMPARE_VIEWS } from "@/lib/client/compare";
import type { ShareState } from "@/lib/client/share";
import { loadSettings } from "@/lib/config";
import { loadConsent, withContact } from "@/lib/consent";
import type { ReportRun } from "@/lib/db/runs";
import { CHART_VIEWS, MEMORY_KINDS } from "@/lib/enums";
import type { Locale } from "@/lib/i18n/locales";
import type { Participant } from "@/lib/participant.server";
import type { Memory } from "@/lib/profile/about";
import { diseaseOptions } from "@/lib/profile/options";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import type { Profile } from "@/lib/profiles";
import type { ReportDocument } from "@/lib/report/document";
import type { CalibrationResult } from "@/lib/sim/calibration";
import type { Diagnostic, SimStats, SimSuccess } from "@/lib/sim/client";
import type { SimParams } from "@/lib/sim/params";
import { TERMS_VERSION } from "@/lib/terms";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { describeParameters } from "@/lib/tools/describeParameters";
import { fetchDemographics } from "@/lib/tools/fetchDemographics";
import { fetchHealthSystem } from "@/lib/tools/fetchHealthSystem";
import { fetchVaccinationCoverage } from "@/lib/tools/fetchVaccinationCoverage";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { runSimulation } from "@/lib/tools/runSimulation";
import type { CardPayload, RunRecord, ToolDeps, ToolOutcome } from "@/lib/tools/types";
import { writeReport, type WriteReportArgs } from "@/lib/tools/writeReport";
import { loadRecording } from "@/lib/tutorial/recording";
import { renderIn } from "./i18n";
import { makeDeps, rf, type FakeDeps } from "../tools/helpers";

/* The recordings */

const FOLDER = new URL("../fixtures/english/", import.meta.url);

/** Where two texts first differ, with some of each around it: the line of a long recording to look at. */
function firstDifference(before: string, now: string): string {
  let at = 0;
  while (at < before.length && before[at] === now[at]) at++;
  const line = before.slice(0, at).split("\n").length;
  const around = (text: string) => JSON.stringify(text.slice(Math.max(0, at - 80), at + 80));
  return `first difference at line ${line}:\n  was ${around(before)}\n  now ${around(now)}`;
}

/** Compares `text` with the recording `name` of tests/fixtures/english/; WRITE_ENGLISH=1 writes it instead. Line endings do not count. */
export function recorded(name: string, text: string): void {
  const file = new URL(name, FOLDER);
  const now = text.replaceAll("\r\n", "\n");
  if (process.env.WRITE_ENGLISH === "1") {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(file, now, "utf8");
    return;
  }
  if (!existsSync(file)) throw new Error(`There is no recording ${name}: run the test with WRITE_ENGLISH=1 to write it.`);
  const before = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  if (now !== before) expect(now, `${name} no longer says what English said; ${firstDifference(before, now)}`).toBe(before);
}

/**
 * A screen as its recording keeps it: static markup in English, less React's `<!-- -->` text separators and the numbers of
 * useId (neither is seen, and both move when a label is split into parts), with each element on its own line.
 */
export function markup(node: ReactNode): string {
  return renderIn("en", node).replaceAll("<!-- -->", "").replace(/_R_[0-9a-zA-Z]+_/g, "_R_id_").replaceAll("<", "\n<");
}

/* The conversation: measles in Nairobi, three runs and a report, through every tool */

/** Every time a page shows: fixed, so that nothing depends on the day or the machine's time zone. */
const NOW = "2026-10-09T12:00:00.000Z";
const EARLIER = "2026-10-01T12:00:00.000Z";

const UN = "UN WPP 2024, Kenya (KEN), 2024. https://population.un.org/dataportal/";
const KENYA_UN = [rf("age_distribution_pct", { "0-17": 46.2, "18-64": 51, "65+": 2.8 }, UN), rf("total_population", 56_400_000, UN), rf("birth_rate", 27.4, UN), rf("death_rate", 5.3, UN)];
const KENYA_WB = [
  { ...rf("treatment_capacity", 1.4, "WB WDI, KEN, 2021"), description: "hospital beds/1,000", alternatives: [{ ...rf("treatment_capacity", 0.2, "WB WDI, KEN, 2021"), description: "physicians/1,000" }] },
  { ...rf("uhc_coverage", 53, "WB WDI, KEN, 2021"), description: "UHC service coverage index 0–100" },
];
const KENYA_UNICEF = [rf("mcv1_coverage", 89, "WHO/UNICEF estimates, KEN, 2024"), rf("mcv2_coverage", 64, "WHO/UNICEF estimates, KEN, 2024")];

const DAYS = Array.from({ length: 183 }, (_, d) => d);
const bump = (peak: number, day: number, width = 16) => DAYS.map((d) => Math.round(peak * Math.exp(-((d - day) ** 2) / (2 * width ** 2))));
const running = (daily: number[]) => {
  let sum = 0;
  return daily.map((v) => (sum += v));
};

/** The series of an epidemic in `people` that peaks on `day` and infects `total` in all. */
function curves(people: number, peak: number, day: number, total: number): Record<string, number[]> {
  const infected = bump(peak, day);
  const shape = bump(1000, day - 5);
  const sum = shape.reduce((a, b) => a + b, 0);
  const incidence = shape.map((v) => Math.round((v * total) / sum));
  const cum = running(incidence);
  return {
    day: DAYS, n_infected: infected, n_infectious: infected.map((v) => Math.round(v * 0.6)), n_exposed: infected.map((v) => Math.round(v * 0.4)),
    n_susceptible: cum.map((v) => people - v), n_recovered: cum.map((v, i) => Math.max(0, v - infected[i])), new_infections: incidence, cum_infections: cum, cum_deaths: cum.map((v) => Math.round(v * 0.004)),
  };
}

const AGES = ["0-4", "5-17", "18-64", "65+"];
const RT = DAYS.map((d) => Math.round(1400 * Math.exp(-d / 45)) / 100);
const CASES = [12, 30, 75, 160, 310, 520, 640, 560, 380, 210, 110, 50];
const DEATHS = [0, 0, 1, 2, 4, 7, 9, 8, 6, 3, 2, 1];
const CALIBRATION = {
  r0: 14.2, r0_before: 15, r0_low: 13.6, r0_high: 14.8, interval_method: "curvature", interval_df: 21, reporting_rate: 0.25, start_day: 0, period_days: 7, population: 4_400_000, series: ["cases", "deaths"],
  dispersion: 8.4, deaths_dispersion: 30, death_reporting_rate: 0.8, death_delay_days: 7, fitted: ["r0"], converged: true, stand_in: "compartmental", at_bound: [], generation_days: 11.5,
  days: CASES.map((_, i) => i * 7), observed: CASES, expected: CASES.map((v) => Math.round(v * 1.05)), expected_low: CASES.map((v) => Math.round(v * 0.85)), expected_high: CASES.map((v) => Math.round(v * 1.25)), error: 0.08,
  deaths_observed: DEATHS, deaths_expected: DEATHS.map((v) => v * 1.1), deaths_expected_low: DEATHS.map((v) => v * 0.7), deaths_expected_high: DEATHS.map((v) => v * 1.5), deaths_error: 0.2,
} as CalibrationResult;
const WHAT_IF: Diagnostic[] = [{
  id: "what_if", severity: "info", title: "Interventions to try", evidence: {},
  levers: [{ patch: {}, current: {}, direction: "change", rationale: "A campaign early in the epidemic", basis: "rule", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.9, start_day: 20, end_day: 50 }], label: "Vaccinate 90% from day 20" }],
} as unknown as Diagnostic];

type Shape = { peak: number; day: number; total: number; deaths: number; solver: "ode" | "abm"; stats?: Partial<SimStats>; series?: Record<string, number[]>; replicates?: SimSuccess["replicates"]; diagnostics?: Diagnostic[]; repairs?: SimSuccess["repairs"] };

/** What the simulation service answers for the parameters sent: the epidemic of `shape`, in people and in agents. */
function answer(sent: SimParams, popScale: number, shape: Shape): SimSuccess {
  const people = Math.round(sent.run.n_agents * popScale);
  const counts = { peak_infections: shape.peak, peak_day: shape.day, total_infected: shape.total, total_deaths: shape.deaths, peak_infectious: Math.round(shape.peak * 0.6) };
  const agents = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, k === "peak_day" ? v : Math.round(v / popScale)]));
  const common = { n_agents: sent.run.n_agents, sim_days: 183, solver: shape.solver, starsim_version: "4.0.0" };
  return {
    ok: true, effective_params: sent, population: people, stats: { ...counts, ...common, ...shape.stats } as SimStats, stats_agents: { ...agents, ...common } as SimStats,
    series: { ...curves(people, shape.peak, shape.day, shape.total), ...shape.series }, pop_scale: popScale, repairs: shape.repairs ?? [], attempts: 1, duration_ms: 4200, cold_start: false, starsim_version: "4.0.0",
    ...(shape.replicates ? { replicates: shape.replicates } : {}), diagnostics: shape.diagnostics ?? [],
  } as SimSuccess;
}

const band = (key: string, base: number[]) => ({ [key]: { p10: base.map((v) => Math.round(v * 0.8)), p90: base.map((v) => Math.round(v * 1.2)) } });

/** The run with everything: agents, three replicates, a calibration to cases and deaths, hospital, Rt, ages, a diagram, every measure delivered. */
function measuresRun(sent: SimParams, popScale: number): SimSuccess {
  const mid = curves(Math.round(sent.run.n_agents * popScale), 46_000, 56, 520_000);
  return answer(sent, popScale, {
    peak: 46_000, day: 56, total: 520_000, deaths: 2100, solver: "abm",
    stats: {
      calibration: CALIBRATION,
      by_age: { groups: AGES, people: [700_000, 1_400_000, 2_850_000, 190_000], infections: [150_000, 230_000, 130_000, 10_000], deaths: [900, 500, 500, 200] },
      diagram: {
        states: ["S", "E", "I", "R"],
        flows: [
          { from: "S", to: "E", name: "infection", detail: "43.97 per year × I", transmission: true }, { from: "E", to: "I", name: "onset", detail: "11 days", transmission: false },
          { from: "I", to: "R", name: "recovery", detail: "8 days, p = 0.985", transmission: false }, { from: "I", to: null, name: "death", detail: "8 days, p = 0.015", transmission: false },
          { from: "S", to: null, name: "deaths", detail: "5.3 per 1,000 a year", transmission: false },
        ],
      },
      delivered: { vaccine_0: 41_000, vaccine_1: 120_000, treatment_2: 64_000, testing_3: 380_000, isolation_4: 52_000 }, behavior: { min_factor: 0.62, min_day: 58 }, imported: 366,
      peak_hospital: 1800, peak_hospital_day: 60, peak_icu: 240, peak_icu_day: 62,
    } as Partial<SimStats>,
    series: {
      rt: RT.map((v) => Math.round(v * 70) / 100), n_hospital: bump(1800, 60), n_icu: bump(240, 62),
      ...Object.fromEntries(AGES.map((_, k) => [`new_infections_age${k}`, bump(900 - k * 200, 55 + k * 3)])),
      ...Object.fromEntries([0, 1, 2].map((k) => [`n_infected_rep${k}`, bump(40_000 + k * 6000, 52 + k * 4)])),
    },
    replicates: {
      n: 3, seeds: [1, 2, 3], representative: 2, curves: [1, 2, 3],
      stats: [0.9, 1, 1.15].map((f) => ({ peak_infections: Math.round(46_000 * f), peak_day: Math.round(56 / f), total_infected: Math.round(520_000 * f), total_deaths: Math.round(2100 * f), n_agents: 20_000, sim_days: 183 }) as SimStats),
      bands: { ...band("n_infected", mid.n_infected), ...band("new_infections", mid.new_infections), ...band("cum_infections", mid.cum_infections), ...band("cum_deaths", mid.cum_deaths) },
    } as SimSuccess["replicates"],
    diagnostics: WHAT_IF,
    repairs: [{ attempt: 1, error: "The transmission rate was too high for the network.", changes: [{ field: "disease.beta", from: 60, to: 43.97 }] }],
  });
}

const NARRATIVE = {
  title: "Measles in Nairobi: what the measures change",
  summary: "A measles epidemic in Nairobi, fitted to twelve weeks of reported cases and deaths, run without measures and then with vaccination, treatment, testing, isolation and closures.",
  meaning: "- The measures cut infections by more than half in Run 2.\n- Without the school closure, as in Run 3, the epidemic is close to the one without measures.",
  limitations: "The counts come from one city and a reporting rate that was assumed; the fit covers the scatter of the counts only.",
  next_steps: "Try a vaccination campaign earlier in the epidemic.",
  decisions: ["Fitted R0 to twelve weeks of cases and deaths", "Ran the measures as agents with three replicates"],
};

type Step = { label: string; outcome: ToolOutcome };
/** steps: what each tool told the assistant; turns: the Nairobi conversation as the page shows it; runs: its runs as stored; report: its report; state: the Georgia conversation; library: the COVID-19 one, and its report. */
export type Conversation = { steps: Step[]; turns: DisplayTurn[]; runs: RunRecord[]; report: ReportDocument; state: DisplayTurn[]; library: DisplayTurn[]; libraryReport: ReportDocument };

/** The tool results recorded, in the order the conversation makes them; each is `tool-<label>.txt`. */
export const TOOL_STEPS = [
  "lookup_disease", "configure_simulation", "fetch_demographics", "run_simulation-baseline", "configure_simulation-refused", "configure_simulation-calibration", "fetch_health_system",
  "fetch_vaccination_coverage", "run_simulation", "configure_simulation-change", "run_simulation-compartmental", "describe_parameters", "describe_parameters-interventions", "write_report",
  "configure_simulation-state", "fetch_demographics-fallback", "fetch_vaccination_coverage-state",
  "lookup_disease-unknown", "configure_simulation-library", "run_simulation-library", "configure_simulation-fit-start", "run_simulation-fit-start", "configure_simulation-seed", "run_simulation-unfinished", "write_report-library",
] as const;

/** write_report at the fixed time: the report's date is the time it is written. */
async function reportAt(chat: ReturnType<typeof recorder>, label: string, narrative: WriteReportArgs, deps: ToolDeps) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  try {
    await chat.step("write_report", label, narrative, writeReport, deps);
  } finally {
    vi.useRealTimers();
  }
}

/** A conversation's turns as they are made: each step adds its tool call and its result to the turn in progress. */
function recorder(steps: Step[]) {
  const turns: DisplayTurn[] = [];
  let calls = 0;
  return {
    turns,
    say(userText: string, ...blocks: Block[]) {
      turns.push({ id: `turn-${turns.length + 1}`, userText, blocks: [...blocks], notice: null });
    },
    add(...blocks: Block[]) {
      turns[turns.length - 1].blocks.push(...blocks);
    },
    async step<I>(name: string, label: string, input: I, tool: (input: I, deps: ToolDeps) => Promise<ToolOutcome>, deps: ToolDeps) {
      const outcome = await tool(input, deps);
      steps.push({ label, outcome });
      const id = `toolu_${String(++calls).padStart(2, "0")}`;
      turns[turns.length - 1].blocks.push({ kind: "tool_use", id, name, input }, ...(outcome.payload ? [{ kind: "tool_result" as const, id, name, ok: !outcome.isError, payload: outcome.payload }] : []));
    },
  };
}

/** A conversation's runs as the chat handler keeps them: the service answers with `service.next`, each run is stored, numbered and compared with the one before. */
function withService(deps: FakeDeps, title: string) {
  const service = { next: ((): SimSuccess => { throw new Error("no run expected"); }) as (sent: SimParams, popScale: number) => SimSuccess };
  deps.sim = { ...deps.sim, async simulate(sent, popScale) { deps.sent.push(sent); return service.next(sent, popScale); } };
  deps.onRun = async (run) => { deps.runs.push(run); return `run-${deps.runs.length}`; };
  deps.runNumber = async () => deps.runs.length;
  deps.previousRun = async () => {
    const run = deps.runs.at(-1);
    if (!run) return null;
    const result = run.result as SimSuccess;
    return { id: `run-${deps.runs.length}`, effectiveParams: result.effective_params, stats: result.stats, statsAgents: result.stats_agents, popScale: run.popScale, diagnostics: result.diagnostics ?? [] };
  };
  deps.reports = {
    ...deps.reports,
    conversationTitle: title,
    async runs(): Promise<ReportRun[]> {
      return deps.runs.map((run, i) => {
        const result = run.result as SimSuccess;
        return { id: `run-${i + 1}`, createdAt: NOW, index: i + 1, effectiveParams: result.effective_params, stats: result.stats, statsAgents: result.stats_agents, popScale: run.popScale, diagnostics: result.diagnostics, series: result.series, repairs: result.repairs, warnings: run.warnings, dataSources: run.dataSources };
      });
    },
  };
  return service;
}

async function measlesInNairobi(steps: Step[]) {
  const deps = makeDeps({ unWpp: KENYA_UN, wbData360: KENYA_WB, unicef: KENYA_UNICEF, contextText: "measles in Nairobi, Kenya" });
  const service = withService(deps, "Measles in Nairobi");
  const chat = recorder(steps);

  chat.say("Measles is spreading in Nairobi. What would an epidemic look like?", { kind: "stage", stage: "configure" });
  await chat.step("lookup_disease", "lookup_disease", { disease_name: "measles" }, lookupDisease, deps);
  chat.add({ kind: "web_search", query: "measles serosurvey Nairobi" }, { kind: "web_fetch", url: "https://example.org/survey", title: "A serosurvey of measles in Nairobi (2022)" });
  deps.scenario.webSources.push({ title: "A serosurvey of measles in Nairobi (2022)", url: "https://example.org/survey" });
  await chat.step("configure_simulation", "configure_simulation", {
    disease: "measles", country_iso3: "KEN", model: "seir", r0: 15, dur_exp_days: 11, n_agents: 20000, sim_dur_years: 0.5,
    area: { name: "Nairobi", population: 4_400_000, source_title: "Kenya National Bureau of Statistics, 2019 census", source_url: "https://example.org/census" },
    fit: { target: "attack_rate", value: 0.3 },
    use_reference: { parameter: "infectious_days", index: 1 },
    past_infection: { share: 0.12, min_age: 15, source_title: "A serosurvey of measles in Nairobi (2022)", source_url: "https://example.org/survey", year: 2022 },
  } as never, configureSimulation, deps);
  await chat.step("fetch_demographics", "fetch_demographics", { country_iso3: "KEN" }, fetchDemographics, deps);
  service.next = (sent, popScale) => answer(sent, popScale, { peak: 300_000, day: 60, total: 1_300_000, deaths: 5200, solver: "ode", stats: { r0_model: 14.6, fit: { target: "attack_rate", wanted: 0.3, achieved: 0.29, lever: "disease.beta", value: 41.5, runs: 5 } } as Partial<SimStats>, series: { rt: RT } });
  await chat.step("run_simulation", "run_simulation-baseline", {}, runSimulation, deps);
  chat.add({ kind: "text", text: "Without measures, about a quarter of Nairobi is infected in six months." }, { kind: "suggestions", items: ["Add vaccination", "Fit to the reported cases"] }, { kind: "recap", items: ["Measles in Nairobi, R0 15"] });

  const MEASURES = [
    { type: "vaccine", at_age_months: 9, coverage: 0.85 },
    { type: "vaccine", kind: "campaign", coverage: 0.6, age_min: 0, age_max: 5, start_day: 30, end_day: 60 },
    { type: "treatment", coverage: 0.5, delay_days: 0 },
    { type: "testing", coverage: 0.2, every_days: 7, start_day: 20, end_day: 120 },
    { type: "isolation", coverage: 0.5, start_day: 20 },
    { type: "contact_reduction", layer: "school", scale: 1, start_day: 40, end_day: 82 },
    { type: "transmission_reduction", scale: 0.3, start_day: 50 },
    { type: "behavior_response", half_prevalence: 0.01 },
    { type: "seasonality", scale: 0.2, peak_day: 30 },
  ];
  const CALIBRATE = { cases: CASES, deaths: DEATHS, reporting_rate: 0.25, death_reporting_rate: 0.8, death_delay_days: 7, period_days: 7 };
  chat.say("Fit it to the weekly cases and deaths, and add every measure the city could take.");
  await chat.step("configure_simulation", "configure_simulation-refused", { fit: null, calibration: CALIBRATE, interventions: [{ type: "treatment", coverage: 0.5, delay_days: 2 }] } as never, configureSimulation, deps);
  await chat.step("configure_simulation", "configure_simulation-calibration", {
    fit: null, solver: "abm", n_agents: 20000, p_death: 0.015, advanced: { "run.n_replicates": 3, "disease.imports_per_day": 2 }, calibration: CALIBRATE, interventions: MEASURES,
  } as never, configureSimulation, deps);
  await chat.step("fetch_health_system", "fetch_health_system", { country_iso3: "KEN" }, fetchHealthSystem, deps);
  await chat.step("fetch_vaccination_coverage", "fetch_vaccination_coverage", { country_iso3: "KEN", disease: "measles" }, fetchVaccinationCoverage, deps);
  service.next = measuresRun;
  await chat.step("run_simulation", "run_simulation", {}, runSimulation, deps);
  chat.add({ kind: "text", text: "With the measures, the fitted epidemic is less than half as large." });

  chat.say("Now without the school closure, as a compartmental run, and write it up.");
  await chat.step("configure_simulation", "configure_simulation-change", { solver: "ode", remove_interventions: ["contact_reduction"], seed_count: 40 } as never, configureSimulation, deps);
  service.next = (sent, popScale) => answer(sent, popScale, {
    peak: 330_000, day: 52, total: 1_450_000, deaths: 6100, solver: "ode", diagnostics: WHAT_IF,
    stats: { rt_missing: "measures", posterior: { n: 100, level: 95, of: ["r0"], peak_day: [49, 55], peak_infections: [300_000, 360_000], total_infected: [1_380_000, 1_510_000], total_deaths: [5700, 6500] } } as Partial<SimStats>,
    series: { n_infected_low95: bump(300_000, 52), n_infected_high95: bump(360_000, 52) },
  });
  await chat.step("run_simulation", "run_simulation-compartmental", {}, runSimulation, deps);
  await chat.step("describe_parameters", "describe_parameters", {}, describeParameters, deps);
  await chat.step("describe_parameters", "describe_parameters-interventions", { module: "interventions" } as never, describeParameters, deps);
  await reportAt(chat, "write_report", NARRATIVE, deps);
  chat.add({ kind: "text", text: "The report is in the Dashboard." }, { kind: "notice", message: "This reply was stopped before it finished. What it had done up to here is kept." });
  return { turns: chat.turns, runs: deps.runs, report: deps.reportsWritten[0].document };
}

const COVID_CASES = [40, 90, 210, 480, 900, 1400, 1650, 1300, 800, 420];
const COVID_DEATHS = [0, 1, 2, 6, 14, 30, 48, 52, 40, 22];
const near = (counts: number[], f: number) => counts.map((v) => Math.round(v * f));
/** A fit of the start day and of the deaths' delay beside R0, with a case delay and a reporting rate. */
const FIT_START = {
  r0: 2.6, r0_before: 2.5, r0_low: 2.4, r0_high: 2.8, interval_method: "curvature", interval_df: 16, reporting_rate: 0.3, start_day: 14, start_searches: 3, period_days: 7, population: 10_000_000,
  series: ["cases", "deaths"], dispersion: 12, deaths_dispersion: 25, death_reporting_rate: 0.9, fitted: ["r0", "start_day", "death_delay"], converged: true, stand_in: "well_mixed", at_bound: [], generation_days: 6.2,
  days: COVID_CASES.map((_, i) => 14 + i * 7), observed: COVID_CASES, expected: near(COVID_CASES, 1.04), expected_low: near(COVID_CASES, 0.8), expected_high: near(COVID_CASES, 1.3), error: 0.1,
  deaths_observed: COVID_DEATHS, deaths_expected: near(COVID_DEATHS, 1.1), deaths_expected_low: near(COVID_DEATHS, 0.7), deaths_expected_high: near(COVID_DEATHS, 1.5), deaths_error: 0.3,
  death_delay_days: 9.5, death_delay_sd_days: 4.8, case_delay_days: 5, case_delay_sd_days: 2,
} as CalibrationResult;
/** A fit of the seed and the reporting rate beside R0, to cases alone, whose curve is far from them. */
const FIT_SEED = {
  r0: 2.4, r0_before: 2.6, r0_low: 2.2, r0_high: 2.6, interval_method: "curvature", interval_df: 7, reporting_rate: 0.22, reporting_rate_low: 0.18, reporting_rate_high: 0.27, seed: 0.0004, seed_low: 0.0002, seed_high: 0.0007,
  start_day: 0, period_days: 7, population: 10_000_000, series: ["cases"], dispersion: 3, fitted: ["r0", "seed", "reporting_rate"], converged: true, stand_in: "well_mixed", at_bound: [], generation_days: 6.2,
  days: COVID_CASES.map((_, i) => i * 7), observed: COVID_CASES, expected: near(COVID_CASES, 1.7), error: 0.6, skipped: 1, case_delay_days: 5,
} as CalibrationResult;

/** Replicates of a run as agents, those of `died` out early. */
function replicatesOf(peak: number, day: number, total: number, deaths: number, died: number[]): SimSuccess["replicates"] {
  return {
    n: 3, seeds: [1, 2, 3], representative: 2, curves: [1, 2, 3],
    stats: [0.9, 1, 1.15].map((f, k) => ({
      peak_infections: died.includes(k) ? 12 : Math.round(peak * f), peak_day: died.includes(k) ? 3 : Math.round(day / f), total_infected: died.includes(k) ? 30 : Math.round(total * f), total_deaths: died.includes(k) ? 0 : Math.round(deaths * f),
      n_agents: 20_000, sim_days: 183, ...(died.includes(k) ? { died_out: true } : {}),
    }) as SimStats),
  } as SimSuccess["replicates"];
}

/**
 * COVID-19 in Lombardy: a run of Starsim's library model, then (as a library model takes no calibration) the standard model fitted
 * for the start day and the deaths' delay, then for the seed and the reporting rate on a run that ends before its epidemic.
 */
async function covidInLombardy(steps: Step[]) {
  const deps = makeDeps({ contextText: "COVID-19 in Lombardy, Italy" });
  const service = withService(deps, "COVID-19 in Lombardy");
  const chat = recorder(steps);
  chat.say("Is dragon pox in your database? If not, COVID-19 in Lombardy with Starsim's own model, fitted to the weekly counts.");
  await chat.step("lookup_disease", "lookup_disease-unknown", { disease_name: "dragon pox" }, lookupDisease, deps);
  await chat.step("configure_simulation", "configure_simulation-library", {
    disease: "covid19", library: "covid", r0: 2.5, country_iso3: "ITA", n_agents: 20000, sim_dur_years: 0.5, advanced: { "run.n_replicates": 3 },
    area: { name: "Lombardy", population: 10_000_000, source_title: "ISTAT, 2024", source_url: "https://example.org/istat" },
  } as never, configureSimulation, deps);
  service.next = (sent, popScale) => answer(sent, popScale, {
    peak: 220_000, day: 70, total: 2_400_000, deaths: 9100, solver: "abm",
    stats: { library: "covid", peak_hospital: 14_000, peak_hospital_day: 76, peak_icu: 2100, peak_icu_day: 79, total_hospital: 61_000, total_icu: 9800 } as Partial<SimStats>,
    series: { n_hospital: bump(14_000, 76), n_icu: bump(2100, 79) },
    replicates: replicatesOf(220_000, 70, 2_400_000, 9100, [0]),
  });
  await chat.step("run_simulation", "run_simulation-library", {}, runSimulation, deps);
  chat.say("Fit it to the weekly cases and deaths; they start some weeks into the outbreak, and a case is reported about 5 days after the infection.");
  await chat.step("configure_simulation", "configure_simulation-fit-start", {
    disease: "covid19", library: "none", dur_exp_days: 5, dur_inf_days: 7, p_asymp: 0.4, p_death: 0.01,
    calibration: { cases: COVID_CASES, deaths: COVID_DEATHS, fit_start: true, fit_death_delay: true, case_delay_days: 5, reporting_rate: 0.3, death_reporting_rate: 0.9 },
  } as never, configureSimulation, deps);
  service.next = (sent, popScale) => answer(sent, popScale, { peak: 230_000, day: 74, total: 2_500_000, deaths: 9600, solver: "abm", stats: { calibration: FIT_START } as Partial<SimStats>, replicates: replicatesOf(230_000, 74, 2_500_000, 9600, []) });
  await chat.step("run_simulation", "run_simulation-fit-start", {}, runSimulation, deps);
  await chat.step("configure_simulation", "configure_simulation-seed", { sim_dur_years: 0.25, calibration: { cases: COVID_CASES, fit_seed: true, fit_start: false, fit_death_delay: false, fit_reporting_rate: true, case_delay_days: 5 } } as never, configureSimulation, deps);
  service.next = (sent, popScale) => answer(sent, popScale, {
    peak: 180_000, day: 91, total: 2_900_000, deaths: 7600, solver: "abm",
    stats: {
      calibration: FIT_SEED, repeat_infections: true,
      by_age: { groups: AGES, people: [500_000, 1_400_000, 6_100_000, 2_000_000], infections: [200_000, 700_000, 1_600_000, 400_000], deaths: [0, 10, 1900, 5690] },
    } as Partial<SimStats>,
    replicates: replicatesOf(180_000, 91, 2_900_000, 7600, [0, 1]),
    diagnostics: [{ id: "unfinished", severity: "warning", title: "The epidemic is still going", evidence: { still_rising: true }, levers: [] } as unknown as Diagnostic],
  });
  await chat.step("run_simulation", "run_simulation-unfinished", {}, runSimulation, deps);
  await reportAt(chat, "write_report-library", {
    title: "COVID-19 in Lombardy: three runs",
    summary: "COVID-19 in Lombardy, run with Starsim's library model and then with the standard model fitted to ten weeks of reported cases and deaths.",
    meaning: "- Run 1 shows the library model's hospital and intensive care peaks.\n- Run 3 ended before its epidemic did.",
    limitations: "The counts start some weeks into the outbreak, and the reporting rate of one wave is weakly determined.",
    next_steps: "Extend Run 3 to see the end of the epidemic.",
  }, deps);
  return { turns: chat.turns, report: deps.reportsWritten[0].document };
}

/** A US state: nothing from the UN service (the built-in fallback) and the state's own vaccination coverage. */
async function measlesInGeorgia(steps: Step[]) {
  const deps = makeDeps({ unWpp: [], fallback: { birth_rate: 11, death_rate: 9.2, source: "Starsim's bundled demographics" }, contextText: "measles in Georgia" });
  const chat = recorder(steps);
  chat.say("Measles in Georgia, in the US.");
  await chat.step("configure_simulation", "configure_simulation-state", { disease: "measles", country_iso3: "USA", dur_exp_days: 12, area: { name: "Georgia", population: 11_000_000, source_title: "US Census Bureau, 2024 estimates", source_url: "https://example.org/census" } } as never, configureSimulation, deps);
  await chat.step("fetch_demographics", "fetch_demographics-fallback", { country_iso3: "USA" }, fetchDemographics, deps);
  await chat.step("fetch_vaccination_coverage", "fetch_vaccination_coverage-state", { country_iso3: "USA", disease: "measles" }, fetchVaccinationCoverage, deps);
  return { turns: chat.turns };
}

let built: Promise<Conversation> | null = null;

/** The conversations, made once: what every tool told the assistant, and the turns the pages show. */
export function conversation(): Promise<Conversation> {
  built ??= (async () => {
    const steps: Step[] = [];
    const nairobi = await measlesInNairobi(steps);
    const georgia = await measlesInGeorgia(steps);
    const lombardy = await covidInLombardy(steps);
    return { steps, ...nairobi, state: georgia.turns, library: lombardy.turns, libraryReport: lombardy.report };
  })();
  return built;
}

/* The screens */

const NOTHING = () => {};
const PRESSED = async () => true;
const EMAIL = "student@example.org";
const CONTACT = "team@example.org";
const WEBSITE = "https://ywan446.github.io/epichat/";
const LANGUAGES = ["en", "es", "fr", "zh"] as const;
const CONVERSATIONS = [{ id: "c-1", title: "Measles in Nairobi", updatedAt: NOW }, { id: "c-2", title: "Influenza in a boarding school", updatedAt: EARLIER }];
const SHARE: ShareState = { token: "tok-123", url: "/s/tok-123", takenAt: NOW, turnCount: 5 };

/** A completed questionnaire, every field answered. */
export const FULL_PROFILE: ProfileFields = {
  role: "epidemiologist", experience: "some", goals: ["learning", "deciding"], diseaseInterest: "measles", countryInterest: "KEN", decisions: "Whether to run a catch-up campaign",
  affiliation: "Emory University", homeCountry: "USA", preferredLanguage: "en", resultsPref: "charts", reportFormat: "docx", memoryEnabled: true, completedAt: EARLIER,
};
/** One memory of each kind, some added by the assistant, some by the participant. */
export const MEMORIES: Memory[] = MEMORY_KINDS.map((kind, i) => ({ id: `m-${i + 1}`, kind, text: `A ${kind} to remember, number ${i + 1}`, source: i % 2 ? "agent" : "participant", createdAt: EARLIER }));

const ALL_OPEN: Record<DetailsSection, boolean> = { scenario: true, data: true, parameters: true, runs: true, report: true, activity: true };

/** The Details tab with every section open; the report section is the real one. */
function details(turns: { id: string; blocks: Block[] }[]): ReactNode {
  const artifacts = deriveArtifacts(turns);
  const report = h(ReportSection, { report: artifacts.report, onExport: NOTHING, preferredFormat: "pdf" });
  return h(OwnRunsProvider, { value: true }, h(DetailsPanel, {
    artifacts, onSectionOpen: NOTHING, onChartView: NOTHING, onReferencesOpen: NOTHING, onUseReference: NOTHING, busy: false, onExport: NOTHING, preferredFormat: "pdf",
    practice: { open: ALL_OPEN, onToggle: NOTHING, report },
  }));
}

/** The same turns with their runs as stored before some of their parts: no ages, no diagram, a summary of means, parameters that no longer read, a series kept elsewhere or lost; and a data step from WHO, as stored before its API was retired. */
function stored(turns: DisplayTurn[]): DisplayTurn[] {
  let runs = 0;
  const older = (payload: CardPayload): CardPayload => {
    if (payload.kind !== "run") return payload;
    runs++;
    const stats = { ...payload.stats };
    delete stats.by_age;
    delete stats.diagram;
    if (runs === 1) return { ...payload, series: undefined, stats };                                    // loaded from the run
    if (runs === 2) {
      // a summary stored before the median (2026-12-07): means with the lowest and highest
      const old = (x: { mean: number; min: number; max: number }) => ({ mean: x.mean, min: x.min, max: x.max });
      const s = stats.replicate_summary!;
      stats.replicate_summary = { n: s.n, peak_day: old(s.peak_day), peak_infections: old(s.peak_infections), total_infected: old(s.total_infected), total_deaths: old(s.total_deaths), attack_rate_pct: old(s.attack_rate_pct) } as typeof s;
      return { ...payload, stats, effective_params: { schema_version: 1 } as unknown as SimParams };
    }
    return { ...payload, run_id: null, run_number: 4, series: undefined, stats };                       // nowhere to load it from
  };
  const who: Block = { kind: "tool_result", id: "toolu_who", name: "fetch_vaccination_coverage", ok: true, payload: { kind: "data", source: "who_gho", iso3: "KEN", applied: { mcv1_coverage: 88, applied_vaccine_coverage: 0.88 }, citations: ["WHO GHO, KEN, 2023"] } };
  return [...turns.map((turn) => ({ ...turn, blocks: turn.blocks.map((block) => (block.kind === "tool_result" ? { ...block, payload: older(block.payload) } : block)) })), { id: "turn-who", userText: "And WHO's figure?", blocks: [who], notice: null }];
}

function stamp(status: Participant["status"], profile: Profile | null, consent: Participant["consent"]): Participant {
  return { status, user: { id: "u-1", email: EMAIL }, profile, settings: loadSettings({ CONTACT_EMAIL: CONTACT }), consent };
}

function storedProfile(consentVersion: string, over: Partial<Profile> = {}): Profile {
  return {
    userId: "u-1", email: EMAIL, participantType: null, termsVersion: TERMS_VERSION, termsAgreedAt: EARLIER, studyChoice: "joined", studyChoiceAt: EARLIER,
    consentVersion, consentedAt: EARLIER, fields: FULL_PROFILE, tutorialSeenAt: EARLIER, ...over,
  };
}

/** A page of the app as its server renders it, for one participant, in the language of the request. */
async function pageFor(render: () => Promise<ReactNode>, participant: Participant, locale: Locale): Promise<ReactNode> {
  page.participant = participant;
  page.locale = locale;
  return render();
}

/**
 * Every screen of the interface by name, as React nodes, in the state a static render reaches; what it cannot reach is
 * rendered through the inner component. A page the server renders is made in `locale`, the language of its request; the
 * rest take theirs from the provider they are rendered in (renderIn).
 */
export async function screens(locale: Locale): Promise<Record<string, ReactNode>> {
  const { turns, state, library } = await conversation();
  const recording = loadRecording()!;
  const diseases = diseaseOptions();
  const consent = await loadConsent();
  const markdown = withContact(consent.markdown, CONTACT);
  const chat = (over: Partial<Parameters<typeof Chat>[0]>) => h(Chat, {
    email: EMAIL, accountId: "u-1", conversations: CONVERSATIONS, initial: null, maxMessageChars: 6000, contactEmail: CONTACT, websiteUrl: WEBSITE, initialShare: null, initialProfile: FULL_PROFILE,
    diseases, tutorialOffer: false, researcher: false, languages: [...LANGUAGES], ...over,
  });
  const runs = deriveArtifacts(turns).runs;
  const measures = runs[1].payload;
  const out: Record<string, ReactNode> = {
    "chat-empty": chat({ initialProfile: EMPTY_PROFILE }),
    "chat-tutorial-offer": chat({ tutorialOffer: true }),
    "chat-recorded-conversation": chat({ initial: { id: "c-1", title: recording.title, turns: recording.turns }, initialShare: SHARE, researcher: true }),
    "chat-measles-conversation": chat({ initial: { id: "c-1", title: "Measles in Nairobi", turns } }),
    "shared-conversation": h(SharedConversation, { snapshot: { version: 1, title: recording.title, takenAt: NOW, turns: recording.turns, report: recording.report }, token: "tok-123", takenAt: NOW }),
    "details-panel": details(turns),
    "details-panel-stored": details(stored(turns)),
    "details-panel-state": details(state),
    "details-panel-library": details(library),
    "details-panel-library-model": details(library.slice(0, 1)),
  };
  // a run's section open, as the newest run's is: each run of the conversation, and each as stored before some of its parts
  const runSection = (run: (typeof runs)[number]) => h(OwnRunsProvider, { value: true }, h(RunsSection, { runs: [run], onChartView: NOTHING }));
  for (const run of runs) out[`run-${run.index}`] = runSection(run);
  for (const run of deriveArtifacts(stored(turns)).runs) out[`run-stored-${run.index}`] = runSection(run);
  for (const run of deriveArtifacts(library).runs) out[`run-library-${run.index}`] = runSection(run);
  out["run-library-3-by-age"] = h(OwnRunsProvider, { value: true }, h(RunsSection, { runs: [deriveArtifacts(library).runs.at(-1)!], onChartView: NOTHING, view: "age" }));
  // the message box while a reply runs, while it stops, and while an attachment is read
  const composer = (over: Partial<Parameters<typeof Composer>[0]>) => h(Composer, { value: "", onChange: NOTHING, onSubmit: NOTHING, onKeyDown: NOTHING, disabled: true, maxLength: 6000, inputRef: createRef<HTMLTextAreaElement>(), onAttach: NOTHING, ...over });
  out["composer-stop"] = composer({ onStop: NOTHING });
  out["composer-stopping"] = composer({ onStop: NOTHING, stopping: true });
  out["composer-attaching"] = composer({ disabled: false, attaching: true });
  for (const view of CHART_VIEWS) {
    out[`chart-${view}`] = h(Chart, { series: measures.series!, view, replicates: 3, replicateTotal: 3, ageGroups: AGES, spans: [{ start: 40, end: 82, label: "Schools closed" }], reference: view === "hospital" ? { value: 1500, label: "Hospital beds" } : undefined });
  }
  out["chart-compartments-stacked"] = h(Chart, { series: measures.series!, view: "compartments", stacked: true });
  out["chart-infected-log"] = h(Chart, { series: measures.series!, view: "infected", log: true });
  out["chart-unavailable"] = h(Chart, { series: { day: [] }, view: "infected" });
  for (const view of COMPARE_VIEWS) out[`compare-${view}`] = h(CompareRuns, { runs, initialView: view });

  const asks = [{ terms: true, study: true }, { terms: true, study: false }, { terms: false, study: true }];
  for (const ask of asks) {
    for (const member of [false, true]) {
      out[`consent-form-${ask.terms ? "terms" : "no-terms"}-${ask.study ? "study" : "no-study"}-${member ? "member" : "not-member"}`] = h(ConsentForm, { markdown, ask, links: { terms: `${WEBSITE}terms.html`, privacy: `${WEBSITE}privacy.html` }, member, termsChangedOn: null });
    }
  }
  out["consent-form-terms-changed"] = h(ConsentForm, { markdown, ask: { terms: true, study: false }, links: { terms: `${WEBSITE}terms.html`, privacy: `${WEBSITE}privacy.html` }, member: true, termsChangedOn: "14 December 2026" });
  out["consent-page-member"] = await pageFor(ConsentPage, stamp("ok", storedProfile(consent.version), consent), locale);
  out["consent-page-not-member"] = await pageFor(ConsentPage, stamp("ok", storedProfile(consent.version, { studyChoice: "declined", consentVersion: null, consentedAt: null }), consent), locale);
  out["consent-page-first-steps"] = await pageFor(ConsentPage, stamp("consent", null, consent), locale);
  out["consent-page-terms-changed"] = await pageFor(ConsentPage, stamp("consent", storedProfile(consent.version, { termsVersion: "2026-10-01" }), consent), locale);
  out["profile-page-new"] = await pageFor(ProfilePage, stamp("profile", storedProfile(consent.version, { fields: EMPTY_PROFILE }), consent), locale);
  out["profile-page-completed"] = await pageFor(ProfilePage, stamp("ok", storedProfile(consent.version), consent), locale);
  out["profile-panel"] = h(ProfilePanel, { profile: FULL_PROFILE, diseases, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING });
  out["profile-panel-memory-off"] = h(ProfilePanel, { profile: { ...EMPTY_PROFILE, memoryEnabled: false }, diseases, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING });
  out["profile-preferences"] = h(Preferences, { profile: FULL_PROFILE, onProfileChange: NOTHING });
  out["profile-preferences-memory-off"] = h(Preferences, { profile: { ...EMPTY_PROFILE, memoryEnabled: false }, onProfileChange: NOTHING });
  out["profile-memories"] = h("ul", null, MEMORIES.map((memory) => h(MemoryItem, { key: memory.id, memory, busy: false, onSave: PRESSED, onRemove: NOTHING })));
  out["share-dialog-new"] = h(ShareDialog, { open: true, conversationId: "c-1", share: null, onChange: NOTHING, onClose: NOTHING });
  out["share-dialog-link"] = h(ShareDialog, { open: true, conversationId: "c-1", share: SHARE, onChange: NOTHING, onClose: NOTHING });
  out["tutorial-first-step"] = h(TutorialWorkspace, { recording, profile: EMPTY_PROFILE, diseases, replay: false, entry: "first_visit", contactEmail: CONTACT, languages: [...LANGUAGES] });
  return out;
}
