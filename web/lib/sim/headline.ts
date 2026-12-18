/**
 * A run's headline numbers (owner's test, 2026-12-04): for a run with replicates, the mean over the replicates with the lowest
 * and highest, not the one replicate the chart draws. The summary is stored inside the run's stats, so the Dashboard, the
 * assistant, the comparison and the report all read the same numbers.
 */
import type { Catalogue } from "@/lib/i18n/catalogue/en";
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

type PosteriorWords = Catalogue["results"]["posterior"]["note"];
/** The sentence of a fit's band, by what it varied, whether its sampler settled and what it kept as found. */
function posteriorWith(t: Catalogue, words: PosteriorWords, p: Posterior): string {
  const of = p.of.includes("seed") ? t.results.posterior.of.r0AndSeed : t.results.posterior.of.r0;
  const start = p.held?.includes("start_day") ?? false;
  const delay = p.held?.includes("death_delay") ?? false;
  const held = start && delay ? t.results.posterior.held.both : start ? t.results.posterior.held.start_day : delay ? t.results.posterior.held.death_delay : null;
  if (held === null) return p.approximate ? words.approximate(p.level, p.n, of) : words.plain(p.level, p.n, of);
  return p.approximate ? words.approximateHeld(p.level, p.n, of, held) : words.held(p.level, p.n, of, held);
}
/** Under the tiles of a compartmental run fitted to counts: what its ranges and its band are, and what they leave out. */
export const posteriorNote = (t: Catalogue, p: Posterior): string => posteriorWith(t, t.results.posterior.note, p);
/** The same for a report's note, which names the run: "the brackets and the shaded band hold 95% of 200 runs at values of R0 the fit to the counts allows…". */
export const posteriorBrackets = (t: Catalogue, p: Posterior): string => posteriorWith(t, t.results.posterior.brackets, p);

const range = (t: Catalogue, s: Spread, text: (x: number) => string): string | null => (s.min === s.max ? null : t.results.range(text(s.min), text(s.max)));

/**
 * Peak day, the most people infected at once, attack rate (infections per person where people can be infected again) and deaths as text. `fallback` is the per-replicate stats and population of a run stored
 * before the summary was (its payload keeps them).
 */
export function headline(t: Catalogue, stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }, peoplePerAgent?: number, unfinished: Unfinished = false): Headline {
  const whole = coarse(t, baseHeadline(t, stats, attackRatePct, fallback), stats, peoplePerAgent);
  // the run ended before the epidemic did (the "unfinished" check): the totals and the peak are of the run so far
  // (the peak only while infections were still rising at the end: after it, the peak shown is the peak)
  const marked = cellsSoFar(unfinished);
  const base = unfinished ? { ...whole, cells: whole.cells.map((cell) => (marked.includes(cell.id) ? { ...cell, label: t.results.tiles[cell.id].soFar } : cell)) } : whole;
  if (stats.peak_hospital === undefined) return base;
  // a library disease with a severity chain: the peaks in hospital and in intensive care (with replicates, the shown run's)
  const severity: HeadlineCell[] = [
    { id: "peak_hospital", label: t.results.tiles.peak_hospital.label, value: commaInt(stats.peak_hospital), range: stats.peak_hospital_day !== undefined ? t.results.onDay(stats.peak_hospital_day) : null },
    { id: "peak_icu", label: t.results.tiles.peak_icu.label, value: commaInt(stats.peak_icu ?? 0), range: stats.peak_icu_day !== undefined ? t.results.onDay(stats.peak_icu_day) : null },
  ];
  return { ...base, cells: [...base.cells, ...severity] };
}

const SO_FAR: HeadlineId[] = ["peak_day", "peak_infected", "attack_rate", "infections_per_person", "deaths"];
/** Whether the unfinished check fired, and how: infections still rising at the end (the peak is not in yet), or a tail after the peak. */
export type Unfinished = false | "rising" | "tail";
export function isUnfinished(diagnostics: { id: string; evidence?: Record<string, unknown> }[] | undefined): Unfinished {
  const d = (diagnostics ?? []).find((x) => x.id === "unfinished");
  return d ? (d.evidence?.still_rising ? "rising" : "tail") : false;
}
const cellsSoFar = (unfinished: Unfinished): HeadlineId[] => (unfinished === "rising" ? SO_FAR : unfinished ? SO_FAR.filter((id) => id !== "peak_day" && id !== "peak_infected") : []);
/**
 * The cells not final on a run that ended before its epidemic did: the totals, and the peak while infections were still
 * rising at the end. One rule for the Dashboard's tiles (headline) and the report's table (lib/report/compose.ts).
 */
export const soFarCells = (diagnostics: { id: string; evidence?: Record<string, unknown> }[] | undefined): HeadlineId[] => cellsSoFar(isUnfinished(diagnostics));

/** Counts under this many agents are marked as coarse on a run as agents. */
export const COARSE_AGENTS = 20;

/** People per agent as it is shown: whole above 10, one decimal below. */
const perAgent = (peoplePerAgent: number): number => (peoplePerAgent >= 10 ? Math.round(peoplePerAgent) : Number(peoplePerAgent.toFixed(1)));

/** "1 agent = 5,900 people, so counts move in steps of 5,900." for a run as agents that stands for more people than it has agents. */
export function runScale(t: Catalogue, solver: string | undefined, peoplePerAgent: number): string {
  if (solver === "ode" || !(peoplePerAgent > 1)) return "";
  return t.results.scale(perAgent(peoplePerAgent));
}

/** A run as agents counts in steps of the people each agent stands for: a count of under 20 agents says so (run audit, 2026-12-07). */
function coarse(t: Catalogue, base: Headline, stats: SimStats, peoplePerAgent?: number): Headline {
  if (!peoplePerAgent || peoplePerAgent <= 1 || stats.solver === "ode" || base.replicates !== null) return base;
  const counts: Partial<Record<HeadlineId, number | undefined>> = { peak_infected: stats.peak_infections, deaths: stats.total_deaths, peak_hospital: stats.peak_hospital, peak_icu: stats.peak_icu };
  return {
    ...base,
    cells: base.cells.map((cell) => {
      const count = counts[cell.id];
      return count !== undefined && count / peoplePerAgent < COARSE_AGENTS ? { ...cell, range: t.quantities.phrases([cell.range, t.results.steps(perAgent(peoplePerAgent))].filter((part): part is string => Boolean(part))) } : cell;
    }),
  };
}

function baseHeadline(t: Catalogue, stats: SimStats, attackRatePct: number, fallback?: { stats?: SimStats[]; population: number }): Headline {
  const s = stats.replicate_summary ?? (fallback ? summarizeReplicates(fallback.stats, fallback.population) : null);
  // people infected more than once, or born into the run: infections over the starting population, as a number per person
  const perPerson = (x: number) => (x / 100).toFixed(2);
  const percent = (x: number) => t.charts.byAge.share(x.toFixed(1));
  const tiles = t.results.tiles;
  if (!s) {
    // a compartmental run fitted to counts: the range of each number over the fit's posterior (2026-12-09)
    const p = stats.posterior;
    const between = (pair: [number, number] | undefined, text: (x: number) => string): string | null => (pair && text(pair[0]) !== text(pair[1]) ? t.results.range(text(pair[0]), text(pair[1])) : null);
    // the attack rate of each end, over the people of the run when they are given (exact), else on the run's own ratio (which
    // carries the rounding of the attack rate: a tenth of a point at most where the attack rate is not tiny)
    const people = fallback?.population ?? 0;
    const share = (total: number) => (people > 0 ? (total / people) * 100 : stats.total_infected > 0 ? (attackRatePct * total) / stats.total_infected : 0);
    return {
      replicates: null,
      ...(p ? { note: posteriorNote(t, p) } : {}),
      cells: [
        { id: "peak_day", label: tiles.peak_day.label, value: t.charts.day(stats.peak_day), range: between(p?.peak_day, String) },
        { id: "peak_infected", label: tiles.peak_infected.label, value: commaInt(stats.peak_infections), range: between(p?.peak_infections, commaInt) },
        stats.repeat_infections
          ? { id: "infections_per_person", label: tiles.infections_per_person.label, value: perPerson(attackRatePct), range: between(p?.total_infected, (x) => perPerson(share(x))) }
          : { id: "attack_rate", label: tiles.attack_rate.label, value: percent(attackRatePct), range: between(p?.total_infected, (x) => percent(share(x))) },
        { id: "deaths", label: tiles.deaths.label, value: commaInt(stats.total_deaths ?? 0), range: between(p?.total_deaths, commaInt) },
      ],
    };
  }
  const pct = stats.repeat_infections ? perPerson : percent;
  const shareId = stats.repeat_infections ? "infections_per_person" : "attack_rate";
  return {
    replicates: s.n,
    note: replicateNote(t, s),
    cells: [
      { id: "peak_day", label: tiles.peak_day.label, value: t.charts.day(middle(s.peak_day)), range: range(t, s.peak_day, String) },
      { id: "peak_infected", label: tiles.peak_infected.label, value: commaInt(middle(s.peak_infections)), range: range(t, s.peak_infections, commaInt) },
      { id: shareId, label: tiles[shareId].label, value: pct(middle(s.attack_rate_pct)), range: range(t, s.attack_rate_pct, pct) },
      { id: "deaths", label: tiles.deaths.label, value: commaInt(middle(s.total_deaths)), range: range(t, s.total_deaths, commaInt) },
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
export function replicateNote(t: Catalogue, s: ReplicateSummary | number): string {
  const words = t.results.replicates;
  if (typeof s === "number") return words.mean(s);
  if (s.peak_day.median === undefined) return replicateNote(t, s.n);
  const died = s.died_out ?? 0;
  if (died === 0) return words.median(s.n);
  if (died === s.n) return words.allDiedOut(s.n);
  if (s.n - died === 1) return words.oneTookOff(died, s.n);
  return words.someDiedOut(died, s.n, s.n - died);
}
