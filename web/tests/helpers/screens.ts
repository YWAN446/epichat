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
vi.mock("@/lib/participant.server", () => ({
  loadParticipant: async () => page.participant,
  // the routes whose messages are recorded answer a participant who has finished signing up
  requireParticipant: async () => ({ ok: true, user: { id: "u-1", email: EMAIL }, settings: loadSettings({ CONTACT_EMAIL: CONTACT }) }),
}));
vi.mock("@/lib/i18n/server", () => ({ requestLocale: async () => page.locale }));

import ConsentPage from "@/app/consent/page";
import ProfilePage from "@/app/profile/page";
import { GET as practiceReport } from "@/app/tutorial/report/route";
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
import { ProfileSummary } from "@/components/tutorial/ProfileSummary";
import { PracticeReport } from "@/components/panel/ReportSection";
import { StepCard, type StepCardProps } from "@/components/tutorial/StepCard";
import { TutorialWorkspace } from "@/components/tutorial/TutorialWorkspace";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { COMPARE_VIEWS } from "@/lib/client/compare";
import type { Reference } from "@/lib/client/references";
import type { ShareState } from "@/lib/client/share";
import { loadSettings } from "@/lib/config";
import { loadConsent, withContact } from "@/lib/consent";
import type { CountsSource } from "@/lib/counts/table";
import { unLocationId } from "@/lib/data/unWpp";
import type { ReportRun } from "@/lib/db/runs";
import { CHART_VIEWS, MEMORY_KINDS } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import type { Participant } from "@/lib/participant.server";
import type { Memory } from "@/lib/profile/about";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/profile/schema";
import type { Profile } from "@/lib/profiles";
import type { ReportDocument } from "@/lib/report/document";
import type { CalibrationResult } from "@/lib/sim/calibration";
import type { Diagnostic, SimFailure, SimResult, SimStats, SimSuccess } from "@/lib/sim/client";
import type { SimParams } from "@/lib/sim/params";
import { TERMS_VERSION } from "@/lib/terms";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { describeParameters } from "@/lib/tools/describeParameters";
import { fetchDemographics } from "@/lib/tools/fetchDemographics";
import { fetchHealthSystem } from "@/lib/tools/fetchHealthSystem";
import { fetchVaccinationCoverage } from "@/lib/tools/fetchVaccinationCoverage";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { runSimulation } from "@/lib/tools/runSimulation";
import type { CardPayload, RunPayload, RunRecord, ToolDeps, ToolOutcome } from "@/lib/tools/types";
import { writeReport, type WriteReportArgs } from "@/lib/tools/writeReport";
import { loadRecording } from "@/lib/tutorial/recording";
import { STEPS, cardText } from "@/lib/tutorial/steps";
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
    // a recording whose text is the same is left as it is, line endings and all, so git shows only what changed
    if (existsSync(file) && readFileSync(file, "utf8").replaceAll("\r\n", "\n") === now) return;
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
/** An option under a run whose label is not the service's own wording: the page cannot rebuild it, so it stays English (KEPT). */
const WHAT_IF: Diagnostic[] = [{
  id: "what_if", severity: "info", title: "Interventions to try", evidence: {},
  levers: [{ patch: {}, current: {}, direction: "change", rationale: "A campaign early in the epidemic", basis: "rule", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.9, start_day: 20, end_day: 50 }], label: "Vaccinate 90% from day 20" }],
} as unknown as Diagnostic];
/**
 * The same option as the simulation service labels it (epichat/sim/diagnostics.py _what_if): the page rebuilds this label letter
 * for letter from the campaign (lib/client/optionLabel.ts), so a page in another language shows and sends it in its own.
 */
export const SERVICE_OPTION = "Vaccinate 90% in a campaign from day 20 to day 50 and rerun";
const SERVICE_WHAT_IF: Diagnostic[] = [{ ...WHAT_IF[0], levers: WHAT_IF[0].levers!.map((lever) => ({ ...lever, label: SERVICE_OPTION })) } as Diagnostic];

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

/**
 * write_report at the fixed time: the report's date is the time it is written. A report is written in the language of its
 * page, its title too (stage 4): the test's titles are English, the assistant's words, so on a page in another language the
 * assistant gives none and the report takes the title the app writes in that language. An English page's is as recorded.
 */
async function reportAt(chat: ReturnType<typeof recorder>, label: string, narrative: WriteReportArgs, deps: ToolDeps) {
  const given = { ...narrative };
  if (deps.texts.locale !== "en") delete given.title;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  try {
    await chat.step("write_report", label, given, writeReport, deps);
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
  const service = { next: ((): SimResult => { throw new Error("no run expected"); }) as (sent: SimParams, popScale: number) => SimResult };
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

async function measlesInNairobi(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, unWpp: KENYA_UN, wbData360: KENYA_WB, unicef: KENYA_UNICEF, contextText: "measles in Nairobi, Kenya" });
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
  // stopped by the person: the notice is stored in the page's language with its code, as the chat handler stores it
  chat.add({ kind: "text", text: "The report is in the Dashboard." }, { kind: "notice", message: t.problems.notices.stopped, code: "stopped", ...(t.locale === "en" ? {} : { language: t.locale }) });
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
async function covidInLombardy(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "COVID-19 in Lombardy, Italy" });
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
async function measlesInGeorgia(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, unWpp: [], fallback: { birth_rate: 11, death_rate: 9.2, source: "Starsim's bundled demographics" }, contextText: "measles in Georgia" });
  const chat = recorder(steps);
  chat.say("Measles in Georgia, in the US.");
  await chat.step("configure_simulation", "configure_simulation-state", { disease: "measles", country_iso3: "USA", dur_exp_days: 12, area: { name: "Georgia", population: 11_000_000, source_title: "US Census Bureau, 2024 estimates", source_url: "https://example.org/census" } } as never, configureSimulation, deps);
  await chat.step("fetch_demographics", "fetch_demographics-fallback", { country_iso3: "USA" }, fetchDemographics, deps);
  await chat.step("fetch_vaccination_coverage", "fetch_vaccination_coverage-state", { country_iso3: "USA", disease: "measles" }, fetchVaccinationCoverage, deps);
  return { turns: chat.turns };
}

/* The app's own notes and warnings, each in at least one tool result: conversations of their own, which no page shows */

/**
 * Pertussis with every value outside the literature's ranges, and a treatment and an isolation that start once most people have
 * recovered; then the asymptomatic share, against a range in percent (COVID-19) and one in fractions (mumps).
 */
async function outsideTheLiterature(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "pertussis in a city" });
  const chat = recorder(steps);
  chat.say("Pertussis with an R0 of 30, treated and isolated some days after people become infectious.");
  await chat.step("configure_simulation", "configure_simulation-literature", {
    disease: "pertussis", r0: 30, dur_inf_days: 10, dur_exp_days: 30, dur_immune_days: 100, p_death: 0.05, advanced: { "network.n_contacts": 25 },
    interventions: [{ type: "treatment", coverage: 0.5, delay_days: 12 }, { type: "isolation", coverage: 0.5, delay_days: 10 }],
  } as never, configureSimulation, deps);
  await chat.step("configure_simulation", "configure_simulation-asymptomatic", { start_new_scenario: true, disease: "covid19", dur_exp_days: 5.5, p_asymp: 0.1 } as never, configureSimulation, deps);
  await chat.step("configure_simulation", "configure_simulation-asymptomatic-fraction", { start_new_scenario: true, disease: "mumps", model: "seiar", dur_exp_days: 17, p_asymp: 0.9 } as never, configureSimulation, deps);
}

/** Measles: a reference for the infectious period keeps beta, so R0 moves; then, after an R0 reference, one for the contacts moves it off that reference. */
async function referencesKeepBeta(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "measles" });
  const chat = recorder(steps);
  chat.say("Measles with an R0 of 12, then the literature's infectious period and contacts.");
  await configureSimulation({ disease: "measles", r0: 12, dur_exp_days: 11 }, deps);
  await chat.step("configure_simulation", "configure_simulation-reference", { use_reference: { parameter: "infectious_days", index: 1 } } as never, configureSimulation, deps);
  await configureSimulation({ use_reference: { parameter: "r0", index: 3 } }, deps);
  await chat.step("configure_simulation", "configure_simulation-reference-r0", { use_reference: { parameter: "average_contacts_daily", index: 3 } } as never, configureSimulation, deps);
}

const NIPAH = { title: "Nipah virus outbreaks in Kerala: a review", url: "https://example.org/nipah-review" };
/** Nipah, which the database does not cover: values found on the web keep beta, before and after an R0 from the same page. */
async function webValuesKeepBeta(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "Nipah virus in Kerala" });
  deps.scenario.webSources.push(NIPAH);
  const chat = recorder(steps);
  const cited = { source_title: NIPAH.title, source_url: NIPAH.url };
  chat.say("Nipah virus in Kerala, with the values of the review you found.");
  await configureSimulation({ disease: "nipah", r0: 3, dur_inf_days: 7 }, deps);
  await chat.step("configure_simulation", "configure_simulation-web-values", { web_values: [{ parameter: "infectious_days", value: 10, ...cited }] } as never, configureSimulation, deps);
  await configureSimulation({ web_values: [{ parameter: "r0", value: 2, ...cited }] }, deps);
  await chat.step("configure_simulation", "configure_simulation-web-values-r0", { web_values: [{ parameter: "infectious_days", value: 14, ...cited }] } as never, configureSimulation, deps);
}

const CITY = { name: "Example City", population: 2_000_000 };
const TIMED_OUT: SimFailure = { ok: false, status: 504, kind: "timeout", detail: "The simulation timed out after 270 seconds.", repairs: [], attempts: 1, seconds: 270 };

/**
 * An outbreak in a city of 2,000,000 fitted to 40% infected, whose fit a change of interventions ends; then five initial cases as
 * agents of 100 people each, held for the person's choice; a run as agents that times out, and one as compartments.
 */
async function runsCutShort(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "an outbreak in Example City" });
  const service = withService(deps, "An outbreak in Example City");
  const chat = recorder(steps);
  chat.say("An outbreak that infects 40% of Example City; then masks from day 30.");
  await configureSimulation({ model: "sir", area: CITY, n_agents: 20000, sim_dur_years: 0.5, fit: { target: "attack_rate", value: 0.4 } }, deps);
  service.next = (sent, popScale) => answer(sent, popScale, { peak: 150_000, day: 60, total: 800_000, deaths: 0, solver: "ode", stats: { fit: { target: "attack_rate", wanted: 0.4, achieved: 0.4, lever: "disease.beta", value: 30.2, runs: 5 } } as Partial<SimStats> });
  await runSimulation({}, deps);
  await chat.step("configure_simulation", "configure_simulation-fit-ended", { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 30 }] } as never, configureSimulation, deps);
  await configureSimulation({ solver: "abm", seed_count: 5 }, deps);
  await chat.step("run_simulation", "run_simulation-small-seed", {}, runSimulation, deps);
  service.next = () => TIMED_OUT;
  await chat.step("run_simulation", "run_simulation-timeout", { accept_one_agent_seed: true }, runSimulation, deps);
  await configureSimulation({ solver: "ode" }, deps);
  await chat.step("run_simulation", "run_simulation-timeout-compartmental", {}, runSimulation, deps);
}

const UN_SOMALIA = "UN WPP 2024, Somalia (SOM), 2024. https://population.un.org/dataportal/";
const SOMALIA_UN = [rf("total_population", 19_000_000, UN_SOMALIA), rf("birth_rate", 41.3, UN_SOMALIA), rf("death_rate", 9.6, UN_SOMALIA)];

/** Somalia, one of the places without a synthetic contact matrix: after Kenya's matrix, for an area larger than the country, and with contacts set by hand. */
async function placesWithoutMatrix(steps: Step[], t: Catalogue) {
  const deps = makeDeps({ texts: t, contextText: "cholera in Kenya and Somalia" });
  const somalia = unLocationId("SOM");
  deps.adapters = { ...deps.adapters, unWpp: async (query) => (query.locationId === somalia ? SOMALIA_UN : KENYA_UN) };
  const chat = recorder(steps);
  chat.say("Kenya first, then Somalia.");
  await configureSimulation({ country_iso3: "KEN" }, deps);
  await fetchDemographics({ country_iso3: "KEN" }, deps);
  await chat.step("fetch_demographics", "fetch_demographics-matrix-dropped", { country_iso3: "SOM" }, fetchDemographics, deps);
  await configureSimulation({ start_new_scenario: true, country_iso3: "SOM", area: { name: "Banadir and Lower Shabelle", population: 30_000_000 } }, deps);
  await chat.step("fetch_demographics", "fetch_demographics-area-larger", { country_iso3: "SOM" }, fetchDemographics, deps);
  await configureSimulation({ advanced: { "network.contacts.adults_adults": 12 } }, deps);
  await chat.step("fetch_demographics", "fetch_demographics-matrix-by-hand", { country_iso3: "SOM" }, fetchDemographics, deps);
}

/*
 * The warnings counts call for before a fit (lib/tools/shared.ts), one configure_simulation each, in a scenario of Example City of
 * its own: every combination of the choices inside each sentence.
 */
const RISING = [1, 2, 4, 7, 12, 20, 33, 55];
const DAILY_RISE = [0, 1, 1, 2, 2, 3, 4, 5, 6, 8, 9, 11, 14, 17, 20, 25, 30, 36, 44, 53, 64, 77, 93, 112, 135, 163, 196, 236];
const WEEKLY_RISE = [5, 12, 30, 70, 160, 350];
const TEN_COUNTS = [1, 2, 2, 3, 5, 6, 9, 12, 15, 20];
const WAVE = [10, 40, 160, 90, 30, 10];
const THREE_DAY_WAVE = [1, 2, 3, 5, 8, 12, 30, 45, 60, 40, 25, 10, 4, 2, 1];
const pairs = <A, B>(as: readonly A[], bs: readonly B[]): [A, B][] => as.flatMap((a) => bs.map((b): [A, B] => [a, b]));
const product = <A, B, C>(as: readonly A[], bs: readonly B[], cs: readonly C[]): [A, B, C][] => pairs(pairs(as, bs), cs).map(([[a, b], c]) => [a, b, c]);

/** A configure_simulation of counts: its label, its input, and the words that tell the variant it is for. */
type CountsCall = [label: string, input: Record<string, unknown>, says: string[]];
/**
 * seedAboveFirstCount, with the start day fitted and a seed of 100 to counts that rise: its period (a day, a week, 3 days) ×
 * whether the first count is above zero × the clause on the rate (the rate given, the rate fitted, every infection reported).
 */
const SEED_ABOVE = product([[1, "day", "in its first day "], [7, "week", "in its first week "], [3, "3-days", "in its first 3 days "]] as const, [
  [RISING, "first", "and the first count is 1"], [[0, ...RISING], "zero", "and the first count above zero is 1"],
] as const, [
  [{ reporting_rate: 0.5 }, "rate", "1, about 2 infections at the reporting rate given, so"],
  [{ fit_reporting_rate: true }, "fitted-rate", "1, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0 or too low a reporting rate."],
  [{ reporting_rate: 1 }, "all-reported", "1, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0. Set"],
] as const).map(([[period, p, a], [cases, first, b], [rate, r, c]]): CountsCall => [
  `configure_simulation-seed-above-${p}-${first}-${r}`, { seed_count: 100, calibration: { cases, period_days: period, fit_start: true, ...rate } }, [a, b, c],
]);
/**
 * turnWithoutCause, for a wave that turns with few infected: the step it is read in (a week, 14 days, 3-day counts added up) ×
 * the rate given or every infection reported × everybody susceptible or half immune.
 */
const TURN = product([[7, WAVE, "week", " a week in "], [14, WAVE, "14-days", " per 14 days in "], [3, THREE_DAY_WAVE, "3-day-counts", " per 9 days (3 counts added up) in "]] as const, [
  [0.5, "rate", " infections at the reporting rate given: "], [1, "all-reported", " infections with every infection taken as reported: "],
] as const, [[{}, "susceptible", " people, who all start susceptible."], [{ vaccine_coverage: 0.5 }, "immune", " people who start susceptible."]] as const)
  .map(([[period, cases, p, a], [rate, r, b], [immune, i, c]]): CountsCall => [
    `configure_simulation-turn-${p}-${r}-${i}`, { ...immune, calibration: { cases, period_days: period, reporting_rate: rate } }, [a, b, c],
  ]);
/**
 * rateNotInCounts, with the reporting rate fitted to counts that do not come down: how they end (the last two weeks, two spans of
 * 8 days or two weeks of their own average a share of the peak; they cover less than two weeks or two spans) × the seed or the
 * start day fitted with it. Its ending for weekly counts fewer than two is reached by no tool call (warnings-built-directly.txt).
 */
const RATE_NOT_IN_COUNTS = pairs([
  [DAILY_RISE, 1, "last-two-weeks", "(the last two weeks average "], [TEN_COUNTS, 2, "last-two-spans", "(the last two spans of 8 days average "], [WEEKLY_RISE, 7, "last-two", "(the last two average "],
  [TEN_COUNTS, 1, "under-two-weeks", "(they cover less than two weeks)"], [RISING.slice(0, 6), 2, "under-two-spans", "(they cover less than two spans of 8 days)"],
] as const, [[{ fit_seed: true }, "seed", "with the seed fitted to match"], [{ fit_start: true }, "start", "with the start day fitted to match"]] as const)
  .map(([[cases, period, last, a], [free, f, b]]): CountsCall => [`configure_simulation-rate-${last}-${f}`, { calibration: { cases, period_days: period, fit_reporting_rate: true, ...free } }, [a, b]]);
export const COUNTS_CALLS: CountsCall[] = [...SEED_ABOVE, ...TURN, ...RATE_NOT_IN_COUNTS];

/** The tool results recorded, by the label of each; each is `tool-<label>.txt`. */
export const TOOL_STEPS = [
  "lookup_disease", "configure_simulation", "fetch_demographics", "run_simulation-baseline", "configure_simulation-refused", "configure_simulation-calibration", "fetch_health_system",
  "fetch_vaccination_coverage", "run_simulation", "configure_simulation-change", "run_simulation-compartmental", "describe_parameters", "describe_parameters-interventions", "write_report",
  "configure_simulation-state", "fetch_demographics-fallback", "fetch_vaccination_coverage-state",
  "lookup_disease-unknown", "configure_simulation-library", "run_simulation-library", "configure_simulation-fit-start", "run_simulation-fit-start", "configure_simulation-seed", "run_simulation-unfinished", "write_report-library",
  // the app's own notes and warnings, in conversations of their own (no page shows them)
  "configure_simulation-literature", "configure_simulation-asymptomatic", "configure_simulation-asymptomatic-fraction", "configure_simulation-reference", "configure_simulation-reference-r0",
  "configure_simulation-web-values", "configure_simulation-web-values-r0", "configure_simulation-fit-ended", "run_simulation-small-seed", "run_simulation-timeout", "run_simulation-timeout-compartmental",
  "fetch_demographics-matrix-dropped", "fetch_demographics-area-larger", "fetch_demographics-matrix-by-hand",
  ...COUNTS_CALLS.map(([label]) => label),
  "run_simulation-fit-cases", "run_simulation-fit-cases-and-deaths", "run_simulation-fit-not-fitted", "run_simulation-fit-not-fitted-interval", "run_simulation-fit-most-scatter", "run_simulation-fit-scatter-and-floor",
  "run_simulation-fit-deaths", "run_simulation-fit-deaths-seed", "run_simulation-fit-delay-fitted", "run_simulation-fit-delay-shortest", "run_simulation-fit-delay-set", "run_simulation-fit-sampler-fewer",
  "run_simulation-fit-sampler-unsettled", "run_simulation-fit-sampler-held", "run_simulation-fit-sampler",
] as const;

async function countsThatMislead(steps: Step[], t: Catalogue) {
  for (const [label, input] of COUNTS_CALLS) {
    const deps = makeDeps({ texts: t, contextText: "an outbreak in Example City" });
    const chat = recorder(steps);
    chat.say("Here are the counts.");
    await chat.step("configure_simulation", label, { model: "seir", dur_exp_days: 4, dur_inf_days: 10, area: CITY, n_agents: 20000, ...input } as never, configureSimulation, deps);
  }
}

/* A fit's notes (calibrationNotes): one result per branch for notes.txt, and runs that carry every branch to the assistant (calibrationTold) */

const WEEKS = [20, 45, 90, 160, 240, 300];
const WEEK_DEATHS = [0, 1, 2, 4, 6, 8];
/** A fit with nothing to note: six weeks of cases, the R0 alone fitted, its curve close to them, no interval. */
const QUIET_FIT = {
  r0: 2.4, r0_before: 2.5, reporting_rate: 0.5, start_day: 0, period_days: 7, population: 1_000_000, series: ["cases"], fitted: ["r0"], converged: true, stand_in: null, at_bound: [],
  days: WEEKS.map((_, i) => i * 7), observed: WEEKS, expected: near(WEEKS, 1.05), error: 0.1,
} as CalibrationResult;
// deaths beside the cases, close to their curve, every death reported (neither is said); a branch sets what it notes
const DEATHS_TOO: Partial<CalibrationResult> = { series: ["cases", "deaths"], deaths_observed: WEEK_DEATHS, deaths_expected: near(WEEK_DEATHS, 1.1) };
const DEATHS_ALONE: Partial<CalibrationResult> = { ...DEATHS_TOO, series: ["deaths"], observed: undefined, expected: undefined, error: undefined };
const CURVATURE: Partial<CalibrationResult> = { r0_low: 2.2, r0_high: 2.6, interval_method: "curvature", interval_df: 4 };
/** An interval stored before 2026-12-13, a sampler's. */
const SAMPLER: Partial<CalibrationResult> = { r0_low: 2.2, r0_high: 2.6 };

const branch = (name: string, over: Partial<CalibrationResult>) => ({ name, over });
const FIT = {
  far: branch("a curve far from the counts", { error: 0.8 }),
  farBoth: branch("curves far from the cases and the deaths, the seed and the reporting rate fitted", { ...DEATHS_TOO, error: 0.7, deaths_error: 0.9, fitted: ["seed", "reporting_rate"], seed: 0.001 }),
  lost: branch("a curve further from the counts than their mean, no interval made", { error: 1.4, no_fit: ["cases"], interval_note: "no_fit" }),
  lostBoth: branch("curves further from the cases and the deaths than their mean", { ...DEATHS_TOO, error: 1.4, deaths_error: 1.3, no_fit: ["cases", "deaths"] }),
  lostInterval: branch("a curve further from the counts than their mean, with an interval, the seed, the reporting rate and the start day fitted", { ...CURVATURE, error: 1.2, no_fit: ["cases"], fitted: ["seed", "reporting_rate", "start_day"], seed: 0.002 }),
  scatter: branch("the most scatter the search allows", { at_bound: ["dispersion"] }),
  scatterBoth: branch("the most scatter for the cases and for the deaths, no interval made", { ...DEATHS_TOO, at_bound: ["dispersion", "deaths_dispersion"], interval_note: "no_fit" }),
  firstWeek: branch("the first week of the cases left out, a delay of the cases set", { skipped: 1, case_delay_days: 5 }),
  firstDays: branch("the first days of the cases and of the deaths left out, delays with a spread, 80% of deaths reported, deaths of symptomatic infections", {
    ...DEATHS_TOO, period_days: 1, skipped: 3, deaths_skipped: 2, case_delay_days: 4.5, case_delay_sd_days: 2, death_delay_days: 7, death_delay_sd_days: 3, death_reporting_rate: 0.8, deaths_of_symptomatic: true,
  }),
  firstPeriods: branch("the first 3-day periods of the cases and the first of the deaths left out, a delay of the deaths set", { ...DEATHS_TOO, period_days: 3, skipped: 2, deaths_skipped: 1, death_delay_days: 7 }),
  bothNoDelay: branch("cases and deaths, no delay between them", { ...DEATHS_TOO }),
  deathsAlone: branch("deaths alone", { ...DEATHS_ALONE }),
  deathsSeed: branch("deaths alone, the seed fitted, deaths of symptomatic infections, half of them reported", { ...DEATHS_ALONE, fitted: ["seed"], seed: 0.0005, deaths_of_symptomatic: true, death_reporting_rate: 0.5 }),
  delayFitted: branch("the deaths' delay fitted, with an interval, the start day not fitted", { ...DEATHS_TOO, ...CURVATURE, fitted: ["death_delay"], death_delay_days: 9.5, death_delay_sd_days: 4.8, interval_df: 1 }),
  delayFittedStart: branch("the deaths' delay fitted with the start day, no interval", { ...DEATHS_TOO, fitted: ["start_day", "death_delay"], start_day: 21, death_delay_days: 8 }),
  delayShortest: branch("the deaths' delay at the shortest the search allows", { ...DEATHS_TOO, fitted: ["death_delay"], at_bound: ["death_delay"], death_delay_days: 1 }),
  delayLongest: branch("the deaths' delay at the longest the search allows", { ...DEATHS_TOO, fitted: ["death_delay"], at_bound: ["death_delay"], death_delay_days: 30 }),
  rateFloor: branch("the reporting rate at the lowest the search allows", { fitted: ["reporting_rate"], at_bound: ["reporting_rate"], reporting_rate: 0.001, r_start: 1.2, generation_days: 6 }),
  rateFloorDeaths: branch("the reporting rate at the lowest the search allows, beside deaths", { ...DEATHS_TOO, fitted: ["reporting_rate"], at_bound: ["reporting_rate"], reporting_rate: 0.001, r_start: 1.2, generation_days: 6 }),
  r0Top: branch("the R0 at the highest the search allows, beside people immune at the start", { at_bound: ["r0"], r0: 30, r_start: 1.8 }),
  edgeOne: branch("the seed at the edge of the range searched", { fitted: ["seed"], at_bound: ["seed"], seed: 0.01 }),
  edgeTwo: branch("the R0 and the reporting rate at the edge of the range searched", { fitted: ["reporting_rate"], at_bound: ["r0", "reporting_rate"], reporting_rate: 0.9 }),
  startZero: branch("the start day at day 0", { fitted: ["start_day"], at_bound: ["start_day"] }),
  startLateFalling: branch("the start day at the latest, the R0 below 1", { fitted: ["start_day"], at_bound: ["start_day"], start_day: 60, r0: 0.8 }),
  startLate: branch("the start day at the latest", { fitted: ["start_day"], at_bound: ["start_day"], start_day: 60, r0: 2.1 }),
  unsettled: branch("a search that did not settle", { converged: false }),
  cut: branch("the search for the start day stopped after 12 tries", { fitted: ["start_day"], start_day: 20, start_search_cut: true, start_searches: 12 }),
  cutUncounted: branch("the search for the start day stopped, its tries not counted", { fitted: ["start_day"], start_day: 20, start_search_cut: true }),
  slow: branch("no interval: a slow model", { interval_note: "skipped" }),
  atEdge: branch("no interval: a value at the edge of the range searched", { interval_note: "at_bound" }),
  tooFew: branch("no interval: no more counts than values fitted", { interval_note: "too_few" }),
  flat: branch("no interval: the counts do not pin the values down", { interval_note: "flat" }),
  rateFitted: branch("the reporting rate fitted, with its interval", { fitted: ["reporting_rate"], reporting_rate: 0.4, reporting_rate_low: 0.3, reporting_rate_high: 0.55 }),
  rateFittedDeaths: branch("the reporting rate fitted beside deaths", { ...DEATHS_TOO, fitted: ["reporting_rate"], reporting_rate: 0.4 }),
  immune: branch("people immune at the start, with the interval of the R at the start", { r_start: 1.3, r_start_low: 1.25, r_start_high: 1.35 }),
  immuneNoInterval: branch("people immune at the start, no interval", { r_start: 1.5 }),
  seedRaised: branch("a fitted seed under one agent", { fitted: ["seed"], seed: 0.00001, seed_raised_to: 0.00005 }),
  wellMixed: branch("fitted on well-mixed contact", { stand_in: "well_mixed" }),
  lasting: branch("fitted on well-mixed contact, contacts that last for days", { stand_in: "well_mixed", lasting_contacts: true }),
  compartments: branch("fitted on the scenario as compartments", { stand_in: "compartmental" }),
  generation: branch("the time from one infection to the next", { generation_days: 6.2 }),
  nearCases: branch("counts on the curve, an interval widened for 1 count", { ...CURVATURE, interval_df: 1, near_curve: ["cases"] }),
  nearDeaths: branch("the deaths on the curve beside the cases", { ...DEATHS_TOO, ...CURVATURE, near_curve: ["deaths"] }),
  nearCasesBeside: branch("the cases on the curve beside the deaths", { ...DEATHS_TOO, ...CURVATURE, near_curve: ["cases"] }),
  nearBoth: branch("the cases and the deaths on the curve", { ...DEATHS_TOO, ...CURVATURE, near_curve: ["cases", "deaths"] }),
  intervalDeaths: branch("an interval of deaths alone, not widened", { ...DEATHS_ALONE, r0_low: 2.2, r0_high: 2.6, interval_method: "curvature" }),
  sampler: branch("a sampler's interval", { ...SAMPLER }),
  samplerHeld: branch("a sampler's interval, the scatter held at its fitted value", { ...SAMPLER, interval_at_dispersion: true }),
  samplerFewer: branch("a sampler's interval, the scatter held, made with fewer draws", { ...SAMPLER, interval_at_dispersion: true, interval_note: "fewer_draws" }),
  samplerUnsettled: branch("a sampler's interval whose sampler had not settled", { ...SAMPLER, interval_converged: false }),
};

/** The lists that add up when branches are put together; any other field is the last branch's. */
const ADDED = new Set(["fitted", "at_bound", "no_fit", "near_curve"]);
function fitOf(...branches: Partial<CalibrationResult>[]): CalibrationResult {
  const out: Record<string, unknown> = { ...QUIET_FIT };
  for (const over of branches) {
    for (const [key, value] of Object.entries(over)) out[key] = ADDED.has(key) ? [...new Set([...((out[key] as string[] | undefined) ?? []), ...(value as string[])])] : value;
  }
  return out as CalibrationResult;
}

/*
 * Every combination of the choices inside one sentence of a note, for the sentences with more than one choice, and a day counted
 * as one in each note that counts days (notes.txt only: the runs above carry each piece of them to the assistant).
 */
type Series = "cases" | "deaths";
/** The counts a curve is far from, and the options the note offers, which the values fitted take away. */
const FAR_FROM: [string, Series, Partial<CalibrationResult>][] = [
  ["the counts of cases alone, no option", "cases", { fitted: ["seed", "reporting_rate"], seed: 0.001 }],
  ["the counts of cases alone, the seed or the start day", "cases", { fitted: ["reporting_rate"] }],
  ["the counts of cases alone, the reporting rate", "cases", { fitted: ["seed"], seed: 0.001 }],
  ["the counts of cases alone, both options", "cases", {}],
  ["the counts of deaths alone, the share that die", "deaths", { ...DEATHS_ALONE, fitted: ["seed"], seed: 0.001 }],
  ["the counts of deaths alone, the seed or the start day and the share that die", "deaths", { ...DEATHS_ALONE }],
  ["the case counts, no option", "cases", { ...DEATHS_TOO, fitted: ["seed", "reporting_rate"], seed: 0.001 }],
  ["the case counts, the seed or the start day", "cases", { ...DEATHS_TOO, fitted: ["reporting_rate"] }],
  ["the case counts, the reporting rate", "cases", { ...DEATHS_TOO, fitted: ["seed"], seed: 0.001 }],
  ["the case counts, both options", "cases", { ...DEATHS_TOO }],
  ["the death counts, the share that die", "deaths", { ...DEATHS_TOO }],
];
const gap = (series: Series, error: number): Partial<CalibrationResult> => (series === "cases" ? { error } : { deaths_error: error });
/** The ways a curve further from the counts than their mean speaks of the interval, taken in turn. */
const NO_FIT_INTERVALS: [string, Partial<CalibrationResult>][] = [["no interval made", { interval_note: "no_fit" }], ["an interval", { r0_low: 2.2, r0_high: 2.6, interval_method: "curvature" }], ["no interval", {}]];
const PERIODS: [string, string, number][] = [["day", "days", 1], ["week", "weeks", 7], ["3-day period", "3-day periods", 3]];
const COMBINATIONS: [string, Partial<CalibrationResult>][] = [
  ...FAR_FROM.map(([name, series, over]): [string, Partial<CalibrationResult>] => [`a curve far from ${name}`, { ...over, ...gap(series, 0.8) }]),
  ...FAR_FROM.map(([name, series, over], i): [string, Partial<CalibrationResult>] => {
    const [interval, said] = NO_FIT_INTERVALS[i % NO_FIT_INTERVALS.length];
    return [`a curve further than their mean from ${name}, ${interval}`, { ...over, ...gap(series, 1.4), no_fit: [series], ...said }];
  }),
  ...product(["cases", "deaths"] as const, [1, 2], PERIODS).map(([series, n, [one, many, period]]): [string, Partial<CalibrationResult>] => [
    `the first ${n === 1 ? one : `2 ${many}`} of the ${series} left out`, series === "cases" ? { period_days: period, skipped: n } : { ...DEATHS_TOO, period_days: period, deaths_skipped: n },
  ]),
  ...pairs([["infections", {}], ["symptomatic infections", { deaths_of_symptomatic: true }]] as const, [["every death reported", {}], ["80% of deaths reported", { death_reporting_rate: 0.8 }]] as const)
    .map(([[share, a], [reported, b]]): [string, Partial<CalibrationResult>] => [`the deaths of ${share}, ${reported}`, { ...DEATHS_TOO, ...a, ...b }]),
  ...[["r0"], ["reporting_rate"], ["seed"], ["r0", "reporting_rate"], ["r0", "seed"], ["reporting_rate", "seed"], ["r0", "reporting_rate", "seed"]].map((edge): [string, Partial<CalibrationResult>] => [
    `at the edge of the range searched: ${edge.join(", ")}`, { fitted: edge.filter((name) => name !== "r0"), at_bound: edge, seed: 0.01, reporting_rate: 0.4 },
  ]),
  ...pairs([["", {}], [", the scatter held", { interval_at_dispersion: true }]] as const, [["", {}], [", made with fewer draws", { interval_note: "fewer_draws" }], [", its sampler not settled", { interval_converged: false }]] as const)
    .map(([[held, a], [rough, b]]): [string, Partial<CalibrationResult>] => [`a sampler's interval${held}${rough}`, { ...SAMPLER, ...a, ...b }]),
  ["a sampler's interval, the reporting rate fitted", { ...SAMPLER, fitted: ["reporting_rate"] }],
  ["a sampler's interval of deaths alone", { ...SAMPLER, ...DEATHS_ALONE }],
  ["a sampler's interval of cases and deaths", { ...SAMPLER, ...DEATHS_TOO }],
  // a day counted as one in each note that counts days (the singular, which the other results do not reach)
  ["a delay of the cases of a day", { case_delay_days: 1 }],
  ["a delay of the cases of a day on average, with a spread", { case_delay_days: 1, case_delay_sd_days: 0.5 }],
  ["a delay of the deaths of a day", { ...DEATHS_TOO, death_delay_days: 1 }],
  ["a delay of the deaths of a day on average, with a spread", { ...DEATHS_TOO, death_delay_days: 1, death_delay_sd_days: 0.5 }],
  ["the deaths' delay fitted at a day on average, with a spread", { ...DEATHS_TOO, fitted: ["death_delay"], at_bound: ["death_delay"], death_delay_days: 1, death_delay_sd_days: 0.5 }],
  ["a day from one infection to the next", { generation_days: 1 }],
];

/** One result for each branch of calibrationNotes, under its name, then one for each combination of choices in a sentence (notes.txt). */
export const FIT_BRANCHES: [string, CalibrationResult][] = [...Object.values(FIT).map(({ name, over }) => [name, over] as const), ...COMBINATIONS].map(([name, over]) => [name, fitOf(over)]);
/** Runs that together carry every branch to the assistant: each puts together branches that leave one another's notes as they are. */
export const FIT_RUNS: [label: string, branches: (keyof typeof FIT)[]][] = [
  ["run_simulation-fit-cases", ["far", "firstWeek", "r0Top", "unsettled", "wellMixed", "nearCases", "generation"]],
  ["run_simulation-fit-cases-and-deaths", ["farBoth", "firstDays", "compartments", "seedRaised", "cutUncounted", "slow"]],
  ["run_simulation-fit-not-fitted", ["lost", "lostBoth", "lasting"]],
  ["run_simulation-fit-not-fitted-interval", ["lostInterval", "rateFitted", "edgeTwo", "startLateFalling"]],
  ["run_simulation-fit-most-scatter", ["scatterBoth", "delayFittedStart", "delayLongest", "rateFloorDeaths"]],
  ["run_simulation-fit-scatter-and-floor", ["scatter", "rateFloor", "startZero", "atEdge"]],
  ["run_simulation-fit-deaths", ["deathsAlone", "intervalDeaths", "immune", "tooFew"]],
  ["run_simulation-fit-deaths-seed", ["deathsSeed", "immuneNoInterval", "flat", "edgeOne"]],
  ["run_simulation-fit-delay-fitted", ["delayFitted", "nearDeaths"]],
  ["run_simulation-fit-delay-shortest", ["delayShortest", "nearCasesBeside", "startLate"]],
  ["run_simulation-fit-delay-set", ["firstPeriods", "nearBoth", "cut"]],
  ["run_simulation-fit-sampler-fewer", ["samplerFewer", "bothNoDelay", "rateFittedDeaths"]],
  ["run_simulation-fit-sampler-unsettled", ["samplerUnsettled"]],
  ["run_simulation-fit-sampler-held", ["samplerHeld"]],
  ["run_simulation-fit-sampler", ["sampler"]],
];

/** Each run of FIT_RUNS, the first of a scenario of its own: the fit as the service answers it, told to the assistant. */
async function fitsNoted(steps: Step[], t: Catalogue) {
  for (const [label, branches] of FIT_RUNS) {
    const deps = makeDeps({ texts: t });
    const service = withService(deps, "A fitted outbreak");
    const chat = recorder(steps);
    chat.say("Fit it to the counts.");
    await configureSimulation({ model: "sir", n_agents: 20000, sim_dur_years: 0.5 }, deps);
    const calibration = fitOf(...branches.map((key) => FIT[key].over));
    service.next = (sent, popScale) => answer(sent, popScale, { peak: 3000, day: 50, total: 9000, deaths: 20, solver: "ode", stats: { calibration } as Partial<SimStats> });
    await chat.step("run_simulation", label, {}, runSimulation, deps);
  }
}

/* What the buttons send (buttons.txt) */

/** "Use this value" on a study: in days with a year and a disease; in percent with a long title; with none of the three; in months with a title on several lines. */
export const REFERENCE_CASES: { name: string; parameter: string; index: number; ref: Reference; unit?: string; disease?: string }[] = [
  { name: "a value in days, with a year and a disease", parameter: "infectious_days", index: 1, ref: { value: 8, range: [8, 8], year: 2026, title: "Clinical Overview of Measles" }, unit: "days", disease: "Measles" },
  {
    name: "a percentage, with a long title", parameter: "fatality_rate", index: 1, unit: "percentage", disease: "Measles",
    ref: { value: 1.5, range: [0.5, 6], year: 2019, title: "Estimates of case-fatality ratios of measles in low-income and middle-income countries: a systematic review and modelling analysis" },
  },
  { name: "without a year, a disease or a unit", parameter: "r0", index: 2, ref: { value: 14, title: "An R0 from an outbreak report" } },
  { name: "months, with a title on several lines", parameter: "immunity_duration", index: 1, ref: { value: 10, range: [7, 10], year: 2022, title: "Quantifying the risk of\nSARS-CoV-2 reinfection\tover time" }, unit: "months", disease: "COVID-19" },
];

/** Counts attached as a file or a picture: the text read from it, and where it came from. */
export const COUNTS_CASES: { name: string; raw: string; from: { name: string; source: CountsSource } }[] = [
  { name: "a file: a column of weeks and two of counts", raw: "week,cases,deaths\n2024-W01,12,0\n2024-W02,30,1\n2024-W03,75,1\n2024-W04,160,3\n", from: { name: "nairobi-weekly.csv", source: "file" } },
  {
    name: "a picture: one label all through, empty and odd cells, a long name", raw: "district,cases reported to the ministry of health\nKibera,4\nKibera,\nKibera,<5\nKibera,n/a\nKibera,9\n",
    from: { name: "Photo of the \"weekly\" table of the ministry of health, district office, December 2026.jpg", source: "picture" },
  },
  { name: "a file of one row, without a name", raw: "cases\n7\n", from: { name: "", source: "file" } },
  { name: "a picture without a name, a column with no name", raw: "3\n5\n9\n14\n", from: { name: "", source: "picture" } },
];

export { WHAT_IF_PAYLOADS } from "./whatIf";

const built = new Map<Locale, Promise<Conversation>>();

/**
 * The conversations, made once for each language of the page they are held in (English unless said): what every tool told
 * the assistant, and the turns the pages show.
 */
export function conversation(locale: Locale = "en"): Promise<Conversation> {
  const made = built.get(locale);
  if (made) return made;
  const t = catalogueFor(locale);
  const making = (async () => {
    const steps: Step[] = [];
    const nairobi = await measlesInNairobi(steps, t);
    const georgia = await measlesInGeorgia(steps, t);
    const lombardy = await covidInLombardy(steps, t);
    await outsideTheLiterature(steps, t);
    await referencesKeepBeta(steps, t);
    await webValuesKeepBeta(steps, t);
    await runsCutShort(steps, t);
    await placesWithoutMatrix(steps, t);
    await countsThatMislead(steps, t);
    await fitsNoted(steps, t);
    return { steps, ...nairobi, state: georgia.turns, library: lombardy.turns, libraryReport: lombardy.report };
  })();
  built.set(locale, making);
  return making;
}

/* The screens */

const NOTHING = () => {};
const PRESSED = async () => true;
const EMAIL = "student@example.org";
const CONTACT = "team@example.org";
const WEBSITE = "https://ywan446.github.io/epichat/";
const LANGUAGES = ["en", "es", "fr", "zh"] as const;
export const CONVERSATIONS = [{ id: "c-1", title: "Measles in Nairobi", updatedAt: NOW }, { id: "c-2", title: "Influenza in a boarding school", updatedAt: EARLIER }];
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
export function stored(turns: DisplayTurn[]): DisplayTurn[] {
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

/** The chat page as it opens, with what is said. */
const chat = (over: Partial<Parameters<typeof Chat>[0]>) => h(Chat, {
  email: EMAIL, accountId: "u-1", conversations: CONVERSATIONS, initial: null, maxMessageChars: 6000, contactEmail: CONTACT, websiteUrl: WEBSITE, initialShare: null, initialProfile: FULL_PROFILE,
  tutorialOffer: false, researcher: false, languages: [...LANGUAGES], ...over,
});

/**
 * Every screen of the interface by name, as React nodes, in the state a static render reaches; what it cannot reach is
 * rendered through the inner component. A page the server renders is made in `locale`, the language of its request; the
 * rest take theirs from the provider they are rendered in (renderIn).
 */
export async function screens(locale: Locale): Promise<Record<string, ReactNode>> {
  // the conversations as they are made on a page in this language; those stored before some of their parts, as English's were
  const { turns, state, library } = await conversation(locale);
  const before = (await conversation()).turns;
  const recording = loadRecording()!;
  const consent = await loadConsent();
  const markdown = withContact(consent.markdown, CONTACT);
  const runs = deriveArtifacts(turns).runs;
  const measures = runs[1].payload;
  const out: Record<string, ReactNode> = {
    "chat-empty": chat({ initialProfile: EMPTY_PROFILE }),
    "chat-tutorial-offer": chat({ tutorialOffer: true }),
    "chat-recorded-conversation": chat({ initial: { id: "c-1", title: recording.title, turns: recording.turns }, initialShare: SHARE, researcher: true }),
    "chat-measles-conversation": chat({ initial: { id: "c-1", title: "Measles in Nairobi", turns } }),
    "shared-conversation": h(SharedConversation, { snapshot: { version: 1, title: recording.title, takenAt: NOW, turns: recording.turns, report: recording.report }, token: "tok-123", takenAt: NOW }),
    "details-panel": details(turns),
    "details-panel-stored": details(stored(before)),
    "details-panel-state": details(state),
    "details-panel-library": details(library),
    "details-panel-library-model": details(library.slice(0, 1)),
  };
  // a run's section open, as the newest run's is: each run of the conversation, and each as stored before some of its parts
  const runSection = (run: (typeof runs)[number]) => h(OwnRunsProvider, { value: true }, h(RunsSection, { runs: [run], onChartView: NOTHING }));
  for (const run of runs) out[`run-${run.index}`] = runSection(run);
  for (const run of deriveArtifacts(stored(before)).runs) out[`run-stored-${run.index}`] = runSection(run);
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
  out["profile-panel"] = h(ProfilePanel, { profile: FULL_PROFILE, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING });
  out["profile-panel-memory-off"] = h(ProfilePanel, { profile: { ...EMPTY_PROFILE, memoryEnabled: false }, memoryWrites: 0, onProfileChange: NOTHING, onSectionOpen: NOTHING });
  out["profile-preferences"] = h(Preferences, { profile: FULL_PROFILE, onProfileChange: NOTHING });
  out["profile-preferences-memory-off"] = h(Preferences, { profile: { ...EMPTY_PROFILE, memoryEnabled: false }, onProfileChange: NOTHING });
  out["profile-memories"] = h("ul", null, MEMORIES.map((memory) => h(MemoryItem, { key: memory.id, memory, busy: false, onSave: PRESSED, onRemove: NOTHING })));
  out["share-dialog-new"] = h(ShareDialog, { open: true, conversationId: "c-1", share: null, onChange: NOTHING, onClose: NOTHING });
  out["share-dialog-link"] = h(ShareDialog, { open: true, conversationId: "c-1", share: SHARE, onChange: NOTHING, onClose: NOTHING });
  // the English recording, which a page in every language plays until its language has one of its own
  out["tutorial-first-step"] = h(TutorialWorkspace, { recording, spoken: "en", profile: EMPTY_PROFILE, replay: false, entry: "first_visit", contactEmail: CONTACT, languages: [...LANGUAGES] });
  return out;
}

/**
 * Every step the conversations recorded, as one reply made on a page in `locale`: each tool's card with its warnings, notes
 * and failures, a fit's notes, the runs cut short and the one held for the person's choice, a last run with an option the page
 * writes in its own language, and the notices a reply can end with. No English recording holds these two screens (each step's text is recorded on its own):
 * tests/i18n/pagesInLanguages.test.ts reads them in each language beside the same made in English.
 */
export async function stepScreens(locale: Locale): Promise<Record<string, ReactNode>> {
  const t = catalogueFor(locale);
  const language = locale === "en" ? {} : { language: locale };
  const made = await conversation(locale);
  const blocks = made.steps.flatMap(({ label, outcome }, i): Block[] => {
    const id = `toolu_step_${String(i + 1).padStart(3, "0")}`;
    const name = label.split("-")[0];
    return [{ kind: "tool_use", id, name, input: {} }, ...(outcome.payload ? [{ kind: "tool_result" as const, id, name, ok: !outcome.isError, payload: outcome.payload }] : [])];
  });
  // the reply's latest run, which the options go under: its last run again, offered the option as the service labels it (its
  // scenario and its detail stay those of that run)
  const last = made.steps.flatMap(({ outcome }) => (outcome.payload?.kind === "run" && !outcome.isError ? [outcome.payload] : [])).at(-1)!;
  const option: RunPayload = { ...last, diagnostics: SERVICE_WHAT_IF };
  blocks.push({ kind: "tool_use", id: "toolu_step_option", name: "run_simulation", input: {} }, { kind: "tool_result", id: "toolu_step_option", name: "run_simulation", ok: true, payload: option });
  // cut off by the length limit, after the time limit's notice: both in the page's language, as the chat handler stores them
  const turn: DisplayTurn = {
    id: "turn-steps", userText: "Measles is spreading in Nairobi. What would an epidemic look like?", notice: t.problems.cutOff, ...(locale === "en" ? {} : { noticeLanguage: locale }),
    blocks: [...blocks, { kind: "notice", message: t.problems.notices.time_limit, code: "time_limit", ...language }],
  };
  return { "chat-every-step": chat({ initial: { id: "c-1", title: "Measles in Nairobi", turns: [turn] } }), "details-panel-every-step": details([turn]) };
}

/* The tutorial, as an English page shows it */

/** What app/tutorial/report/route.ts answers a person whose page is in English, for `format`. */
async function practiceReportIn(format: string): Promise<Response> {
  page.locale = "en";
  return practiceReport(new Request(`http://localhost/tutorial/report?format=${format}`));
}

/**
 * Every card of the tutorial, one line per text, then the texts the workspace holds itself: each card's text and every
 * other word read from the English catalogue, as an English page shows them, and what the practice report's route answers
 * in English for a format it does not have.
 */
export async function tutorialCardsText(): Promise<string> {
  const notFound = (await (await practiceReportIn("docx")).json()) as { message: string };
  const t = en.tutorial;
  const lines: string[] = [];
  for (const step of STEPS) {
    step.parts.forEach((part, index) => {
      lines.push(`step ${step.number}.${index} target: ${part.target}`, `step ${step.number}.${index} text: ${cardText(en, part.text)}`);
      if (part.folded) lines.push(`step ${step.number}.${index} folded target: ${part.folded.target}`, `step ${step.number}.${index} folded text: ${cardText(en, part.folded.text)}`);
    });
  }
  lines.push(`open the dashboard: ${cardText(en, "openDashboard")}`);
  const b = t.buttons;
  return [
    lines.join("\n"),
    ["the workspace's own texts", `answering: ${t.answering}`, `placeholder: ${t.placeholder}`, `list title: ${t.list.title}`, `list note: ${t.list.note}`, `report before there is one: ${t.noReportYet}`, `practice report, a wrong format: ${notFound.message}`, `buttons: ${[b.start, b.skipTutorial, b.next, b.ownConversation, b.end, b.skipStep].join(" | ")}`].join("\n"),
  ].join("\n\n");
}

/** The kinds of card the workspace builds, as TutorialWorkspace and Spotlight give StepCard its props. */
export function tutorialCardScreens(): Record<string, ReactNode> {
  const card = (props: Partial<StepCardProps> & Pick<StepCardProps, "step" | "text">) => h(StepCard, { onEnd: NOTHING, ...props });
  const text = (number: number, index: number) => cardText(en, STEPS[number].parts[index].text);
  const b = en.tutorial.buttons;
  const out: Record<string, ReactNode> = {
    "tutorial-card-first": card({ step: 0, text: text(0, 0), endLabel: b.skipTutorial, primary: { label: b.start, onPress: NOTHING } }),
    "tutorial-card-press": card({ step: 1, text: text(1, 0), onSkip: NOTHING }),
    "tutorial-card-look": card({ step: 1, text: text(1, 1), primary: { label: b.next, onPress: NOTHING } }),
    "tutorial-card-answering": card({ step: 1, text: en.tutorial.answering }),
    // a press card whose target is not on the screen: Spotlight adds Next
    "tutorial-card-missing": card({ step: 1, text: text(1, 0), onSkip: NOTHING, primary: { label: b.next, onPress: NOTHING } }),
    "tutorial-card-last": card({ step: 10, text: text(10, 0), primary: { label: b.ownConversation, onPress: NOTHING } }),
    "tutorial-profile-summary-empty": h(ProfileSummary, { profile: EMPTY_PROFILE }),
    "tutorial-profile-summary-full": h(ProfileSummary, { profile: FULL_PROFILE }),
  };
  const recording = loadRecording()!;
  out["tutorial-practice-report"] = h(PracticeReport, { title: recording.report.title, subtitle: recording.report.subtitle, language: "en" });
  return out;
}

/** The practice report as app/tutorial/report/route.ts renders it from the recording, for a person whose page is in English. */
export async function tutorialReportRendered(): Promise<{ md: string; html: string }> {
  return { md: await (await practiceReportIn("md")).text(), html: await (await practiceReportIn("html")).text() };
}
