import type { Adapters, ResolvedField } from "@/lib/data/types";
import type { PreviousRun, ReportRun } from "@/lib/db/runs";
import type { ReportDocument, ReportNarrative, ReportPayload } from "@/lib/report/document";
import type { DefaultModel, ParameterSummary } from "@/lib/disease/db";
import type { Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import type { MemoryKind, Stage } from "@/lib/enums";
import type { Memory } from "@/lib/profile/about";
import type { Diagnostic, RepairRecord, SimClient, SimResult, SimStats } from "@/lib/sim/client";
import type { DiseaseEntry } from "@/lib/disease/db";
import type { SimParams } from "@/lib/sim/params";
import type { PathChange } from "@/lib/sim/paths";
import type { ParamSource } from "./sources";

/** A page the assistant fetched, or (kind "search") one a web search returned: the addresses a web value may cite. */
export type WebSource = { title: string; url: string; kind?: "search" };
/** A value's source the user chose or confirmed: a literature reference (ref:<parameter>) or a web source (web:<parameter>). */
export type ChosenSource = { field: string; value: unknown; citation: string };

/**
 * A data source that is a chosen literature reference (ref:<parameter>) or, for a disease outside the database, a web value the
 * user confirmed (web:<parameter>), not fetched data: it does not ground a scenario in real data. Both prefixes are four characters.
 * Here, with the types, so that the stage strip in the browser takes it without the disease database (lib/tools/sources.ts).
 */
export function isChosenReference(field: string): boolean {
  return field.startsWith("ref:") || field.startsWith("web:");
}

/** Where an area's population came from: the user, or a source the assistant found and cited (round-1 spec 1). */
/** table: a first-level unit of the bundled place data (Starsim's), with the year of its figure and the unit's code. */
export type AreaSource = { kind: "user" } | { kind: "web"; title: string; url: string } | { kind: "table"; title: string; year: number; code: string };
/** An area smaller than the country, with its own population; ages, contacts and coverage stay the country's. */
export type Area = { name: string; population: number; countryIso3: string | null; source: AreaSource };

/** The deterministic simulation state (parent spec 9.4); replaces the Python AgentState. */
export type Scenario = {
  id: string | null;
  seq: number;
  params: SimParams | null;
  disease: string | null;
  countryIso3: string | null;
  /** The country's total population from fetch_demographics. */
  totalPopulation: number | null;
  /** An area within the country; when set, counts are scaled to its population (see sim/units.ts). */
  area: Area | null;
  dataSources: ResolvedField[];
  webSources: WebSource[];
  stage: Stage;
  stageReached: Stage;
  hasRun: boolean;
  /** A report exists for this scenario. */
  hasReport: boolean;
  /** The latest report was written after the latest run; a run resets it. */
  reportCurrent: boolean;
};

export function emptyScenario(seq = 1): Scenario {
  return { id: null, seq, params: null, disease: null, countryIso3: null, totalPopulation: null, area: null, dataSources: [], webSources: [], stage: "understand", stageReached: "understand", hasRun: false, hasReport: false, reportCurrent: false };
}

/**
 * A change of area after a run (round-1 spec 1): the next scenario, carrying over everything but the runs and the report. The
 * disease is the one the scenario's values were read against (shared.ts scenarioDisease), written down here because only a
 * conversation's first scenario may take it from the conversation's text.
 */
export function carryOverScenario(scenario: Scenario, disease: string | null): void {
  Object.assign(scenario, { id: null, seq: scenario.seq + 1, disease, hasRun: false, hasReport: false, reportCurrent: false });
}

/** The population a scenario's counts are scaled to, as the panel and the report show it (round-1 spec 1). */
export type PopulationView = { value: number; place: string; origin: string; url: string | null; national: boolean; /** The area's ages are its own (a US state), not the country's. */ ownAges?: boolean; /** The vaccination coverage applied is the area's own (a US state, from CDC's survey). */ ownCoverage?: boolean };

/** Nothing has been set, fetched or run in it yet: what a conversation starts with. */
export function isUntouched(scenario: Scenario): boolean {
  return scenario.params === null && scenario.disease === null && scenario.countryIso3 === null && scenario.area === null && scenario.dataSources.length === 0 && scenario.webSources.length === 0 && !scenario.hasRun;
}

/** start_new_scenario: the same object becomes the next, empty scenario. */
export function resetScenario(scenario: Scenario): void {
  Object.assign(scenario, emptyScenario(scenario.seq + 1));
}

export type DiseasePayload = { kind: "disease"; canonical_name: string; display_name: string; model_note?: string; past_infection?: string; default_model?: DefaultModel; library_model?: { key: string; summary: string; adds: string[]; limits: string[]; source: string | null }; parameters: Record<string, ParameterSummary> };
export type ConfigPayload = {
  kind: "config";
  applied: Record<string, unknown>;
  /** Spec 9.1: what this call changed, by path; absent on payloads stored before it existed, empty on a fresh scenario. */
  changed?: PathChange[];
  approx_r0: number;
  config: { disease: string | null; disease_type: string; /** Set when Starsim's library model runs in place of disease_type. */ library?: string; country: string | null; n_agents: number; /** The share immune from past infection, and with vaccination the share immune at the start. */ past_infection?: { share: number; ages_from?: number; immune_at_start: number }; /** Set for a compartmental run, which is on the whole population and uses no agents. */ compartmental?: boolean; sim_dur_years: number; dur_inf: number; dur_exp: number | null; interventions: string[] };
  warnings: string[];
  /** The language the warnings are written in, when not English; a payload without it was written in English (all stored before stage 3 of the languages). */
  language?: Locale;
  new_scenario: boolean;
  /** Round-1 spec 1: the new scenario kept the settings (a change of area); the panel keeps its data. */
  carried_over?: boolean;
  /** Round-1 spec 1: the population counts are scaled to; absent on payloads stored before it existed. */
  population?: PopulationView | null;
  /** The scenario's full parameters after this step, for the panel's Parameters section; absent on payloads stored before it existed. */
  params?: SimParams;
  /** Follow-up spec 8.4: where each of those values came from, by registry path; absent on payloads stored before it existed. */
  sources?: Record<string, ParamSource>;
  /** Follow-up spec 9.4: for a path tagged reference, the chosen reference's title and year; absent when none stands. */
  references?: Record<string, string>;
  /** Disease scope: the chosen references and confirmed web sources that stand, for the Data section; absent on older payloads. */
  chosen?: ChosenSource[];
};
export type DataPayload = {
  kind: "data";
  /** who_gho: payloads stored before WHO's GHO API was retired (end of 2025); new coverage comes from unicef or wb_data360. */
  source: "un_wpp" | "wb_data360" | "unicef" | "who_gho" | "sim_fallback" | "cdc_nis";
  iso3: string;
  applied: Record<string, unknown>;
  citations: string[];
  warnings?: string[];
  /** The language of the warnings and of the notes in `applied`, when not English (see ConfigPayload.language). */
  language?: Locale;
  approx_r0?: number;
  /** The scenario's full parameters after this step (see ConfigPayload.params). */
  params?: SimParams;
  /** Where each of those values came from (see ConfigPayload.sources). */
  sources?: Record<string, ParamSource>;
  /** Round-1 spec 1: the population counts are scaled to, after this step (see ConfigPayload.population). */
  population?: PopulationView | null;
  /** The chosen references behind the reference tags (see ConfigPayload.references). */
  references?: Record<string, string>;
  /** The chosen references and web sources that stand after this step (see ConfigPayload.chosen). */
  chosen?: ChosenSource[];
};
/** Spec 11: this run against the scenario's previous successful run. */
export type RunCompare = {
  previous_run_id: string;
  changed: PathChange[];
  stats_delta: { peak_infections: number; peak_day: number; total_infected: number; total_deaths: number };
  /** The previous run counted the infectious only at its peak (before 2026-12-07): the peak deltas mix two meanings. */
  peak_not_comparable?: true;
  /** The previous run's replicates were summarised by their mean over all (before 2026-12-07), this run's by the median of those that took off. */
  replicates_not_comparable?: true;
  /** Replicates that died out early, in each run. */
  died_out?: { from: string; to: string };
  /** The two runs were made on different versions of Starsim, which alone moves a run as agents (4.0.0 against its release candidates: the peak two to five days earlier). */
  starsim_changed?: { from: string; to: string };
  /** The two runs were made in different modes ("ode": a compartmental model, "abm": agents), which alone moves the numbers by some points. */
  mode_changed?: { from: string; to: string };
  /** The population scale of each run; the delta is in today's scale, the previous run rescaled to it. */
  pop_scale: { from: number; to: number };
};
export type RunPayload = {
  kind: "run";
  run_id: string | null;
  /**
   * The run's number in the conversation, as the assistant names it: every successful run counts, in order, whether or not
   * the reply it belongs to was kept. Absent on payloads stored before 2026-12-15, which the conversation's page numbers
   * from the runs table (lib/client/artifacts.ts numberRuns).
   */
  run_number?: number;
  stats: SimStats;
  stats_agents: SimStats;
  attack_rate_pct: number;
  pop_scale: number;
  population: number;
  effective_params: SimParams;
  warnings: string[];
  /** The language the warnings are written in, when not English (see ConfigPayload.language). */
  language?: Locale;
  repairs: RepairRecord[];
  data_sources: ResolvedField[];
  duration_ms: number;
  cold_start: boolean;
  /** Only on the live stream event; stored without it (the runs row keeps it). */
  series?: Record<string, number[]>;
  /** Per-replicate stats when a run as agents has run.n_replicates > 1 (spec 8.7); an ODE run runs once and has none. The bands are in the stored series (round-1 spec 5). */
  replicates?: { n: number; seeds: number[]; representative: number; stats: SimStats[] };
  /** Spec 10: what the run's shape suggests about the configuration; absent on payloads stored before phase 4. */
  diagnostics?: Diagnostic[];
  /** Spec 11: against the previous run, or null for the scenario's first run. */
  compare?: RunCompare | null;
  /** Part 2, 7.7: the fitted lever's value, and the behaviour response's strongest reduction. */
  applied?: Record<string, unknown>;
  /** Follow-up spec 8.4: where each configured value came from, by registry path: the scenario's own parameters, so a lever the run fitted keeps the source of what was configured. */
  sources?: Record<string, ParamSource>;
  /** The chosen references behind the reference tags that survive the run (see ConfigPayload.references). */
  references?: Record<string, string>;
};
/** A tool's failure, or a run held back; `language` as on ConfigPayload: set only for a message written in another language than English (the held run's). */
export type ToolErrorPayload = { kind: "tool_error"; message: string; language?: Locale };
/**
 * The words that open a tool's technical failure, as the tools write it for the model: configure_simulation's CONFIG ERROR, the
 * fetch tools' FETCH ERROR, run_simulation's SIMULATION ERROR (tests/tools/technicalErrors.test.ts checks that lib/tools writes
 * no other). Here, with the types, so that the browser takes it without the tools.
 */
export const TECHNICAL_ERRORS = ["CONFIG ERROR", "FETCH ERROR", "SIMULATION ERROR"] as const;

/** Whether a tool's failure message is a technical one (it opens with one of TECHNICAL_ERRORS), not plain words such as a held run's. */
export function isTechnicalError(message: string): boolean {
  return TECHNICAL_ERRORS.some((words) => message.startsWith(`${words}:`));
}
/** A remember call (profile spec, section 9). */
export type MemoryPayload = { kind: "memory"; memory_id: string; memory_kind: MemoryKind; text: string; replaced: boolean };
/** A describe_parameters call (sim-parameters spec 9.2): the list itself is the tool's content for the model. */
export type ParametersPayload = { kind: "parameters"; model: string; disease: string | null; count: number };
export type CardPayload = (DiseasePayload | ConfigPayload | DataPayload | RunPayload | ReportPayload | MemoryPayload | ParametersPayload | ToolErrorPayload) & { duration_ms?: number };

/** What a tool sends back: `content` for the model, `payload` for the card and the event store. */
export type ToolOutcome = { content: string; isError?: boolean; payload?: CardPayload };

/** A run as stored; its warnings are English, as the report and the Researcher view read them (the payload has the person's). */
export type RunRecord = { params: SimParams; popScale: number; result: SimResult; warnings: string[]; dataSources: ResolvedField[] };

/** What write_report reads and writes; built by the chat handler from the stores (report spec, section 7.2). */
export type ReportDeps = {
  runs(): Promise<ReportRun[]>;
  recap(): Promise<string[]>;
  nextVersion(): Promise<number>;
  /** The id, or null when the insert failed (the handler logs it). */
  insert(report: { version: number; title: string; language: string; narrative: ReportNarrative; document: ReportDocument }): Promise<string | null>;
  conversationTitle: string;
};

/** Everything a tool may touch. Built fresh for each chat request. */
export type ToolDeps = {
  /** Mutable; tools update it in place and the handler saves it at the end. */
  scenario: Scenario;
  sim: SimClient;
  adapters: Adapters;
  /** The conversation's user texts joined with spaces plus the current text (the Python agent's context_text). */
  contextText: string;
  /** The texts of the request's language, the page's: the language the conversation's text is read in (detectDisease). */
  texts: Catalogue;
  turnId: string;
  /** Insert the runs row; returns its id or null when the insert failed. */
  onRun: (run: RunRecord) => Promise<string | null>;
  /** The number the Runs section gives the run just stored: its place among the conversation's successful runs. Null when unknown. */
  runNumber?: () => Promise<number | null>;
  /** The scenario was just reset; the handler records new_scenario. */
  onScenarioStart: () => void;
  /** The scenario's latest successful run (this turn's included), for the comparison and the option matching; null when there is none or the read failed. */
  previousRun: () => Promise<PreviousRun | null>;
  /** The next configuration applied a diagnostic's lever (spec 11); the handler records option_chosen. */
  onOptionChosen: (runId: string, diagnosticId: string, patch: Record<string, unknown>, interventions?: Record<string, unknown>[]) => void;
  /** The disease database as the tools read it; tests substitute entries (Part 2, 7.4: the vaccine efficacy path). */
  lookupDisease?: (name: string) => DiseaseEntry | null;
  reports: ReportDeps;
  /** The sim service's limits, so a configuration it would refuse is refused here first (round-1 spec 7). */
  limits: { maxAgentYears: number };
  /** The participant's memory (profile spec, section 9); `added` counts this turn's remember calls. */
  memory: {
    enabled: boolean;
    added: number;
    list(): Promise<Memory[]>;
    /** `replaces` is the earlier memory's text as the About block shows it. */
    add(kind: MemoryKind, text: string, replaces?: string): Promise<{ id: string } | "full" | "not_found">;
  };
};
