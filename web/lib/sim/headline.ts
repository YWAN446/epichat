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
  return s ? { ...stats, peak_day: s.peak_day.mean, peak_infections: s.peak_infections.mean, total_infected: s.total_infected.mean, total_deaths: s.total_deaths.mean } : stats;
}

export type HeadlineCell = { label: string; value: string; range: string | null };
export type Headline = { replicates: number | null; cells: HeadlineCell[] };

const range = (s: Spread, text: (x: number) => string): string | null => (s.min === s.max ? null : `${text(s.min)} to ${text(s.max)}`);

/**
 * Peak day, peak infections, attack rate and deaths as text. `fallback` is the per-replicate stats and population of a run stored
 * before the summary was (its payload keeps them).
 */
export function headline(stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }): Headline {
  const base = baseHeadline(stats, attackRatePct, fallback);
  if (stats.peak_hospital === undefined) return base;
  // a library disease with a severity chain: the peaks in hospital and in intensive care (with replicates, the shown run's)
  const severity: HeadlineCell[] = [
    { label: "Peak in hospital", value: commaInt(stats.peak_hospital), range: stats.peak_hospital_day !== undefined ? `day ${stats.peak_hospital_day}` : null },
    { label: "Peak in intensive care", value: commaInt(stats.peak_icu ?? 0), range: stats.peak_icu_day !== undefined ? `day ${stats.peak_icu_day}` : null },
  ];
  return { ...base, cells: [...base.cells, ...severity] };
}

function baseHeadline(stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }): Headline {
  const s = stats.replicate_summary ?? (fallback ? summarizeReplicates(fallback.stats, fallback.population) : null);
  if (!s) {
    return {
      replicates: null,
      cells: [
        { label: "Peak day", value: `Day ${stats.peak_day}`, range: null },
        { label: "Peak infections", value: commaInt(stats.peak_infections), range: null },
        { label: "Attack rate", value: `${attackRatePct.toFixed(1)}%`, range: null },
        { label: "Disease deaths", value: commaInt(stats.total_deaths ?? 0), range: null },
      ],
    };
  }
  const pct = (x: number) => `${x.toFixed(1)}%`;
  return {
    replicates: s.n,
    cells: [
      { label: "Peak day", value: `Day ${s.peak_day.mean}`, range: range(s.peak_day, String) },
      { label: "Peak infections", value: commaInt(s.peak_infections.mean), range: range(s.peak_infections, commaInt) },
      { label: "Attack rate", value: pct(s.attack_rate_pct.mean), range: range(s.attack_rate_pct, pct) },
      { label: "Disease deaths", value: commaInt(s.total_deaths.mean), range: range(s.total_deaths, commaInt) },
    ],
  };
}

export const replicateNote = (n: number): string => `Mean of ${n} replicates, with the lowest and highest. The chart draws the middle replicate.`;
