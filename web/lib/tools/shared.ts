import type { ResolvedField } from "@/lib/data/types";
import { checkParams } from "@/lib/disease/checkParams";
import { detectDisease } from "@/lib/disease/db";
import { approxR0, weightedCfr, type SimParams } from "@/lib/sim/params";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import type { Scenario, ToolOutcome } from "./types";

export const NEEDS_CONFIG = "Call configure_simulation first to establish the simulation before fetching data.";

export function given<T>(v: T | null | undefined): v is T {
  return v !== null && v !== undefined;
}

/** epichat/agent.py _upsert_intervention: drop every intervention of the kind, append the new one. */
export function upsertIntervention(list: Record<string, unknown>[], kind: string, fields: Record<string, unknown>, layer?: string): Record<string, unknown>[] {
  // one entry per type; contact reductions are one per layer (Part 2, 7.4)
  const same = (i: Record<string, unknown>) => i.type === kind && (layer === undefined || (i.layer ?? "all") === layer);
  return [...list.filter((i) => !same(i)), { type: kind, ...fields }];
}

/** epichat/agent.py _param_warnings, on schema v2 */
export function paramWarnings(scenario: Scenario, params: SimParams, contextText: string): string[] {
  const disease = scenario.disease ?? detectDisease(contextText || "");
  if (!disease) return [];
  const d = params.disease;
  return checkParams(disease, approxR0(params), d.dur_inf.mean_days, d.dur_exp?.mean_days ?? null, {
    pDeath: weightedCfr(params) || null,
    nContacts: params.network.n_contacts,
    durImmune: d.dur_immune?.mean_days ?? null,
    pAsymp: d.model === "seiar" ? d.p_asymp : null,
  });
}

/**
 * The infections behind the first count above zero of a calibration, or null without one: the cases over the reporting rate (as
 * counted, when the rate is fitted: the least they stand for), or with deaths alone the deaths over their reporting rate and
 * the share of infections that die.
 */
export function firstInfections(params: SimParams): number | null {
  const c = params.run.calibration;
  if (!c) return null;
  if (c.cases !== null) return (c.cases.find((v) => v > 0) ?? 0) / (c.fit_reporting_rate ? 1 : c.reporting_rate);
  const cfr = weightedCfr(params);
  return c.deaths !== null && cfr > 0 ? (c.deaths.find((v) => v > 0) ?? 0) / c.death_reporting_rate / cfr : null;
}

/**
 * The warning for a fitted start day whose seed starts the model above the first count, or null. The run starts with its seed
 * and the fit places the counts on a later day, so where the counts begin the model is never below what its seed makes. On
 * Liberia's counts of 2014 (first weeks 4, 1 and 18 cases; test of 2026-12-12) a seed of 5 people held the start at day 0, and
 * one of 50 gave an R0 of 1.23 where one person gives 1.71, with nothing flagged. The seed is people infectious on day 0 and a
 * count is the new cases of a period (review), so the seed is held against the count as the infections it makes in one period
 * when each case infects one other: one each over the infectious period, so its share of a shorter period. With deaths alone
 * there is no count of infections to hold it against, so nothing is said.
 */
export function seedAboveFirstCount(params: SimParams, people: number): string | null {
  const c = params.run.calibration;
  const behind = firstInfections(params);
  if (!c || !c.fit_start || c.cases === null || behind === null) return null;
  const seed = params.disease.seed;
  const seeded = seed.mode === "count" ? seed.value : seed.value * people;
  const made = seeded * Math.min(1, c.period_days / params.disease.dur_inf.mean_days);
  if (Math.round(made) <= Math.max(1, Math.ceil(behind))) return null;
  const count = c.cases.find((v) => v > 0) ?? 0;
  const first = `the first count${c.cases[0] > 0 ? "" : " above zero"} is ${fmtValue(count)}${!c.fit_reporting_rate && c.reporting_rate < 1 ? `, about ${commaInt(Math.round(behind))} infections at the reporting rate given` : ""}`;
  const period = c.period_days === 1 ? "day" : c.period_days === 7 ? "week" : `${c.period_days} days`;
  return `The start day is fitted, so the run starts with its seed (${commaInt(Math.round(seeded))} people) and the fit places the counts on a later day. That seed makes about ${commaInt(Math.round(made))} infections in its first ${period} even before the outbreak grows, and ${first}, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0${c.fit_reporting_rate ? " or too low a reporting rate" : ""}. Set the seed to the outbreak's first cases with seed_count (1 unless the user knows them).`;
}

/** Notes about how a run is read, beside the literature warnings (spec 8.6: deaths are disease deaths only). */
export function runNotes(params: SimParams): string[] {
  return params.demographics.use_demographics
    ? ["Deaths in this run count disease deaths only; cum_deaths_all is deaths from every cause, the disease included, and no chart shows it."]
    : [];
}

export function errorOutcome(message: string): ToolOutcome {
  return { content: message, isError: true, payload: { kind: "tool_error", message } };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The agent's _record: remember the fields as data sources and return their citations. */
export function recordSources(scenario: Scenario, fields: ResolvedField[]): string[] {
  scenario.dataSources.push(...fields);
  return fields.map((f) => f.citation);
}
