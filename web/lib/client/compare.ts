/** Runs side by side on one chart, and each against a baseline (visualization round, 2026-12-08). Pure. */
import type { Series, Span } from "@/lib/client/chart";
import { interventionSpans } from "@/lib/client/spans";
import { en } from "@/lib/i18n/catalogue/en";
import type { SimParams } from "@/lib/sim/params";

export const COMPARE_VIEWS = ["infected", "incidence", "cumulative", "averted", "rt"] as const;
export type CompareView = (typeof COMPARE_VIEWS)[number];
export const COMPARE_LABELS: Record<CompareView, string> = { infected: "Currently infected", incidence: "New infections per day", cumulative: "Cumulative infections", averted: "Infections averted", rt: "Reproduction number (Rt)" };
/** One colour per run, in order (the report's figure uses the same). */
export const RUN_COLORS = ["#8c3b2a", "#2b5f8a", "#3b7d4f", "#b8860b", "#6a4c93", "#16a085"];
export const MAX_COMPARED = RUN_COLORS.length;

/** `whole`: false for a run that ended before its epidemic did or whose replicates all died out; `repeats`: people can be infected again. */
export type ComparedRun = { index: number; series: Series; params: SimParams | null; population: number; whole?: boolean; repeats?: boolean; /** Why the run has no Rt (stats.rt_missing), when the service said. */ rtMissing?: string };
export type CompareLine = { index: number; label: string; color: string; days: number[]; values: number[] };

const KEYS: Record<Exclude<CompareView, "averted">, [string, string?]> = { infected: ["n_infected", "n_infectious"], incidence: ["new_infections"], cumulative: ["cum_infections"], rt: ["rt"] };
const values = (series: Series, view: Exclude<CompareView, "averted">): number[] | null => KEYS[view].map((key) => (key ? series[key] : undefined)).find((v) => Array.isArray(v) && v.length > 0) ?? null;

/** The run the others are read against: the first with no measure that starts or ends within the run, or else the first. */
export function baselineOf(runs: ComparedRun[]): ComparedRun | null {
  return runs.find((run) => run.params !== null && Array.isArray(run.params.interventions) && run.params.interventions.length === 0) ?? runs[0] ?? null;
}

const kind = (run: ComparedRun): string => JSON.stringify([run.params?.run.sim_dur_years, run.params?.disease.model, run.params?.disease.library ?? null, Boolean(run.repeats)]);

/**
 * Whether a run's counts can be subtracted from the baseline's: the same people over the same days, the same model, and both run
 * to the end of their epidemics (the report's rule, compose.ts differences()).
 */
export function comparable(run: ComparedRun, baseline: ComparedRun): boolean {
  return run.whole !== false && baseline.whole !== false && kind(run) === kind(baseline) && Math.abs(run.population - baseline.population) <= 0.01 * baseline.population && run.series.day.length === baseline.series.day.length && run.series.day.at(-1) === baseline.series.day.at(-1);
}

/** The views these runs can show: Rt when at least one carries it or says why it has none (the view then says so), the averted view when a second run is comparable with the baseline. */
export function compareViews(runs: ComparedRun[]): CompareView[] {
  const baseline = baselineOf(runs);
  return COMPARE_VIEWS.filter((view) => {
    if (view === "rt") return runs.some((run) => values(run.series, "rt") !== null || Boolean(run.rtMissing));
    if (view === "averted") return baseline !== null && runs.some((run) => run !== baseline && comparable(run, baseline));
    return true;
  });
}

/** One line per run; for the averted view, the baseline's cumulative infections minus each other run's, day by day. */
export function compareLines(view: CompareView, runs: ComparedRun[]): CompareLine[] {
  const baseline = baselineOf(runs);
  return runs.flatMap((run, i) => {
    const color = RUN_COLORS[i % RUN_COLORS.length];
    if (view === "averted") {
      if (!baseline || run === baseline || !comparable(run, baseline)) return [];
      const base = values(baseline.series, "cumulative");
      const own = values(run.series, "cumulative");
      if (!base || !own) return [];
      return [{ index: run.index, label: `Run ${run.index} against Run ${baseline.index}`, color, days: run.series.day, values: own.map((v, k) => (base[k] ?? 0) - v) }];
    }
    const own = values(run.series, view);
    return own ? [{ index: run.index, label: `Run ${run.index}`, color, days: run.series.day, values: own }] : [];
  });
}

/**
 * The last day a view is drawn to: that of the longest run compared, so a line that stops early is seen to stop (manual testing,
 * 2026-12-15). The averted view draws only runs of the baseline's length, so it is drawn to that length (review).
 */
export function compareDays(runs: ComparedRun[], view: CompareView = "infected"): number {
  const baseline = baselineOf(runs);
  const drawn = view === "averted" && baseline ? runs.filter((run) => run === baseline || comparable(run, baseline)) : runs;
  return Math.max(0, ...drawn.map((run) => run.series.day.at(-1) ?? 0));
}

/** Why a run has no reproduction number, by the service's word for it (epichat/sim/outputs.py RT_MISSING). */
export const RT_MISSING_WORDS: Record<string, string> = {
  agents: "its contacts can only be run as agents, and Rt is worked out from the model as compartments",
  measures: "treatment, testing and isolation cut infections in a way Rt does not count",
  long: "its model has many groups over a long run, and Rt would take too long to work out",
};

/** One sentence for each compared run that has no Rt line, with the reason when the run carries it (manual testing, 2026-12-15: the chart drew one run's Rt and said nothing of the other). */
export function rtNotes(runs: ComparedRun[]): string[] {
  return runs.filter((run) => values(run.series, "rt") === null).map((run) => {
    const why = run.rtMissing ? RT_MISSING_WORDS[run.rtMissing] : undefined;
    return `Run ${run.index} has no reproduction number${why ? `: ${why}` : ""}.`;
  });
}

/** The same for one run's own card, from its stats (undefined: the run has an Rt view, or was made before the reason was kept). */
export function rtNote(rtMissing: string | undefined): string | undefined {
  if (!rtMissing) return undefined;
  const why = RT_MISSING_WORDS[rtMissing];
  return `This run has no reproduction number (Rt) view${why ? `: ${why}` : ""}.`;
}

export type Averted ={ index: number; baseline: number; averted: number; share: number | null };

/** Each comparable run's infections averted by the end against the baseline (negative: more infections), and as a share of the baseline's. */
export function avertedTotals(runs: ComparedRun[]): Averted[] {
  const baseline = baselineOf(runs);
  const base = baseline ? values(baseline.series, "cumulative")?.at(-1) : undefined;
  if (!baseline || base === undefined) return [];
  return runs.flatMap((run) => {
    const own = values(run.series, "cumulative")?.at(-1);
    if (run === baseline || own === undefined || !comparable(run, baseline)) return [];
    return [{ index: run.index, baseline: baseline.index, averted: base - own, share: base > 0 ? (base - own) / base : null }];
  });
}

/** The measures of every compared run, each named with its run, without repeats. */
export function compareSpans(runs: ComparedRun[]): Span[] {
  const seen = new Set<string>();
  return runs.flatMap((run) => interventionSpans(en, run.params, run.series.day.at(-1) ?? 0).flatMap((span) => {
    const key = `${span.start}-${span.end}-${span.label}`;
    const first = !seen.has(key);
    seen.add(key);
    return first ? [{ ...span, label: `Run ${run.index}: ${span.label}` }] : [];
  }));
}
