/** Pure chart math for the SVG epidemic curves (workspace spec, section 9). */
import type { CHART_VIEWS } from "@/lib/enums";

export type ChartView = (typeof CHART_VIEWS)[number];
export type Series = Record<string, number[]>;
export type Line = { key: string; label: string; color: string; values: number[] };
type LineSpec = { key: string; label: string; color: string; alt?: string };
export type Point = { x: number; y: number };

const ACCENT = "var(--color-accent)";
const INK = "var(--color-ink)";
const LINES: Record<ChartView, LineSpec[]> = {
  // everyone carrying the infection (exposed, infectious, in hospital): Starsim's `infected`; a run stored before 2026-12-07 has the infectious under this key
  infected: [{ key: "n_infected", alt: "n_infectious", label: "Currently infected", color: ACCENT }],
  compartments: [
    { key: "n_susceptible", label: "Susceptible", color: "var(--color-ink-soft)" },
    { key: "n_exposed", label: "Exposed", color: "var(--color-warn)" },
    { key: "n_infectious", alt: "n_infected", label: "Infectious", color: ACCENT },
    { key: "n_recovered", label: "Recovered", color: "#3a7d5a" },
  ],
  incidence: [{ key: "new_infections", label: "New infections per day", color: ACCENT }],
  cumulative: [{ key: "cum_infections", label: "Cumulative infections", color: INK }],
  deaths: [{ key: "cum_deaths", label: "Cumulative disease deaths", color: INK }],
  // a library disease with a severity chain (COVID-19): people in hospital and in intensive care each day
  hospital: [
    { key: "n_hospital", label: "In hospital", color: ACCENT },
    { key: "n_icu", label: "In intensive care", color: INK },
  ],
  // the effective reproduction number (Starsim's Rt()): transmission as the measures leave it, times the share still susceptible
  rt: [{ key: "rt", label: "Reproduction number (Rt)", color: ACCENT }],
  // made from the series the run has (seriesFor): one line per age group, one per replicate
  age: [],
  replicates: [],
};

/** One colour per age group, youngest first (a library disease has six). */
export const AGE_COLORS = ["#2b5f8a", "#3b7d4f", "#b8860b", "#8c3b2a", "#6a4c93", "#16a085", "#7a7a7a", "#c0569a"];
const ageKey = (k: number) => `new_infections_age${k}`;
const repKey = (k: number) => `n_infected_rep${k}`;
/** How many series of a numbered family (…age0, …age1, …) a run carries. */
function counted(series: Series, key: (k: number) => string): number {
  let n = 0;
  while (present(series[key(n)])) n++;
  return n;
}
/** A replicate's own curve (the replicates view), not the run shown. */
export const isReplicateLine = (line: Line): boolean => /^n_infected_rep\d+$/.test(line.key);

/** The views a run has: the hospital view only when the run reports people in hospital. */
export function viewsFor(series: Series | null | undefined, all: readonly ChartView[]): ChartView[] {
  const has = (key: string) => series != null && present(series[key]);
  // by age for a model split by age; the replicates for a run of several
  return all.filter((view) => (view !== "hospital" || has("n_hospital")) && (view !== "rt" || has("rt")) && (view !== "age" || has(ageKey(1))) && (view !== "replicates" || has(repKey(1))));
}

const present = (values: unknown): values is number[] => Array.isArray(values) && values.length > 0;

/** The name of each view, as its button reads in the Dashboard's Runs section. */
export const VIEW_LABELS: Record<ChartView, string> = { infected: "Currently infected", compartments: "Compartments", incidence: "Incidence", cumulative: "Cumulative", deaths: "Disease deaths", hospital: "Hospital", rt: "Rt", age: "By age", replicates: "Replicates" };
/** What a run's card in the Dashboard has besides the chart views, under this heading: the model's diagram. */
export const DIAGRAM_VIEW = "Model diagram";

/**
 * What the Dashboard's card for a run has to open, each by the name on the card (manual testing, 2026-12-09): the chart views
 * the run has, then the diagram when the run carries one. The conversation shows the first alone, so the run's card there
 * names the rest, and the assistant is told them, so it points to a view the run has and to no other. (The fitted model
 * against the counts is not among them: it has no name on the card, and the conversation draws it too.)
 */
export function runViews(series: Series | null | undefined, stats: { diagram?: unknown }, all: readonly ChartView[]): string[] {
  return [...viewsFor(series, all).map((view) => VIEW_LABELS[view]), ...(stats.diagram ? [DIAGRAM_VIEW] : [])];
}

/** Round-1 spec 5: the series each view's band is drawn around; the compartments view has none. */
const BAND_KEYS: Partial<Record<ChartView, string>> = { infected: "n_infected", incidence: "new_infections", cumulative: "cum_infections", deaths: "cum_deaths" };

/** What a band is of: the middle 80% of a run's replicates (chance), or the 95% range of a compartmental run's curves over the posterior of its calibration (what the fit leaves open). */
export type Band = { lower: number[]; upper: number[]; kind: "replicates" | "fit" };
/** The band's words in a legend. */
export const FIT_BAND_LABEL = "95% range of the fit";

/** The view's band, or null for a view without one or a series stored without it: a run has replicates or a fitted compartmental curve, never both. */
export function bandFor(view: ChartView, series: Series): Band | null {
  const key = BAND_KEYS[view];
  if (!key) return null;
  // a run stored before 2026-12-07 has the infectious under n_infected, and its band under n_infectious
  const old = view === "infected" && !present(series[`${key}_p10`]) ? "n_infectious" : key;
  const p10 = series[`${old}_p10`];
  const p90 = series[`${old}_p90`];
  if (present(p10) && present(p90)) return { lower: p10, upper: p90, kind: "replicates" };
  const low = series[`${key}_low95`];
  const high = series[`${key}_high95`];
  return present(low) && present(high) ? { lower: low, upper: high, kind: "fit" } : null;
}

/** A closed SVG path along the upper edge forward and the lower edge back, on the same scales as linePath. */
export function bandPath(days: number[], p10: number[], p90: number[], width: number, height: number, xMax: number, yMax: number): string {
  const n = Math.min(days.length, p10.length, p90.length);
  const upper: Point[] = [];
  const lower: Point[] = [];
  for (let i = 0; i < n; i++) {
    upper.push({ x: days[i], y: p90[i] });
    lower.push({ x: days[i], y: p10[i] });
  }
  if (n === 0) return "";
  const forward = linePath(upper, width, height, xMax, yMax);
  const back = linePath(lower.reverse(), width, height, xMax, yMax).replace(/^M/, "L");
  return `${forward} ${back} Z`;
}

/** "0-4" and "5-9" as one group: "0-9"; "80-84" and "85+": "80+". */
function joinAges(first: string, last: string): string {
  const from = first.replace("+", "").split("-")[0];
  return last.endsWith("+") ? `${from}+` : `${from}-${last.split("-").at(-1)}`;
}

/**
 * The new infections a day of each age group, youngest first. A model with more groups than `max` (a country's pyramid with a
 * vaccination age can have thirteen) has neighbours added together, so the chart keeps one colour a line and the report's figure
 * stays within its limit of lines.
 */
export function ageLines(series: Series, ageGroups?: string[], max = AGE_COLORS.length): { key: string; label: string; values: number[] }[] {
  const n = counted(series, ageKey);
  const size = Math.max(1, Math.ceil(n / max));
  const out: { key: string; label: string; values: number[] }[] = [];
  for (let k = 0; k < n; k += size) {
    const end = Math.min(n, k + size) - 1;
    const values = series[ageKey(k)].map((_, i) => { let sum = 0; for (let g = k; g <= end; g++) sum += series[ageKey(g)][i] ?? 0; return sum; });
    const label = ageGroups?.[k] !== undefined && ageGroups[end] !== undefined ? `Age ${end > k ? joinAges(ageGroups[k], ageGroups[end]) : ageGroups[k]}` : end > k ? `Age groups ${k + 1} to ${end + 1}` : `Age group ${k + 1}`;
    out.push({ key: ageKey(k), label, values });
  }
  return out;
}

/** The view's lines that the series actually has, in display order; a series without a line's key draws its other key. */
export function seriesFor(view: ChartView, series: Series, ageGroups?: string[]): Line[] {
  if (view === "age") return ageLines(series, ageGroups).map((line, k) => ({ ...line, color: AGE_COLORS[k % AGE_COLORS.length] }));
  if (view === "replicates") {
    // each replicate's own curve, then the run shown on top of them
    const each = Array.from({ length: counted(series, repKey) }, (_, k) => ({ key: repKey(k), label: `Run ${k + 1}`, color: "var(--color-ink-faint)", values: series[repKey(k)] }));
    return [...each, ...seriesFor("infected", series).map((line) => ({ ...line, label: "The run shown" }))];
  }
  return LINES[view].flatMap((line) => {
    const values = present(series[line.key]) ? series[line.key] : line.alt && present(series[line.alt]) ? series[line.alt] : null;
    return values ? [{ key: line.key, label: line.label, color: line.color, values }] : [];
  });
}

/** A stretch of days to shade behind the curves: a measure in place. */
export type Span = { start: number; end: number; label: string };

/** The y axis: its tick values, and `at`, which places a value between 0 and `top` (the last tick's place). */
export type YScale = { ticks: number[]; top: number; at: (value: number) => number };

/** A linear axis from 0, or a log axis from 1 (a value under 1 sits on the floor) in powers of ten. */
export function yScale(max: number, log: boolean): YScale {
  if (!log) {
    const ticks = niceTicks(max, 4);
    return { ticks, top: ticks[ticks.length - 1], at: (value) => value };
  }
  const decades = Math.max(1, Math.ceil(Math.log10(Math.max(max, 1)) - 1e-9));
  const step = decades > 6 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(decades / step) + 1 }, (_, i) => 10 ** (i * step));
  if (ticks[ticks.length - 1] < 10 ** decades) ticks.push(10 ** decades);
  return { ticks, top: decades, at: (value) => Math.log10(Math.max(value, 1)) };
}

/** The lines piled up in order: each one's band from the total below it to the total with it. */
export function stackLines(lines: Line[]): (Line & { lower: number[]; upper: number[] })[] {
  let below = lines[0]?.values.map(() => 0) ?? [];
  return lines.map((line) => {
    const upper = line.values.map((value, i) => (below[i] ?? 0) + Math.max(0, value));
    const out = { ...line, lower: below, upper };
    below = upper;
    return out;
  });
}

/** At most `max` evenly strided points, always ending on the last one. */
export function thinPoints(days: number[], values: number[], max: number): Point[] {
  const n = Math.min(days.length, values.length);
  if (n === 0) return [];
  const stride = n <= max ? 1 : Math.ceil(n / max);
  const points: Point[] = [];
  for (let i = 0; i < n; i += stride) points.push({ x: days[i], y: values[i] });
  if (points.at(-1)?.x !== days[n - 1]) points.push({ x: days[n - 1], y: values[n - 1] });
  return points;
}

/** Round tick values from 0 to at least `max`, about `count` of them; [0, 1] for an empty range. */
export function niceTicks(max: number, count: number): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude;
  const ticks: number[] = [];
  for (let value = 0; value < max + step; value += step) ticks.push(Number(value.toFixed(10)));
  return ticks;
}

/** 0.37, 2.5, 999, 1.2k, 20k, 3.4M. Under ten a count keeps its decimals: a compartmental model's counts are not whole people. */
export function compact(n: number): string {
  const abs = Math.abs(n);
  const trim = (s: string) => s.replace(/\.0$/, "");
  if (abs >= 1_000_000) return `${trim((n / 1_000_000).toFixed(1))}M`;
  if (abs >= 1_000) return `${trim((n / 1_000).toFixed(1))}k`;
  if (abs < 10) return Number(n.toFixed(2)).toString();
  return Math.round(n).toString();
}

/** An SVG path through the points, x over [0, xMax] → [0, width], y over [0, yMax] → [height, 0]. */
export function linePath(points: Point[], width: number, height: number, xMax: number, yMax: number): string {
  const sx = xMax > 0 ? width / xMax : 0;
  const sy = yMax > 0 ? height / yMax : 0;
  const fmt = (v: number) => Number(v.toFixed(1)).toString();
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${fmt(p.x * sx)} ${fmt(height - p.y * sy)}`).join(" ");
}

/** The index of the day closest to `day`; 0 for an empty series. */
export function nearestIndex(days: number[], day: number): number {
  let best = 0;
  for (let i = 1; i < days.length; i++) if (Math.abs(days[i] - day) < Math.abs(days[best] - day)) best = i;
  return best;
}
