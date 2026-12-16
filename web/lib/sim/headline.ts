/**
 * A run's headline numbers (owner's test, 2026-12-04): for a run with replicates, the mean over the replicates with the lowest
 * and highest, not the one replicate the chart draws. The summary is stored inside the run's stats, so the Dashboard, the
 * assistant, the comparison and the report all read the same numbers.
 */
import type { Posterior, ReplicateSummary, SimStats, Spread } from "./client";
import { commaInt } from "./pyformat";

const spread = (values: number[], digits = 0): Spread => {
  const round = (x: number) => Number(x.toFixed(digits));
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 === 1 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { mean: round(values.reduce((sum, v) => sum + v, 0) / values.length), median: round(median), min: round(Math.min(...values)), max: round(Math.max(...values)) };
};

/** The middle value of a spread: the median, or the mean of a summary stored before the median was (2026-12-07). */
export const middle = (s: Spread): number => s.median ?? s.mean;

/**
 * The medians and ranges over a run's replicates that took off, counts in people, with how many died out early (run audit,
 * 2026-12-07: a mean over die-outs and take-offs is a number no run has); over all of them when every one died out. Null for
 * fewer than two replicates.
 */
export function summarizeReplicates(all: SimStats[] | undefined, population: number): ReplicateSummary | null {
  if (!all || all.length < 2) return null;
  const tookOff = all.filter((s) => !s.died_out);
  const stats = tookOff.length > 0 ? tookOff : all;
  const of = (key: "peak_day" | "peak_infections" | "total_infected" | "total_deaths") => stats.map((s) => s[key] ?? 0);
  return {
    n: all.length,
    died_out: all.length - tookOff.length,
    peak_day: spread(of("peak_day")),
    peak_infections: spread(of("peak_infections")),
    total_infected: spread(of("total_infected")),
    total_deaths: spread(of("total_deaths")),
    attack_rate_pct: spread(of("total_infected").map((v) => (population > 0 ? (v / population) * 100 : 0)), 1),
  };
}

/** The stats with the headline counts replaced by the replicates' means, when the run has a summary: what the assistant and the comparison read. */
export function headlineStats(stats: SimStats): SimStats {
  const s = stats.replicate_summary;
  if (!s) return stats;
  // (peak_infectious is the shown replicate's alone: not beside the means)
  const { peak_infectious: _shown, ...rest } = stats;
  void _shown;
  return { ...rest, peak_day: middle(s.peak_day), peak_infections: middle(s.peak_infections), total_infected: middle(s.total_infected), total_deaths: middle(s.total_deaths) };
}

export type HeadlineId = "peak_day" | "peak_infected" | "attack_rate" | "infections_per_person" | "deaths" | "peak_hospital" | "peak_icu";
export type HeadlineCell = { id: HeadlineId; label: string; value: string; range: string | null };
export type Headline = { replicates: number | null; /** What the numbers of a run with replicates are, or what the ranges of a fitted compartmental run are. */ note?: string; cells: HeadlineCell[] };

/** What was fitted, in words: "R0", "R0 and the initial infections". */
const fittedWords = (of: string[]): string => (of.includes("seed") ? "R0 and the initial infections" : "R0");
/** The fitted values every run of the band has as found: "the fitted start day", "the fitted delay of the reported deaths". */
const heldWords = (held: string[] | undefined): string => {
  const names = [held?.includes("start_day") ? "start day" : null, held?.includes("death_delay") ? "delay of the reported deaths" : null].filter((n): n is string => n !== null);
  return names.length > 0 ? `the fitted ${names.join(" and ")} too` : "";
};
/** Under the tiles of a compartmental run fitted to counts: what its ranges and its band are, and what they leave out. */
export const posteriorNote = (p: Posterior): string =>
  `The ranges and the chart's band hold ${p.level}% of ${p.n} runs at values of ${fittedWords(p.of)} the fit allows${p.approximate ? " (approximate: the fit's sampler had not settled)" : ""}. Every other value is held fixed${heldWords(p.held) ? `, ${heldWords(p.held)}` : ""}, so the real uncertainty is wider.`;
/** The same for a report's note, which names the run: "the brackets and the shaded band hold 95% of 200 runs at values of R0 the fit to the counts allows…". */
export const posteriorBrackets = (p: Posterior): string =>
  `the brackets and the shaded band hold ${p.level}% of ${p.n} runs at values of ${fittedWords(p.of)} the fit to the counts allows${p.approximate ? " (approximate: the fit's sampler had not settled)" : ""}, every other value held fixed${heldWords(p.held) ? ` (${heldWords(p.held)})` : ""}, so the real uncertainty is wider`;

const range = (s: Spread, text: (x: number) => string): string | null => (s.min === s.max ? null : `${text(s.min)} to ${text(s.max)}`);

/**
 * Peak day, the most people infected at once, attack rate (infections per person where people can be infected again) and deaths as text. `fallback` is the per-replicate stats and population of a run stored
 * before the summary was (its payload keeps them).
 */
export function headline(stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }, peoplePerAgent?: number, unfinished: Unfinished = false): Headline {
  const whole = coarse(baseHeadline(stats, attackRatePct, fallback), stats, peoplePerAgent);
  // the run ended before the epidemic did (the "unfinished" check): the totals and the peak are of the run so far
  // (the peak only while infections were still rising at the end: after it, the peak shown is the peak)
  const marked = unfinished === "rising" ? SO_FAR : SO_FAR.filter((id) => id !== "peak_day" && id !== "peak_infected");
  const base = unfinished ? { ...whole, cells: whole.cells.map((cell) => (marked.includes(cell.id) ? { ...cell, label: `${cell.label} so far` } : cell)) } : whole;
  if (stats.peak_hospital === undefined) return base;
  // a library disease with a severity chain: the peaks in hospital and in intensive care (with replicates, the shown run's)
  const severity: HeadlineCell[] = [
    { id: "peak_hospital", label: "Peak in hospital", value: commaInt(stats.peak_hospital), range: stats.peak_hospital_day !== undefined ? `day ${stats.peak_hospital_day}` : null },
    { id: "peak_icu", label: "Peak in intensive care", value: commaInt(stats.peak_icu ?? 0), range: stats.peak_icu_day !== undefined ? `day ${stats.peak_icu_day}` : null },
  ];
  return { ...base, cells: [...base.cells, ...severity] };
}

const SO_FAR: HeadlineId[] = ["peak_day", "peak_infected", "attack_rate", "infections_per_person", "deaths"];
/** "The run ended before the epidemic did": the tiles' note for a run the unfinished check fired on. */
export const UNFINISHED_NOTE = "The run ended before the epidemic did: these are the numbers so far, not the final ones.";
/** Whether the unfinished check fired, and how: infections still rising at the end (the peak is not in yet), or a tail after the peak. */
export type Unfinished = false | "rising" | "tail";
export function isUnfinished(diagnostics: { id: string; evidence?: Record<string, unknown> }[] | undefined): Unfinished {
  const d = (diagnostics ?? []).find((x) => x.id === "unfinished");
  return d ? (d.evidence?.still_rising ? "rising" : "tail") : false;
}

/** The tile for total infections over the starting population where that is not a share of people (stats.repeat_infections). */
export const INFECTIONS_LABEL = "Infections per person";
/** Counts under this many agents are marked as coarse on a run as agents. */
export const COARSE_AGENTS = 20;

/** People per agent as text: whole above 10, one decimal below. */
export const perAgentText = (peoplePerAgent: number): string => (peoplePerAgent >= 10 ? commaInt(Math.round(peoplePerAgent)) : String(Number(peoplePerAgent.toFixed(1))));

/** " 1 agent = 5,900 people, so counts move in steps of 5,900." for a run as agents that stands for more people than it has agents. */
export function runScale(solver: string | undefined, peoplePerAgent: number): string {
  if (solver === "ode" || !(peoplePerAgent > 1)) return "";
  const each = perAgentText(peoplePerAgent);
  return `1 agent = ${each} people, so counts move in steps of ${each}.`;
}

/** A run as agents counts in steps of the people each agent stands for: a count of under 20 agents says so (run audit, 2026-12-07). */
function coarse(base: Headline, stats: SimStats, peoplePerAgent?: number): Headline {
  if (!peoplePerAgent || peoplePerAgent <= 1 || stats.solver === "ode" || base.replicates !== null) return base;
  const counts: Record<string, number | undefined> = { "Peak infected": stats.peak_infections, "Disease deaths": stats.total_deaths, "Peak in hospital": stats.peak_hospital, "Peak in intensive care": stats.peak_icu };
  return {
    ...base,
    cells: base.cells.map((cell) => {
      const count = counts[cell.label];
      return count !== undefined && count / peoplePerAgent < COARSE_AGENTS ? { ...cell, range: [cell.range, `in steps of ${perAgentText(peoplePerAgent)}`].filter(Boolean).join(", ") } : cell;
    }),
  };
}

function baseHeadline(stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }): Headline {
  const s = stats.replicate_summary ?? (fallback ? summarizeReplicates(fallback.stats, fallback.population) : null);
  // people infected more than once, or born into the run: infections over the starting population, as a number per person
  const perPerson = (x: number) => (x / 100).toFixed(2);
  if (!s) {
    // a compartmental run fitted to counts: the range of each number over the fit's posterior (2026-12-09)
    const p = stats.posterior;
    const between = (pair: [number, number] | undefined, text: (x: number) => string): string | null => (pair && text(pair[0]) !== text(pair[1]) ? `${text(pair[0])} to ${text(pair[1])}` : null);
    // the attack rate of each end, over the people of the run when they are given (exact), else on the run's own ratio (which
    // carries the rounding of the attack rate: a tenth of a point at most where the attack rate is not tiny)
    const people = fallback?.population ?? 0;
    const share = (total: number) => (people > 0 ? (total / people) * 100 : stats.total_infected > 0 ? (attackRatePct * total) / stats.total_infected : 0);
    return {
      replicates: null,
      ...(p ? { note: posteriorNote(p) } : {}),
      cells: [
        { id: "peak_day", label: "Peak day", value: `Day ${stats.peak_day}`, range: between(p?.peak_day, String) },
        { id: "peak_infected", label: "Peak infected", value: commaInt(stats.peak_infections), range: between(p?.peak_infections, commaInt) },
        stats.repeat_infections
          ? { id: "infections_per_person", label: INFECTIONS_LABEL, value: perPerson(attackRatePct), range: between(p?.total_infected, (x) => perPerson(share(x))) }
          : { id: "attack_rate", label: "Attack rate", value: `${attackRatePct.toFixed(1)}%`, range: between(p?.total_infected, (x) => `${share(x).toFixed(1)}%`) },
        { id: "deaths", label: "Disease deaths", value: commaInt(stats.total_deaths ?? 0), range: between(p?.total_deaths, commaInt) },
      ],
    };
  }
  const pct = stats.repeat_infections ? perPerson : (x: number) => `${x.toFixed(1)}%`;
  return {
    replicates: s.n,
    note: replicateNote(s),
    cells: [
      { id: "peak_day", label: "Peak day", value: `Day ${middle(s.peak_day)}`, range: range(s.peak_day, String) },
      { id: "peak_infected", label: "Peak infected", value: commaInt(middle(s.peak_infections)), range: range(s.peak_infections, commaInt) },
      { id: stats.repeat_infections ? "infections_per_person" : "attack_rate", label: stats.repeat_infections ? INFECTIONS_LABEL : "Attack rate", value: pct(middle(s.attack_rate_pct)), range: range(s.attack_rate_pct, pct) },
      { id: "deaths", label: "Disease deaths", value: commaInt(middle(s.total_deaths)), range: range(s.total_deaths, commaInt) },
    ],
  };
}

/** The replicates a run's band is drawn over: those that took off (all of them when every one died out), or null without replicates. */
export function bandRuns(replicates: { n: number; stats?: SimStats[] } | undefined): number | undefined {
  if (!replicates) return undefined;
  const died = (replicates.stats ?? []).filter((s) => s.died_out).length;
  return died > 0 && died < replicates.n ? replicates.n - died : replicates.n;
}

/** What a run with replicates shows: the median of those that took off and how many died out; the mean for a summary stored before 2026-12-07. */
export function replicateNote(s: ReplicateSummary | number): string {
  if (typeof s === "number") return `Mean of ${s} replicates, with the lowest and highest. The chart draws the middle replicate.`;
  if (s.peak_day.median === undefined) return replicateNote(s.n);
  const died = s.died_out ?? 0;
  if (died === 0) return `Median of ${s.n} replicates, with the lowest and highest. The chart draws the middle replicate.`;
  if (died === s.n) return `All ${s.n} replicates died out early: the numbers are their median, with the lowest and highest.`;
  if (s.n - died === 1) return `${died} of ${s.n} replicates died out early. The numbers and the chart are of the one that took off.`;
  return `${died} of ${s.n} replicates died out early. The numbers are the median of the ${s.n - died} that took off, with the lowest and highest, and the chart draws the middle one of them.`;
}
