/**
 * A run's headline numbers (owner's test, 2026-12-04): for a run with replicates, the mean over the replicates with the lowest
 * and highest, not the one replicate the chart draws. The summary is stored inside the run's stats, so the Dashboard, the
 * assistant, the comparison and the report all read the same numbers.
 */
import type { ReplicateSummary, SimStats, Spread } from "./client";
import { commaInt } from "./pyformat";

const spread = (values: number[], digits = 0): Spread => {
  const round = (x: number) => Number(x.toFixed(digits));
  return { mean: round(values.reduce((sum, v) => sum + v, 0) / values.length), min: round(Math.min(...values)), max: round(Math.max(...values)) };
};

/** The means and ranges over a run's replicates, counts in people; null for fewer than two. */
export function summarizeReplicates(stats: SimStats[] | undefined, population: number): ReplicateSummary | null {
  if (!stats || stats.length < 2) return null;
  const of = (key: "peak_day" | "peak_infections" | "total_infected" | "total_deaths") => stats.map((s) => s[key] ?? 0);
  return {
    n: stats.length,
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
  return { ...rest, peak_day: s.peak_day.mean, peak_infections: s.peak_infections.mean, total_infected: s.total_infected.mean, total_deaths: s.total_deaths.mean };
}

export type HeadlineCell = { label: string; value: string; range: string | null };
export type Headline = { replicates: number | null; cells: HeadlineCell[] };

const range = (s: Spread, text: (x: number) => string): string | null => (s.min === s.max ? null : `${text(s.min)} to ${text(s.max)}`);

/**
 * Peak day, the most people infected at once, attack rate (infections per person where people can be infected again) and deaths as text. `fallback` is the per-replicate stats and population of a run stored
 * before the summary was (its payload keeps them).
 */
export function headline(stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }, peoplePerAgent?: number, unfinished: Unfinished = false): Headline {
  const whole = coarse(baseHeadline(stats, attackRatePct, fallback), stats, peoplePerAgent);
  // the run ended before the epidemic did (the "unfinished" check): the totals and the peak are of the run so far
  // (the peak only while infections were still rising at the end: after it, the peak shown is the peak)
  const marked = unfinished === "rising" ? SO_FAR : SO_FAR.filter((label) => !label.startsWith("Peak"));
  const base = unfinished ? { ...whole, cells: whole.cells.map((cell) => (marked.includes(cell.label) ? { ...cell, label: `${cell.label} so far` } : cell)) } : whole;
  if (stats.peak_hospital === undefined) return base;
  // a library disease with a severity chain: the peaks in hospital and in intensive care (with replicates, the shown run's)
  const severity: HeadlineCell[] = [
    { label: "Peak in hospital", value: commaInt(stats.peak_hospital), range: stats.peak_hospital_day !== undefined ? `day ${stats.peak_hospital_day}` : null },
    { label: "Peak in intensive care", value: commaInt(stats.peak_icu ?? 0), range: stats.peak_icu_day !== undefined ? `day ${stats.peak_icu_day}` : null },
  ];
  return { ...base, cells: [...base.cells, ...severity] };
}

const SO_FAR = ["Peak day", "Peak infected", "Attack rate", "Infections per person", "Disease deaths"];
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
    return {
      replicates: null,
      cells: [
        { label: "Peak day", value: `Day ${stats.peak_day}`, range: null },
        { label: "Peak infected", value: commaInt(stats.peak_infections), range: null },
        stats.repeat_infections ? { label: INFECTIONS_LABEL, value: perPerson(attackRatePct), range: null } : { label: "Attack rate", value: `${attackRatePct.toFixed(1)}%`, range: null },
        { label: "Disease deaths", value: commaInt(stats.total_deaths ?? 0), range: null },
      ],
    };
  }
  const pct = stats.repeat_infections ? perPerson : (x: number) => `${x.toFixed(1)}%`;
  return {
    replicates: s.n,
    cells: [
      { label: "Peak day", value: `Day ${s.peak_day.mean}`, range: range(s.peak_day, String) },
      { label: "Peak infected", value: commaInt(s.peak_infections.mean), range: range(s.peak_infections, commaInt) },
      { label: stats.repeat_infections ? INFECTIONS_LABEL : "Attack rate", value: pct(s.attack_rate_pct.mean), range: range(s.attack_rate_pct, pct) },
      { label: "Disease deaths", value: commaInt(s.total_deaths.mean), range: range(s.total_deaths, commaInt) },
    ],
  };
}

export const replicateNote = (n: number): string => `Mean of ${n} replicates, with the lowest and highest. The chart draws the middle replicate.`;
