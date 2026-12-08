/**
 * What a calibration found (epichat/sim/calibrate.py), as the run's stats carry it, and the words for it: one line for a list, the
 * notes a reader needs beside the numbers, and the short form the assistant reads. Pure, so the chat, the panel and the report agree.
 */
import { fmtValue } from "@/lib/sim/pyformat";

export type CalibrationResult = {
  r0: number;
  r0_before: number;
  r0_low?: number;
  r0_high?: number;
  interval_converged?: boolean;
  /** The interval was asked for and the model was slow: made with fewer draws, or left out. */
  interval_note?: "fewer_draws" | "skipped";
  /** The search for the start day ran out of time before it closed in on one day. */
  start_search_cut?: boolean;
  /** The scenario's contacts last for days, where a run spreads less than its R0 says. */
  lasting_contacts?: boolean;
  reporting_rate: number;
  reporting_rate_low?: number;
  reporting_rate_high?: number;
  /** The share infected on day 0, when it was fitted. */
  seed?: number;
  seed_low?: number;
  seed_high?: number;
  /** The share the run started with instead: a fitted share under one agent. */
  seed_raised_to?: number;
  start_day: number;
  start_searches?: number;
  period_days: number;
  /** The people the counts are of. */
  population: number;
  dispersion: number;
  fitted: string[];
  converged: boolean;
  /** The model the fit was made on when it is not the run's own: well-mixed contact for a network only agents can run, or the same scenario as compartments. */
  stand_in: "well_mixed" | "compartmental" | null;
  /** The fitted values at an edge of the range searched. */
  at_bound: string[];
  /** The first day of each period, the counts, the model's counts, and their 95% band when there is an interval. */
  days: number[];
  observed: number[];
  expected: number[];
  expected_low?: number[];
  expected_high?: number[];
  /** The mean gap between the model and the counts, over the mean count. */
  error: number | null;
};

/** Above this mean gap (as a share of the mean count) the fitted curve is said to be far from the counts. */
export const POOR_FIT = 0.5;

const num = (v: number, digits = 2) => fmtValue(Number(v.toFixed(digits)));
const pct = (v: number) => `${fmtValue(Number((v * 100).toPrecision(2)))}%`;

export function periodWord(days: number, plural: boolean): string {
  const unit = days === 1 ? "day" : days === 7 ? "week" : `${days}-day period`;
  return plural ? `${unit}s` : unit;
}

/** A calibration as it is set, before or after a run: "20 weeks of reported cases from day 0 (4,512 in all), 30% of infections reported; also fitted: the seed". */
export function calibrationSetting(c: { cases: number[]; period_days: number; start_day: number; reporting_rate: number; fit_reporting_rate: boolean; fit_seed: boolean; fit_start: boolean }): string {
  const total = Math.round(c.cases.reduce((a, b) => a + b, 0)).toLocaleString("en-US");
  const also = [c.fit_reporting_rate ? "the reporting rate" : null, c.fit_seed ? "the seed" : null, c.fit_start ? "the day the counts start on" : null].filter(Boolean);
  const from = c.fit_start ? "" : ` from day ${c.start_day}`;
  const reported = c.fit_reporting_rate ? "" : `, ${pct(c.reporting_rate)} of infections reported`;
  return `${c.cases.length} ${periodWord(c.period_days, true)} of reported cases${from} (${total} in all)${reported}${also.length > 0 ? `; also fitted: ${also.join(", ")}` : ""}`;
}

/** "R₀ 1.81 (95% interval 1.78 to 1.83)". */
export function fittedR0Text(c: CalibrationResult): string {
  return c.r0_low !== undefined && c.r0_high !== undefined ? `R₀ ${num(c.r0)} (95% interval ${num(c.r0_low)} to ${num(c.r0_high)})` : `R₀ ${num(c.r0)}`;
}

/** One line: what was fitted to what. */
export function calibrationText(c: CalibrationResult): string {
  const also: string[] = [];
  if (c.fitted.includes("reporting_rate")) also.push(`reporting rate ${pct(c.reporting_rate)}`);
  if (c.fitted.includes("seed") && c.seed !== undefined) also.push(`${pct(c.seed)} infected on day 0`);
  if (c.fitted.includes("start_day")) also.push(`counts starting on day ${c.start_day}`);
  return `${fittedR0Text(c)} fitted to ${c.observed.length} ${periodWord(c.period_days, true)} of reported cases${also.length > 0 ? `, with ${also.join(" and ")} fitted too` : ""}`;
}

/** What a reader needs beside the fitted numbers, most important first. */
export function calibrationNotes(c: CalibrationResult): string[] {
  const notes: string[] = [];
  if (c.error !== null && c.error > POOR_FIT) {
    const options = [!c.fitted.includes("seed") && !c.fitted.includes("start_day") ? "fitting the seed or the start day" : null, !c.fitted.includes("reporting_rate") ? "checking the reporting rate" : null].filter(Boolean);
    notes.push(`The fitted curve is far from the counts (on average ${pct(c.error)} of the mean count away), so this R₀ is not a good description of them${options.length > 0 ? `: consider ${options.join(", or ")}` : ""}.`);
  }
  if (c.at_bound.length > 0) {
    const names = c.at_bound.map((name) => ({ r0: "R₀", reporting_rate: "reporting rate", seed: "seed", start_day: "start day" })[name] ?? name);
    notes.push(`The fitted ${names.join(" and ")} ${names.length > 1 ? "are" : "is"} at the edge of the range searched: the counts do not pin ${names.length > 1 ? "them" : "it"} down with the other settings as they are.`);
  }
  if (!c.converged) notes.push("The search did not settle on one best value, so the fitted numbers may not be the best fit.");
  if (c.start_search_cut) notes.push(`The search for the start day was stopped for time after ${c.start_searches ?? "some"} tries, so day ${c.start_day} may be a few days off.`);
  if (c.interval_note === "skipped") notes.push("No interval: this scenario's measures make each run of the model slow, and the interval needs thousands of runs.");
  if (c.fitted.includes("reporting_rate")) {
    const range = c.reporting_rate_low !== undefined && c.reporting_rate_high !== undefined ? ` (95% interval ${pct(c.reporting_rate_low)} to ${pct(c.reporting_rate_high)})` : "";
    notes.push(`The reporting rate was fitted with the R₀${range}. The counts of one wave say little about it, so read it as weakly determined; a known reporting rate gives a firmer R₀.`);
  }
  if (c.seed_raised_to !== undefined && c.seed !== undefined) {
    notes.push(`The fitted share infected on day 0 (${pct(c.seed)}) is less than one agent, so the run started with one agent (${pct(c.seed_raised_to)}): more agents, or a compartmental run, would start with the fitted share.`);
  }
  if (c.stand_in === "well_mixed") {
    notes.push(`The fit was made on a compartmental model with well-mixed contact at the same R₀, because a fit needs thousands of runs; the run itself is as agents on the scenario's own network at the fitted R₀, so its curve can differ somewhat from the fitted one.${c.lasting_contacts ? " With contacts that last for days a run spreads less than its R₀ says, so expect the run below the counts." : ""}`);
  }
  else if (c.stand_in === "compartmental") notes.push("The fit was made on the scenario as a compartmental model, because a fit needs thousands of runs; the run itself is as agents at the fitted R₀.");
  if (c.r0_low !== undefined) {
    const rough = c.interval_note === "fewer_draws" ? " and is approximate (made with fewer draws, because this scenario's measures make each run of the model slow)" : c.interval_converged === false ? " and is approximate (its sampler had not fully settled)" : "";
    notes.push(`The interval covers the scatter of the counts around this model${rough}. It does not cover doubt about the model itself, the infectious period${c.fitted.includes("reporting_rate") ? "" : ", the reporting rate"} or the other settings.`);
  }
  return notes;
}

/** What the assistant reads after a run: the numbers without the curves, and the notes. */
export function calibrationTold(c: CalibrationResult) {
  const { days: _d, observed, expected: _e, expected_low: _l, expected_high: _h, ...rest } = c;
  void _d; void _e; void _l; void _h;
  return { ...rest, periods: observed.length, summary: calibrationText(c), notes: calibrationNotes(c) };
}
