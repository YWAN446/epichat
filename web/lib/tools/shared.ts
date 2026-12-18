import type { ResolvedField } from "@/lib/data/types";
import { checkParams } from "@/lib/disease/checkParams";
import { detectDisease } from "@/lib/disease/db";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { approxR0, exposedDays, immuneAtStart, weightedCfr, type SimParams } from "@/lib/sim/params";
import type { Scenario, ToolDeps, ToolOutcome } from "./types";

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

/**
 * The disease a scenario's values are read against: the one it was configured with, or, for the conversation's first scenario
 * only, the one the conversation names. A later scenario has the whole conversation behind it, earlier scenarios' diseases
 * included (found in testing, 2026-12-11: a new scenario with no disease named was warned against the earlier disease's
 * literature ranges), so there the text decides nothing; a scenario carried over to another place keeps its disease
 * (carryOverScenario). The conversation is read in the request's language: a word two languages share is read as the page's.
 */
export function scenarioDisease(scenario: Pick<Scenario, "disease" | "seq">, said: Said): string | null {
  return scenario.disease ?? (scenario.seq === 1 ? detectDisease(said.contextText || "", said.texts.locale) : null);
}

/** What the conversation says, and the language of its page. */
export type Said = Pick<ToolDeps, "contextText" | "texts">;

/**
 * What a tool tells the assistant, in English, and what it shows the person, in the page's language: the same notes, written
 * once for each (a payload and a stored run keep the person's; `told` is reused on an English page).
 */
export function inBoth<T>(deps: Pick<ToolDeps, "texts">, write: (t: Catalogue) => T): { told: T; shown: T } {
  const told = write(en);
  return { told, shown: deps.texts.locale === "en" ? told : write(deps.texts) };
}

/** A payload's mark of the language its notes are written in: none for English, as on every payload stored before. */
export function notesLanguage(deps: Pick<ToolDeps, "texts">): { language?: Locale } {
  return deps.texts.locale === "en" ? {} : { language: deps.texts.locale };
}

/** epichat/agent.py _param_warnings, on schema v2, in `t`'s language */
export function paramWarnings(t: Catalogue, scenario: Scenario, params: SimParams, said: Said): string[] {
  const disease = scenarioDisease(scenario, said);
  if (!disease) return [];
  const d = params.disease;
  return checkParams(t, disease, approxR0(params), d.dur_inf.mean_days, d.dur_exp?.mean_days ?? null, {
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
export function seedAboveFirstCount(t: Catalogue, params: SimParams, people: number): string | null {
  const c = params.run.calibration;
  const behind = firstInfections(params);
  if (!c || !c.fit_start || c.cases === null || behind === null) return null;
  const seed = params.disease.seed;
  const seeded = seed.mode === "count" ? seed.value : seed.value * people;
  const made = seeded * Math.min(1, c.period_days / params.disease.dur_inf.mean_days);
  if (Math.round(made) <= Math.max(1, Math.ceil(behind))) return null;
  const count = c.cases.find((v) => v > 0) ?? 0;
  const s = t.notes.seedAbove;
  const inFirst = c.period_days === 1 ? s.inFirst.day : c.period_days === 7 ? s.inFirst.week : s.inFirst.days(c.period_days);
  const first = c.cases[0] > 0 ? "first" : "aboveZero";
  const makes = c.fit_reporting_rate
    ? s.makes.rateFitted[first](Math.round(made), inFirst, count)
    : c.reporting_rate < 1
      ? s.makes.atRate[first](Math.round(made), inFirst, count, Math.round(behind))
      : s.makes.allReported[first](Math.round(made), inFirst, count);
  return t.notes.sentences([s.fitted(Math.round(seeded)), makes, s.setSeed]);
}

/** A share in percent, to two significant figures, in `t`'s language: "0.16%". */
const sharePct = (t: Catalogue, v: number) => t.quantities.units.percentage(Number((v * 100).toPrecision(2)));
const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0);

/** Below this peak (a week's counts, or a longer period's) the counts are too few to say they have come down from it. */
const WAVE_PEAK_MIN = 10;

export type Wave = {
  /** The days of one step the wave is read in: the period, or for shorter periods the periods of a week added up. */
  stepDays: number;
  peak: number;
  /** The counts up to and with the peak's step. */
  toPeak: number;
  /** The last two steps as a share of the peak; null when the counts cover fewer than two steps. */
  late: number | null;
  /** The last two steps average half the peak or less, and the peak is before them. */
  down: boolean;
  /** The climb to the peak from the last step before it that was a quarter of it or less (two doublings): that step's count and the days from it to the peak; null when the counts hold no such climb. */
  rise: { from: number; days: number } | null;
};

/**
 * Where a series of counts stands in its wave. Periods shorter than a week are added up to weeks first, counted back from the
 * last one, so that daily counts with none reported at the weekend are not read as a fall (review, 2026-12-12); with fewer
 * than four steps nothing is said of the shape. Liberia's weeks of 2014 end at 301 and 240 after a peak of 410 (66%): not down;
 * Consett's measles of 1948 and Niamey's of 2003-04 end at 0 and at 110 after 75 and 1,996: down.
 */
export function waveOf(counts: number[], periodDays: number): Wave {
  const per = Math.max(1, Math.ceil(7 / periodDays));
  const lead = counts.length % per;
  const steps: number[] = [];
  for (let i = lead; i < counts.length; i += per) steps.push(total(counts.slice(i, i + per)));
  const peak = Math.max(0, ...steps);
  const at = steps.indexOf(peak);
  const shaped = steps.length >= 4 && peak > 0;
  const late = steps.length >= 2 && peak > 0 ? (steps[steps.length - 1] + steps[steps.length - 2]) / 2 / peak : null;
  let low = -1;
  for (let i = at - 1; i >= 0 && low < 0; i -= 1) if (steps[i] <= peak / 4) low = i;
  return {
    stepDays: per * periodDays, peak, toPeak: total(counts.slice(0, lead)) + total(steps.slice(0, at + 1)), late,
    down: shaped && late !== null && at < steps.length - 2 && late <= 0.5,
    rise: shaped && low >= 0 ? { from: steps[low], days: (at - low) * per * periodDays } : null,
  };
}

/** Counts that turn with less than this share of the susceptible people infected can be warned about: the R at the start that turns there is about 1.1 (above it, the share at the peak says less exactly what that R is). */
export const TURN_SHARE = 0.1;

/**
 * The warning for case counts that rise and come down with nothing in the scenario that could turn them, or null. The model
 * changes nothing during a run without an intervention, so its outbreak turns only when susceptible people run short: at its
 * peak about 1 - 1/R of them have been infected, R being the R at the start. Counts that turn with a small share infected
 * then ask for an R barely above 1, and such an outbreak grows slowly: its doubling time is at least ln 2 times the time
 * between infections over R - 1 (the growth rate is at most (R - 1) over that time; the time is taken at its shortest, half
 * the infectious period after the latent one, or after none where the latent period transmits). The warning is given only
 * when the counts themselves went up fourfold in less than that one doubling, so a slow wave the model makes itself gets none
 * (review, 2026-12-12: an R0 of 1.1 with 9.3% infected by the peak is fitted to within 0.1%), nor do counts that only fall.
 * Test on real counts (2026-12-12): measles in Consett (209 cases by the peak in a town of 38,000, 0.55%) and in Niamey (5,175
 * of 750,000, 0.69%), with nobody immune and every infection reported, each took two minutes to return a fit 320% and 123% of
 * the mean count away. Not said when the reporting rate is fitted (the fit can then make the outbreak large enough to turn),
 * with an intervention that acts within the counts, or for deaths alone.
 */
export function turnWithoutCause(t: Catalogue, params: SimParams, people: number): string | null {
  const c = params.run.calibration;
  if (!c || c.cases === null || c.fit_reporting_rate) return null;
  // a measure that starts after the counts end cannot have turned them; with the start day fitted, where they end is not known
  const end = c.start_day + c.cases.length * c.period_days;
  if (params.interventions.some((i) => c.fit_start || ((i as { start_day?: number | null }).start_day ?? 0) <= end)) return null;
  const wave = waveOf(c.cases, c.period_days);
  if (!wave.down || wave.peak < WAVE_PEAK_MIN || wave.rise === null) return null;
  const open = Math.max(0, 1 - immuneAtStart(params));      // the people who start susceptible, as a headcount
  const infected = wave.toPeak / c.reporting_rate;
  const share = infected / (people * open);
  if (!(share < TURN_SHARE)) return null;
  const d = params.disease;
  const between = (d.rel_trans_exposed > 0 ? 0 : exposedDays(d)) + d.dur_inf.mean_days / 2;       // the shortest the time between infections can be
  const r = 1 / (1 - share);
  const doubling = (Math.LN2 * between) / (r - 1);
  if (!(wave.rise.days < doubling)) return null;
  const w = t.notes.turn;
  const atRate = c.reporting_rate < 1;
  const rise = w.rise[atRate ? "atRate" : "allReported"];
  const inPercent = sharePct(t, share);
  const { from, days } = wave.rise;
  // the step the wave is read in: a week, a longer period, or shorter periods added up to it
  const climb = wave.stepDays === 7
    ? w.climb.week(from, wave.peak, days)
    : wave.stepDays === c.period_days
      ? w.climb.perDays(from, wave.peak, wave.stepDays, days)
      : w.climb.addedUp(from, wave.peak, wave.stepDays, wave.stepDays / c.period_days, days);
  return t.notes.sentences([
    open < 0.999 ? rise.someImmune(Math.round(infected), inPercent, Math.round(people * open)) : rise.noneImmune(Math.round(infected), inPercent, Math.round(people)),
    w.turnsDown(inPercent, r.toFixed(2), Math.round(doubling)),
    climb,
    w.missing[atRate ? "atRate" : "allReported"],
    w.riseAlone,
  ]);
}

/**
 * The warning for a fitted reporting rate that the counts cannot tell, or null: counts that do not end well below their
 * peak, fitted with the seed or the start day too. While an outbreak still grows, a large one reported at a low rate and a
 * small one reported at a high rate give the same counts once the seed or the start day is free to match, so the rate is
 * read only from where the curve bends. Test on real counts (2026-12-12): Liberia's Ebola weeks of 2014, still near their
 * peak, gave a fitted rate of 0.1%, the lowest searched, with 88% of the country infected. Not said beside deaths, which
 * set the size of the outbreak through the share of infections that die, nor with the seed and the start day both given,
 * where the height of the counts tells the rate.
 */
export function rateNotInCounts(t: Catalogue, params: SimParams): string | null {
  const c = params.run.calibration;
  if (!c || c.cases === null || !c.fit_reporting_rate || c.deaths !== null || !(c.fit_seed || c.fit_start)) return null;
  const wave = waveOf(c.cases, c.period_days);
  if (wave.down) return null;
  const w = t.notes.rate;
  // shorter periods are added up to weeks, or to spans of their own days: how the counts end is said in those steps
  const summed = wave.stepDays !== c.period_days;
  const weeks = wave.stepDays === 7;
  const end = wave.late === null
    ? (summed ? (weeks ? w.end.underTwoWeeks : w.end.underTwoSpans(wave.stepDays)) : w.end.underTwo)
    : summed
      ? (weeks ? w.end.lastTwoWeeks(sharePct(t, wave.late)) : w.end.lastTwoSpans(wave.stepDays, sharePct(t, wave.late)))
      : w.end.lastTwo(sharePct(t, wave.late));
  return t.notes.sentences([end, w.matched[c.fit_seed ? "seed" : "start"], w.anywhere, w.giveRate]);
}

/** The warnings a calibration's counts and settings call for before its fit, for configure_simulation and again with the run (the population can be fetched after the last configure call). */
export function calibrationWarnings(t: Catalogue, params: SimParams, people: number): string[] {
  return [seedAboveFirstCount(t, params, people), turnWithoutCause(t, params, people), rateNotInCounts(t, params)].filter((w): w is string => w !== null);
}

/** Notes about how a run is read, beside the literature warnings (spec 8.6: deaths are disease deaths only). */
export function runNotes(t: Catalogue, params: SimParams): string[] {
  return params.demographics.use_demographics ? [t.notes.diseaseDeathsOnly] : [];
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
