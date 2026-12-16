/**
 * The web app's client for the private simulation service (sub-project 2,
 * docs/superpowers/specs/2026-10-08-sim-service-design.md section 3). Every
 * failure comes back as data: the tool decides what the model is told.
 */
import type { FetchLike } from "@/lib/data/types";
import type { ReportDocument } from "@/lib/report/document";
import type { SimParams } from "./params";

/** solver is how Starsim ran the scenario: "ode" (compartments, deterministic, run once) or "abm" (agents on a network); r0_model is Starsim's own R0 for the declared disease, or null when it can give none. */
/** A number over a run's replicates. */
export type Spread = { mean: number; /** Since 2026-12-07; the headline shows it. */ median?: number; min: number; max: number };
/** The headline numbers over a run's replicates (lib/sim/headline.ts), counts in people; kept inside the run's stats. */
export type ReplicateSummary = { n: number; /** Replicates that died out early; the spreads are over the others (over all when every one died out). */ died_out?: number; peak_day: Spread; peak_infections: Spread; total_infected: Spread; total_deaths: Spread; attack_rate_pct: Spread };
/** A compartmental run's ranges over the posterior of its calibration (epichat/sim/replicates.py posterior_band): the scenario run at n draws of what was fitted, and the range holding `level`% of those runs for each headline number (widened to hold the run's own). */
export type Posterior = { n: number; level: number; of: string[]; /** Of a run stored before 2026-12-13: the fit's sampler had not settled or took fewer draws, so the ranges are approximate, as that fit's interval is. */ approximate?: boolean; /** Fitted, but held at the value found in every run ("start_day", "death_delay"). */ held?: string[]; peak_infections: [number, number]; peak_day: [number, number]; total_infected: [number, number]; total_deaths: [number, number] };
export type SimStats = { /** Of total_infected, the people who brought the infection in from outside (disease.imports_per_day above 0). */ imported?: number; diagram?: ModelDiagram; by_age?: ByAge; posterior?: Posterior; /** Why the run has no Rt series, of a run made since 2026-12-15 (epichat/sim/outputs.py RT_MISSING): "agents", "measures", "long" or "starsim". */ rt_missing?: string; /** The random seed of the replicate shown, of a run with replicates made since 2026-12-14: the run's Starsim script runs that one. */ rand_seed?: number; /** A mark of the code that built the model (epichat/sim/builder.py model_code), since 2026-12-14: the run's Starsim script says whether the model is still built the same way. */ model_code?: string; /** The seconds each stage of the run took in the service (fit, runs, rt, band, total; epichat/sim/replicates.py): kept with the run, not told to the assistant. */ timing?: Record<string, number>; /** A replicate whose outbreak died out early by chance (epichat/sim/replicates.py). */ died_out?: boolean; /** The most infectious at once; peak_infections counts everyone infected (exposed and in hospital too). */ peak_infectious?: number; /** People can be infected again or are born into the run: total_infected over the starting population is infections per person. */ repeat_infections?: boolean; /** A library disease with a severity chain (COVID-19): people in hospital and intensive care, in people. */ library?: string; peak_hospital?: number; peak_hospital_day?: number; peak_icu?: number; peak_icu_day?: number; total_hospital?: number; total_icu?: number; peak_infections: number; peak_day: number; total_infected: number; total_deaths: number; n_agents: number; sim_days: number; seeds_day0?: number; seeds?: number; solver?: "ode" | "abm"; r0_model?: number | null; fit?: { target: string; wanted: number; achieved: number; lever: string; value: number; runs: number }; /** The R0 fitted to reported cases before the run (epichat/sim/calibrate.py). */ calibration?: import("@/lib/sim/calibration").CalibrationResult | null; behavior?: { min_factor: number; min_day: number } | null; /** Round-1 spec 4: doses and treatments given, by intervention name ("vaccine_0"). */ delivered?: Record<string, number>; /** The Starsim version that ran it, kept with the stored run for the report; absent on runs stored before 2026-11-21. */ starsim_version?: string; /** Owner's test 2026-12-04: the means and ranges over the replicates, the run's headline numbers; absent on a single run and on runs stored before. */ replicate_summary?: ReplicateSummary };
/** Spec 8.7: the service's replicate block, scaled to the population like stats, bands thinned like the series; absent from an ODE run, which runs once. */
export type Replicates = { n: number; seeds: number[]; representative: number; stats: SimStats[]; bands: Record<string, { p10: number[]; p90: number[] }>; /** The seeds of the replicates whose own curve is in the series (n_infected_rep0, ...), at most 20. */ curves?: number[] };
/** The disease's states and transitions as Starsim's own diagram gives them (epichat/sim/outputs.py model_diagram); to: null is death. */
export type ModelDiagram = { states: string[]; flows: { from: string; to: string | null; name: string; detail: string; transmission: boolean }[] };
/** A model split by age: each group's label, people at the start, infections (without the people seeded) and deaths from the disease. */
export type ByAge = { groups: string[]; people: number[]; infections: number[]; deaths: number[] };
/** Spec 10: one suggested change, a patch of registry paths applied together; since the follow-up it may carry intervention entries too. */
export type Lever = {
  patch: Record<string, unknown>;
  current: Record<string, unknown>;
  direction: "increase" | "decrease" | "change";
  rationale: string;
  basis: "disease_db" | "rule" | "user";
  /** Follow-up spec 7.1: intervention entries for configure_simulation's interventions field; absent on levers stored before it. */
  interventions?: Record<string, unknown>[];
  /** A complete reply of at most 80 characters naming the change, for the button and the suggested reply. */
  label?: string | null;
};
export type Diagnostic = { id: string; severity: "info" | "warning"; title: string; evidence: Record<string, unknown>; levers: Lever[] };
export type RepairRecord = {
  attempt: number;
  error: string;
  changes?: { field: string; from: unknown; to: unknown }[];
  usage?: { model: string; input_tokens: number; output_tokens: number };
  repair_error?: string;
};
export type SimSuccess = {
  ok: true;
  effective_params: SimParams;
  population: number;
  stats: SimStats;
  stats_agents: SimStats;
  series: Record<string, number[]>;
  pop_scale: number;
  repairs: RepairRecord[];
  attempts: number;
  duration_ms: number;
  cold_start: boolean;
  starsim_version: string;
  replicates?: Replicates | null;
  /** Spec 10, in agent units; absent from answers of a service older than phase 4. */
  diagnostics?: Diagnostic[];
};
export type SimFailureKind = "invalid_params" | "too_large" | "execution_failed" | "timeout" | "unauthorized" | "misconfigured" | "not_configured" | "unavailable";
export type SimFailure = { ok: false; status: number; kind: SimFailureKind; detail: string; repairs: RepairRecord[]; attempts: number | null; seconds?: number };
export type SimResult = SimSuccess | SimFailure;
export type Demographics = { birth_rate: number; death_rate: number; source: string };

/** A rendered report file, or why the service could not render it. */
export type ExportResult = { ok: true; bytes: Uint8Array; contentType: string } | { ok: false; status: number; kind: SimFailureKind; detail: string };

/** What a run's Starsim script says of the run in its header (sim/main.py ScriptAbout): numbers and a date only. */
/** One line of where a run's values came from, for its Starsim script: written there as a comment. */
export type ScriptSource = { kind: string; what: string; value: string; source: string };
export type ScriptAbout = { /** Where the values came from (lib/sim/scriptSources.ts); an empty list says none was recorded. */ sources?: ScriptSource[]; run?: number; made?: string; pop_scale?: number; starsim_version?: string; seed?: number; /** stats.model_code of the run. */ code?: string; shown?: { peak_infections: number; peak_day: number; total_infected: number; total_deaths: number } };
/** A run as a Starsim script, or why the service could not write it. */
export type ScriptResult = { ok: true; text: string } | { ok: false; status: number; kind: SimFailureKind; detail: string };

export type SimClient = {
  /** `disease` is the scenario's disease name, for the service's database checks (spec 19). */
  simulate(params: SimParams, popScale: number, contextText: string, disease?: string | null): Promise<SimResult>;
  demographicsFallback(iso3: string): Promise<Demographics | null>;
  /** Word or PDF for a report document (report spec, section 12). */
  export(format: "docx" | "pdf", document: ReportDocument): Promise<ExportResult>;
  /** A run's effective parameters as a Python script that builds and runs the same Starsim model (epichat/sim/script.py). */
  script(params: SimParams, about: ScriptAbout): Promise<ScriptResult>;
};

/** Just under the chat route's own 300 s limit. */
const DEFAULT_TIMEOUT_MS = 290_000;
/** Rendering a report takes seconds; a cold matplotlib import a few more. A script is given 45 s by the service (sim/main.py), so its own answer arrives first. */
const EXPORT_TIMEOUT_MS = 60_000;
const KINDS: readonly string[] = ["invalid_params", "too_large", "execution_failed", "timeout", "unauthorized", "misconfigured"];

function failure(status: number, kind: SimFailureKind, detail: string, extra: Partial<SimFailure> = {}): SimFailure {
  return { ok: false, status, kind, detail, repairs: [], attempts: null, ...extra };
}

type ErrorBody = { ok: false; error: { kind: string; detail?: unknown; repairs?: RepairRecord[]; attempts?: number; seconds?: number } };

function describeDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((e) => (e && typeof e === "object" && "msg" in e ? `${((e as { loc?: unknown[] }).loc ?? []).join(".")}: ${(e as { msg: string }).msg}` : JSON.stringify(e)))
      .join("; ");
  }
  return JSON.stringify(detail);
}

/** The most the service takes of what the person wrote (sim/main.py, `context_text`); a longer text is refused whole. */
export const CONTEXT_TEXT_MAX = 6000;

/**
 * The end of what the person wrote in the conversation, within the service's limit. The service reads it only when it has to
 * repair a failed run, and the latest messages are the ones that say what is wanted now. A conversation's text only grows, so
 * without this a long conversation could never run a simulation again.
 */
export function contextForSim(text: string): string {
  const tail = text.slice(-CONTEXT_TEXT_MAX);
  // not half of a character that takes two units (an emoji, a rare Chinese character), which the service would refuse
  const first = tail.charCodeAt(0);
  const whole = first >= 0xdc00 && first <= 0xdfff ? tail.slice(1) : tail;
  // nor one pasted in broken anywhere else
  return whole.toWellFormed();
}

export function createSimClient(opts: { baseUrl: string; secret: string; fetchImpl?: FetchLike; timeoutMs?: number; /** Drops a simulation in flight: the reply it runs for was stopped. */ signal?: AbortSignal }): SimClient {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const base = opts.baseUrl.replace(/\/$/, "");
  const headers = { "content-type": "application/json", authorization: `Bearer ${opts.secret}` };

  return {
    async simulate(params, popScale, contextText, disease) {
      if (!base) return failure(0, "not_configured", "The simulation service address is not configured.");
      let response: Response;
      try {
        response = await fetchImpl(`${base}/simulate`, {
          method: "POST",
          headers,
          body: JSON.stringify({ params, pop_scale: popScale, context_text: contextForSim(contextText), disease: disease ?? null }),
          signal: opts.signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), opts.signal]) : AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        return failure(0, "unavailable", error instanceof Error ? error.message : String(error));
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return failure(response.status, "unavailable", `The simulation service answered ${response.status} without a readable body.`);
      }
      if (response.ok && body && typeof body === "object" && (body as { ok?: boolean }).ok === true) return body as SimSuccess;
      const err = (body as ErrorBody)?.error;
      if (!err || !KINDS.includes(err.kind)) return failure(response.status, "unavailable", `The simulation service answered ${response.status}.`);
      const kind = err.kind as SimFailureKind;
      const common = { repairs: err.repairs ?? [], attempts: err.attempts ?? null };
      if (kind === "timeout") {
        return failure(response.status, kind, `The simulation timed out after ${err.seconds ?? "?"} seconds.`, { ...common, seconds: err.seconds });
      }
      return failure(response.status, kind, describeDetail(err.detail ?? ""), common);
    },

    async demographicsFallback(iso3) {
      if (!base) return null;
      try {
        const response = await fetchImpl(`${base}/demographics/${iso3.trim().toUpperCase()}`, { headers, signal: AbortSignal.timeout(15_000) });
        if (!response.ok) return null;
        const body = (await response.json()) as { ok?: boolean; birth_rate?: number; death_rate?: number; source?: string };
        if (!body.ok || typeof body.birth_rate !== "number" || typeof body.death_rate !== "number") return null;
        return { birth_rate: body.birth_rate, death_rate: body.death_rate, source: body.source ?? "" };
      } catch {
        return null;
      }
    },

    async export(format, document) {
      if (!base) return { ok: false, status: 0, kind: "not_configured", detail: "The simulation service address is not configured." };
      let response: Response;
      try {
        response = await fetchImpl(`${base}/export`, { method: "POST", headers, body: JSON.stringify({ format, document }), signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS) });
      } catch (error) {
        return { ok: false, status: 0, kind: "unavailable", detail: error instanceof Error ? error.message : String(error) };
      }
      if (response.ok) return { ok: true, bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
      let detail = `The simulation service answered ${response.status}.`;
      try {
        const body = (await response.json()) as ErrorBody;
        if (body?.error?.detail) detail = describeDetail(body.error.detail);
      } catch {
        // The status line is all there is.
      }
      return { ok: false, status: response.status, kind: response.status === 401 ? "unauthorized" : "unavailable", detail };
    },

    async script(params, about) {
      if (!base) return { ok: false, status: 0, kind: "not_configured", detail: "The simulation service address is not configured." };
      let response: Response;
      try {
        response = await fetchImpl(`${base}/script`, { method: "POST", headers, body: JSON.stringify({ params, about }), signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS) });
      } catch (error) {
        return { ok: false, status: 0, kind: "unavailable", detail: error instanceof Error ? error.message : String(error) };
      }
      if (response.ok) return { ok: true, text: await response.text() };
      let detail = `The simulation service answered ${response.status}.`;
      let kind: SimFailureKind = response.status === 401 ? "unauthorized" : "unavailable";
      try {
        const body = (await response.json()) as ErrorBody;
        if (body?.error?.detail) detail = describeDetail(body.error.detail);
        // parameters the service cannot read, or cannot build a model from: no retry helps
        if (body?.error?.kind === "invalid_params" || body?.error?.kind === "execution_failed") kind = body.error.kind;
        if (body?.error?.kind === "timeout") kind = "timeout";
      } catch {
        // The status line is all there is.
      }
      return { ok: false, status: response.status, kind, detail };
    },
  };
}
