/**
 * The report's document from the scenario, its runs, the recap, the literature
 * summaries, and the model's narrative (report spec, section 5). Pure: numbers
 * are formatted here, once, and the renderers never touch them again.
 */
import { configurationRows, nationalNote, populationText, sourceOfCitation, countryName, describeField, fitText, fitValueText, formatQuantity, formatRange, parameterLabel, type ViewRow, type ViewRowId } from "@/lib/client/format";
import { parameterTable } from "@/lib/client/parameters";
import { en } from "@/lib/i18n/catalogue/en";
import type { ReportRun } from "@/lib/db/runs";
import { lookup } from "@/lib/disease/db";
import { DIAGRAM_LIMITS, DOCUMENT_VERSION, SECTION_HEADINGS, figureLine, narrativeBlocks, type ReportBlock, type ReportDocument, type ReportNarrative, type ReportSection, type SectionId } from "@/lib/report/document";
import { approxR0, r0IsApproximate, simDays, type SimParams } from "@/lib/sim/params";
import { headline, headlineStats, isUnfinished, posteriorBrackets, type HeadlineId } from "@/lib/sim/headline";
import { commaInt, fmtValue, pyRound } from "@/lib/sim/pyformat";
import { seedRanAs, startsDifferByDefault } from "@/lib/sim/units";
import { interventionSpans } from "@/lib/client/spans";
import { NODE, flowWords, isBackgroundDeath, labelAnchor, layoutDiagram } from "@/lib/client/diagram";
import { byAgeNote, byAgeRows } from "@/lib/client/byAge";
import { ageLines } from "@/lib/client/chart";
import { calibrationNotes, calibrationText, fittedSeries, periodWord } from "@/lib/sim/calibration";
import { configView } from "@/lib/tools/configView";
import { populationView } from "@/lib/tools/population";
import type { DiseasePayload, Scenario } from "@/lib/tools/types";

export type ComposeInput = {
  scenario: Scenario;
  /** The scenario's successful runs, oldest first. */
  runs: ReportRun[];
  /** The latest stored recap, or []. */
  recap: string[];
  /** The lookup summaries for the scenario's disease, when known. */
  literature: DiseasePayload | null;
  narrative: ReportNarrative;
  version: number;
  conversationTitle: string;
};


function diseaseName(scenario: Scenario, literature: DiseasePayload | null): string {
  if (literature && scenario.disease && literature.canonical_name === scenario.disease) return literature.display_name;
  const entry = scenario.disease ? lookup(scenario.disease) : null;
  if (entry) return entry.display_name;
  return scenario.disease ? scenario.disease.charAt(0).toUpperCase() + scenario.disease.slice(1) : "Epidemic";
}

/** "Measles in Kenya, SIR model, 1 year", or "Measles in Example County, Kenya, …" for an area (round-1 spec 1). */
export function scenarioTitle(scenario: Scenario, name: string): string {
  const country = scenario.countryIso3 ? countryName(scenario.countryIso3) : null;
  const place = scenario.area ? (country ? `${scenario.area.name}, ${country}` : scenario.area.name) : country;
  const where = place ? ` in ${place}` : "";
  const model = scenario.params ? (scenario.params.disease.library !== null ? ", Starsim library model" : `, ${scenario.params.disease.model.toUpperCase()} model`) : "";
  const years = scenario.params ? `, ${durationText(scenario.params.run.sim_dur_years)}` : "";
  return `${name}${where}${model}${years}`;
}

/** "Run 1", "Run 3": numbered as the Runs section numbers them (round-1 spec 8). What differs between runs is in "What was modelled" (owner's test 2026-12-04: a label that named a change for one run and not the other read as uneven). */
export function runLabels(runs: ReportRun[]): string[] {
  return runs.map((run) => `Run ${run.index}`);
}

const attackRatePct = (run: ReportRun): number => pyRound((run.statsAgents.total_infected / (run.statsAgents.n_agents || 1)) * 100, 1);

const curveKey = (run: ReportRun): "n_infectious" | "n_infected" => (run.series?.n_infected ? "n_infected" : "n_infectious");
const curve = (run: ReportRun): number[] | undefined => run.series?.[curveKey(run)];
const hasCurve = (run: ReportRun): boolean => Array.isArray(run.series?.day) && Array.isArray(curve(run));

/** A replicate run's 10th and 90th percentiles of its curve, stored beside it as `<key>_p10` and `<key>_p90` (round-1 spec 6); or,
 *  for a compartmental run fitted to counts, the 95% range of its curve over the fit's posterior, as `<key>_low95` and `<key>_high95`. */
function band(run: ReportRun): { lower: number[]; upper: number[] } | undefined {
  // a run stored before 2026-12-07 has the infectious under n_infected, and its band under n_infectious
  const key = Array.isArray(run.series?.[`${curveKey(run)}_p10`]) ? curveKey(run) : "n_infectious";
  const lower = run.series?.[`${key}_p10`];
  const upper = run.series?.[`${key}_p90`];
  if (Array.isArray(lower) && Array.isArray(upper)) return { lower, upper };
  const low = run.series?.[`${curveKey(run)}_low95`];
  const high = run.series?.[`${curveKey(run)}_high95`];
  return Array.isArray(low) && Array.isArray(high) ? { lower: low, upper: high } : undefined;
}
/** The band is of the fit, not of replicates. */
const fitBanded = (run: ReportRun): boolean => !Array.isArray(run.series?.[`${curveKey(run)}_p10`]) && !Array.isArray(run.series?.n_infectious_p10) && Array.isArray(run.series?.[`${curveKey(run)}_low95`]);

/** "Run 3", "Run 3 and Run 5", "Run 1, Run 3 and Run 5". */
const andList = (items: string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

const FIGURE_CAPTION = "People infected over time, every run";

/** Live test 2026-11-21: the caption says whose replicates a shaded band shows. */
function figureCaption(all: ReportRun[]): string {
  if (all.length === 0) return FIGURE_CAPTION;
  const fitted = all.filter(fitBanded);
  const banded = all.filter((run) => !fitBanded(run));
  // a compartmental run fitted to counts: its band is what the fit leaves open, not chance
  const ofFit = fitted.length > 0
    ? ` The shaded band of ${andList(fitted.map((run) => `Run ${run.index}`))} holds 95% of ${fitted.length > 1 ? "each run's" : "the"} curves at values the fit to the counts allows${fitted.length === 1 && fitted[0].stats.posterior ? ` (${fitted[0].stats.posterior.n} runs)` : ""}, every other value held fixed.`
    : "";
  if (banded.length === 0) return `${FIGURE_CAPTION}.${ofFit}`;
  const whose = banded.map((run) => {
    const s = run.stats.replicate_summary;
    const n = s?.died_out && s.died_out < s.n ? s.n - s.died_out : run.effectiveParams.run.n_replicates;        // the band is over those that took off
    return typeof n === "number" && n > 1 ? `Run ${run.index}'s ${n} replicates${s?.died_out && s.died_out < s.n ? " that took off" : ""}` : `Run ${run.index}'s replicates`;
  });
  return `${FIGURE_CAPTION}. The shaded band${fitted.length > 0 ? ` of ${andList(banded.map((run) => `Run ${run.index}`))}` : ""} is the 10th to 90th percentile of ${andList(whose)}.${ofFit}`;
}

/** Round-1 spec 4: a run's doses (or treatments) given, summed over its vaccine (or treatment) interventions; null when it has none. */
function delivered(run: ReportRun, type: "vaccine" | "treatment" | "testing" | "cured_testing" | "isolation"): number | null {
  const entries = Object.entries(run.stats.delivered ?? {}).filter(([name]) => name.startsWith(`${type}_`));
  return entries.length > 0 ? entries.reduce((sum, [, n]) => sum + n, 0) : null;
}

const padded = (cells: string[], n: number): string[] => [...cells, ...Array<string>(Math.max(0, n - cells.length)).fill("—")].slice(0, n);

const TOTALS: HeadlineId[] = ["attack_rate", "infections_per_person", "deaths"];
const PEAK: HeadlineId[] = ["peak_day", "peak_infected"];
/** Whether a run that ended before its epidemic did has this cell not final: the totals, and the peak while infections were still rising. */
function soFar(run: ReportRun, cell: HeadlineId): boolean {
  const unfinished = isUnfinished(run.diagnostics);
  return (unfinished !== false && TOTALS.includes(cell)) || (unfinished === "rising" && PEAK.includes(cell));
}

/** "+1,200", "−151" (a minus sign), "no change". */
const signed = (n: number, unit = ""): string => (n === 0 ? "no change" : `${n > 0 ? "+" : "−"}${commaInt(Math.abs(n))}${unit}`);
/** " (−0.3 points)", or nothing when it rounds to 0.0. */
const signedPct = (pct: number, unit: string): string => (Math.abs(pct) < 0.05 ? "" : ` (${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}${unit})`);

/** The people a run stands for. */
const peopleOf = (run: ReportRun): number => (run.statsAgents.n_agents || 0) * (run.popScale || 1);

/**
 * Audit 2026-12-07: a report on several runs showed them side by side and the difference nowhere. Each other run against the
 * baseline: a run without interventions (see below which), else the first. Only runs of the same population and the same kind of count.
 */
function differences(runs: ReportRun[], labels: string[]): ReportBlock[] {
  if (runs.length < 2) return [];
  // totals "so far" and medians of die-outs are not an epidemic's size: such a run is neither a baseline nor compared
  const whole = (run: ReportRun): boolean => !isUnfinished(run.diagnostics) && !(run.stats.replicate_summary && run.stats.replicate_summary.died_out === run.stats.replicate_summary.n);
  const kind = (run: ReportRun): string => JSON.stringify([run.effectiveParams.run.sim_dur_years, run.effectiveParams.disease.model, run.effectiveParams.disease.library, Boolean(run.stats.repeat_infections), run.stats.peak_infectious === undefined]);
  // (review, 2026-12-15: nor a run whose start differs from the baseline's by the default alone, 10 people in a compartmental
  // run against 0.05% as agents: its difference would be the start as much as the change)
  const likeOf = (base: ReportRun) => (run: ReportRun): boolean => run !== base && whole(run) && Math.abs(peopleOf(run) - peopleOf(base)) <= 0.01 * peopleOf(base) && kind(run) === kind(base)
    && !startsDifferByDefault(run.effectiveParams, base.effectiveParams);
  // The baseline: of the runs without interventions the one most runs can be compared with, the first of them when equal (so
  // a baseline run again as agents is the baseline of the runs as agents); with none, the first run.
  const bare = runs.map((_, i) => i).filter((i) => runs[i].effectiveParams.interventions.length === 0);
  const comparable = (i: number): number => (whole(runs[i]) ? runs.filter(likeOf(runs[i])).length : 0);
  const at = bare.length === 0 ? 0 : bare.reduce((best, i) => (comparable(i) > comparable(best) ? i : best), bare[0]);
  const base = runs[at];
  if (!whole(base)) return [];
  const like = likeOf(base);
  const others = runs.map((run, i) => ({ run, label: labels[i] })).filter(({ run }) => like(run));
  if (others.length === 0) return [];
  const then = headlineStats(base.stats);
  const people = peopleOf(base);
  const rows = others.map(({ run, label }) => {
    const now = headlineStats(run.stats);
    const days = now.peak_day - then.peak_day;
    const peak = now.peak_infections - then.peak_infections;
    const total = now.total_infected - then.total_infected;
    return [
      label,
      days === 0 ? "same day" : `${signed(days)} ${Math.abs(days) === 1 ? "day" : "days"}`,
      peak === 0 || then.peak_infections <= 0 ? signed(peak) : `${signed(peak)}${signedPct((peak / then.peak_infections) * 100, "%")}`,
      total === 0 || base.stats.repeat_infections || people <= 0 ? signed(total) : `${signed(total)}${signedPct((total / people) * 100, " points of attack rate")}`,
      signed(now.total_deaths - then.total_deaths),
    ];
  });
  return [{ kind: "table", caption: `Difference from ${labels[at]}${base.effectiveParams.interventions.length === 0 ? " (no interventions)" : ""}`, columns: ["Run", "Peak day", "Peak infected", "Infections", "Disease deaths"], rows }];
}

/** Warnings that have their own note in the results (the "so far" marks and the count of die-outs). */
const NOTED = ["unfinished", "most_died_out"];

function results(runs: ReportRun[], labels: string[]): ReportBlock[] {
  const severity = runs.some((run) => run.stats.peak_hospital !== undefined);
  const extra = ([["vaccine", "Doses"], ["treatment", "Treatments given"], ["testing", "Tests"], ["cured_testing", "Cured after a positive test"], ["isolation", "People isolated"]] as const).filter(([type]) => runs.some((run) => delivered(run, type) !== null));
  const blocks: ReportBlock[] = [
    {
      kind: "table",
      caption: "Results by run",
      // a library run's hospital and intensive-care peaks are two more columns, "—" for a run without them
      columns: ["Run", "Peak day", "Peak infected", runs.every((run) => run.stats.repeat_infections) ? en.results.tiles.infections_per_person.label : runs.some((run) => run.stats.repeat_infections) ? `Attack rate (${en.results.tiles.infections_per_person.label.toLowerCase()} where people can be infected again)` : "Attack rate", "Disease deaths", ...(severity ? ["Peak in hospital", "Peak in intensive care"] : []), ...extra.map(([, column]) => column)],
      rows: runs.map((run, i) => [labels[i], ...padded(headline(en, run.stats, attackRatePct(run), { population: Math.round((run.statsAgents.n_agents || 0) * run.popScale) }).cells.map(({ id, value, range }) => `${range ? `${value} (${range})` : value}${soFar(run, id) ? " so far" : ""}`), severity ? 6 : 4),
        ...extra.map(([type]) => { const n = delivered(run, type); return n === null ? "—" : commaInt(n); })]),
    },
  ];
  blocks.push(...differences(runs, labels));
  // audit 2026-12-07: a warning that fired on a covered run stands beside its numbers, whatever the text says
  for (const run of runs) {
    for (const d of run.diagnostics ?? []) {
      if (d.severity === "warning" && !NOTED.includes(d.id)) blocks.push({ kind: "note", text: `Warning on Run ${run.index}: ${d.title.charAt(0).toLowerCase()}${d.title.slice(1)}.` });
    }
  }
  const open = runs.filter((run) => isUnfinished(run.diagnostics));
  if (open.length > 0) blocks.push({ kind: "note", text: `${andList(open.map((run) => `Run ${run.index}`))} ended before the epidemic did: the numbers marked "so far" are not final.` });
  // a run stored before 2026-12-07 counted the infectious only at its peak and in its curve
  const older = runs.filter((run) => run.stats.peak_infectious === undefined);
  if (older.length > 0 && older.length < runs.length) {
    blocks.push({ kind: "note", text: `${andList(older.map((run) => `Run ${run.index}`))}: the peak and the curve count the infectious only (runs before 7 December 2026); the other runs count everyone infected, the exposed included.` });
  }
  // a compartmental run fitted to counts: its brackets are the range of its fit, not a lowest and highest (review, 2026-12-09)
  for (const run of runs) {
    if (run.stats.posterior && !run.stats.replicate_summary) blocks.push({ kind: "note", text: `Run ${run.index}: ${posteriorBrackets(en, run.stats.posterior)}.` });
  }
  // owner's test 2026-12-04: a run with replicates is reported by their means
  const averaged = runs.filter((run) => run.stats.replicate_summary);
  if (averaged.length > 0) {
    const whose = andList(averaged.map((run) => `Run ${run.index}`));
    blocks.push({ kind: "note", text: `${whose}: each number is the median over the run's replicates that took off${averaged.some((run) => run.stats.replicate_summary!.peak_day.median === undefined) ? ` (the mean over all of them for ${andList(averaged.filter((run) => run.stats.replicate_summary!.peak_day.median === undefined).map((run) => `Run ${run.index}`))}, stored before 7 December 2026)` : ""}, with the lowest and highest in brackets. The figure draws the middle replicate.` });
    for (const run of averaged) {
      const s = run.stats.replicate_summary!;
      if (s.died_out) blocks.push({ kind: "note", text: `Run ${run.index}: ${s.died_out} of ${s.n} replicates died out early${s.died_out === s.n ? "" : " and are left out of its numbers and its curve"}.` });
    }
  }
  const drawn = runs.flatMap((run, i) => (hasCurve(run) ? [{ run, line: figureLine(labels[i], run.series!.day, curve(run)!, band(run)) }] : []));
  const lines = drawn.map((d) => d.line);
  const caption = figureCaption(drawn.filter((d) => d.line.band).map((d) => d.run));
  // visualization round, 2026-12-08: the measures in place are shaded, and the runs are also drawn as cumulative infections (the
  // gap between two lines is the infections averted) and as the reproduction number over time
  const seen = new Set<string>();                         // the same measure in two runs is shaded and named once
  const spans = runs.flatMap((run, i) => (hasCurve(run) ? interventionSpans(en, run.effectiveParams, run.series!.day.at(-1) ?? 0).filter((span) => !seen.has(span.label) && Boolean(seen.add(span.label))).map((span) => ({ ...span, label: `${labels[i]}: ${span.label}` })) : []));
  const shaded = spans.length > 0 ? ` Shaded: ${spans.map((span) => span.label).join("; ")}.` : "";
  const withSpans = spans.length > 0 ? { spans } : {};
  if (lines.length > 0) blocks.push({ kind: "figure", id: "infected", caption: `${caption}${shaded}`, xLabel: "Day", yLabel: "People infected", lines, ...withSpans });
  const series = (key: string) => runs.flatMap((run, i) => (hasCurve(run) && Array.isArray(run.series![key]) && run.series![key].length === run.series!.day.length ? [figureLine(labels[i], run.series!.day, run.series![key])] : []));
  const cumulative = series("cum_infections");
  if (cumulative.length > 1) {
    blocks.push({ kind: "figure", id: "cumulative", caption: `Cumulative infections by run. Between two runs of the same population and model, the gap between their lines on a day is the infections averted by then.${shaded}`, xLabel: "Day", yLabel: "Cumulative infections", lines: cumulative, ...withSpans });
  }
  const rt = series("rt");
  if (rt.length > 0) {
    blocks.push({
      kind: "figure", id: "rt", xLabel: "Day", yLabel: "Reproduction number (Rt)", lines: rt, ...withSpans, level: { value: 1, label: "Rt = 1" },
      caption: `The effective reproduction number over time (Starsim's Rt): how many people one case infects on that day, given the measures in place and the share still susceptible. Infections rise while it is above 1 and fall below it.${rt.length < lines.length ? " Not available for every run: not for a run on contacts that only agents can run (households, schools and workplaces among them), with treatment, testing or isolation, a long run of a model split into many groups, or a run made before this figure was added." : ""}${shaded}`,
    });
  }
  // a calibration: the counts against the fitted model, and what to keep in mind about the fit (the latest calibrated run's)
  const calibrated = runs.findLast((run) => run.stats.calibration);
  if (calibrated) {
    const c = calibrated.stats.calibration!;
    const mid = c.days.map((day) => day + c.period_days / 2);
    // one figure per fitted series (cases, deaths): their counts differ a hundredfold, so they do not share an axis
    fittedSeries(en, c).forEach((s, k) => {
      const band = s.low && s.high ? { lower: s.low, upper: s.high } : undefined;
      blocks.push({
        kind: "figure", id: s.name === "cases" ? "calibration" : "calibration-deaths", xLabel: "Day", yLabel: `${s.label} per ${periodWord(en, c.period_days, false)}`,
        caption: `Run ${calibrated.index}: the ${en.parameters.calibration.series[s.name]} and the fitted model${band ? ", with the 95% range of the fitted curve shaded (single counts scatter more widely)" : ""}.${k === 0 ? ` ${calibrationText(en, c)}.` : ""}`,
        lines: [figureLine("Fitted model", mid, s.expected, band), figureLine(s.label, mid, s.observed)],
      });
    });
    for (const note of calibrationNotes(c)) blocks.push({ kind: "note", text: note });
  }
  // by age group, for the latest run of a model split by age: the numbers, and the new infections a day of each group
  const aged = runs.findLast((run) => run.stats.by_age);
  if (aged) {
    const ages = aged.stats.by_age!;
    const label = labels[runs.indexOf(aged)];
    const table = byAgeRows(en, ages, Boolean(aged.stats.repeat_infections));
    blocks.push({ kind: "table", caption: `${label} by age group. ${byAgeNote(en, ages, Boolean(aged.stats.repeat_infections), Boolean(aged.stats.replicate_summary))}`, columns: table.columns.map((column) => column.label), rows: table.rows });
    // (at most eight lines: a model with more groups has neighbours added together, as the Dashboard's chart does)
    const byGroup = hasCurve(aged) ? ageLines(en, aged.series!, ages.groups).flatMap((line) => (line.values.length === aged.series!.day.length ? [figureLine(line.label, aged.series!.day, line.values)] : [])) : [];
    if (byGroup.length > 1) blocks.push({ kind: "figure", id: "by-age", caption: `${label}: new infections a day in each age group.`, xLabel: "Day", yLabel: "New infections per day", lines: byGroup });
  }
  runs.forEach((run, i) => {
    if (!hasCurve(run)) blocks.push({ kind: "note", text: `${labels[i]}'s curve is not available.` });
  });
  return blocks;
}

/**
 * Live test 2026-11-21: one row per id, in the order the runs give them; a value every run shares once, otherwise each
 * run's ("Run 1: 500,000; Run 3: 100,000"), "—" for a run without the row.
 */
function mergeRows(perRun: { name: string; rows: ViewRow[] }[]): ViewRow[] {
  const ids: ViewRowId[] = [];
  const labels = new Map<ViewRowId, string>();
  for (const { rows } of perRun) {
    rows.forEach(({ id, label }, j) => {
      if (ids.includes(id)) return;
      labels.set(id, label);
      ids.splice(j > 0 ? ids.indexOf(rows[j - 1].id) + 1 : 0, 0, id);
    });
  }
  return ids.map((id) => {
    const values = perRun.map(({ rows }) => rows.find((row) => row.id === id)?.value ?? "—");
    return { id, label: labels.get(id)!, value: values.every((v) => v === values[0]) ? values[0] : perRun.map(({ name }, i) => `${name}: ${values[i]}`).join("; ") };
  });
}

function modelled(scenario: Scenario, name: string, runs: ReportRun[]): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const rowsFor = (p: SimParams, solver?: "ode" | "abm"): ViewRow[] => {
    // audit 2026-12-07: in words, as the appendix has them, not as settings ("Epidemic", "0.329 years", "contact_reduction")
    const rows = configurationRows(en, configView(p, scenario.disease), approxR0(p), scenario.disease ? name : "not named").map((row): ViewRow => {
      if (row.id === "duration") return { ...row, value: durationText(p.run.sim_dur_years) };
      if (row.id === "interventions") return { ...row, value: parameterTable(en, [p]).find((r) => r.id === "interventions")?.values[0] ?? "none" };
      if (row.id === "country" && row.value === "—") return { ...row, value: "not set" };
      // a compartmental run has the formula's R0 exactly, unless the formula itself is approximate (hybrid, Poisson contacts)
      // (one label for runs of both modes, the value saying which is approximate)
      if (row.id === "r0") return { ...row, label: "R₀", value: solver === "ode" && !r0IsApproximate(p) ? row.value : `${row.value} (approx.)` };
      return row;
    });
    // how Starsim ran it: compartments (deterministic, one run) or agents on a network
    if (solver) rows.push({ id: "ran_as", label: en.parameters.scenario.ran_as, value: en.parameters.solvers[solver] });
    return rows;
  };
  // live test 2026-11-21: what the covered runs ran, not the configuration as it stands now
  const merged = runs.length > 0 ? mergeRows(runs.map((run) => ({ name: `Run ${run.index}`, rows: rowsFor(run.effectiveParams, run.stats.solver) }))) : null;
  const rows = merged ?? (scenario.params ? rowsFor(scenario.params) : null);
  if (rows) {
    // round-1 spec 1: an area's population and where it came from; otherwise the country's total
    const view = populationView(scenario);
    if (view && !view.national && scenario.area) rows.splice(3, 0, { id: "population", label: en.parameters.scenario.population, value: populationText(en, view.value, scenario.area.name, view.origin) });
    else if (scenario.totalPopulation) rows.splice(3, 0, { id: "population", label: en.parameters.scenario.population, value: commaInt(scenario.totalPopulation) });
    // Part 2, 7.7: the latest run's fit, after the R0 rows: what was asked for, what the search reached, in how many runs.
    const fit = runs.at(-1)?.stats.fit;
    if (fit) {
      const after = rows.map((row) => row.id === "r0").lastIndexOf(true) + 1;
      rows.splice(after, 0, { id: "fitted_to", label: en.parameters.scenario.fitted_to, value: `${fitText(en, fit.target, fit.wanted)} (reached ${fitValueText(en, fit.target, fit.achieved)} in ${fit.runs} runs)` });
    }
    // the latest calibrated run: what its R0 was fitted to and what the fit found
    const calibrated = runs.findLast((run) => run.stats.calibration);
    if (calibrated) {
      const after = rows.map((row) => row.id === "r0").lastIndexOf(true) + 1;
      rows.splice(after, 0, { id: "calibrated_to", label: en.parameters.scenario.calibrated_to, value: `${calibrationText(en, calibrated.stats.calibration!)} (Run ${calibrated.index})` });
    }
    blocks.push({ kind: "keyValues", items: rows.map((row): [string, string] => [row.label, row.value]) });
  }
  if (scenario.dataSources.length > 0) {
    blocks.push({
      kind: "table",
      caption: "Data sources",
      columns: ["Source", "Field", "Value", "Citation"],
      rows: scenario.dataSources.map((f) => {
        const d = describeField(en, f.field, f.value);
        return [f.field.startsWith("ref:") ? "Literature" : f.field.startsWith("web:") ? "Web" : sourceOfCitation(f.citation), d.label, d.value, f.citation];
      }),
    });
  }
  // a chosen literature reference is a row of that table, and still no real data
  if (!scenario.dataSources.some((f) => !f.field.startsWith("ref:") && !f.field.startsWith("web:"))) {
    const web = scenario.dataSources.some((f) => f.field.startsWith("web:"));
    blocks.push({ kind: "paragraph", text: web ? "No real data was fetched; every value is one the user set, a web-sourced value the user confirmed, a literature value or an assumption." : "No real data was fetched; every value is one the user set, a literature value or an assumption." });
  }
  return blocks;
}

/** Live test 2026-11-21: the version each covered run was stored with; one value when they agree, else grouped by run. */
/** The model's states and transitions as Starsim's own diagram gives them (the latest run's), as a table: what the Dashboard draws. */
function structure(runs: ReportRun[], labels: string[]): ReportBlock[] {
  const run = runs.findLast((r) => r.stats.diagram);
  if (!run) return [];
  const diagram = run.stats.diagram!;
  const rows = diagram.flows.map((flow) => { const words = flowWords(en, flow); return [words.name, words.from, words.to, flow.detail]; });
  const layout = layoutDiagram(en, diagram);
  const drawn: ReportBlock = {
    kind: "diagram", id: "model-diagram", width: layout.width, height: layout.height,
    caption: `Model diagram (${labels[runs.indexOf(run)]}): the states a person passes through, from Starsim's own diagram of the model. Dashed: transmission. Measures such as vaccination and treatment act on these arrows and are not drawn${diagram.flows.some(isBackgroundDeath) ? "; nor are births and deaths from other causes, which every state has" : ""}.`,
    nodes: layout.nodes.map((node) => ({ label: node.label, x: node.x, y: node.y, w: NODE.w, h: NODE.h })),
    arrows: layout.flows.map((flow) => ({ from: flow.from_xy, to: flow.to_xy, ...(flow.via_xy ? { via: flow.via_xy } : {}), label: flow.label, at: [flow.lx, flow.ly] as [number, number], anchor: labelAnchor(flow, layout.width), ...(flow.transmission ? { dashed: true as const } : {}) })),
  };
  // a model too large for the renderer's limits keeps its table and loses the drawing, not the whole Word or PDF export
  const fits = layout.nodes.length > 0 && layout.nodes.length <= DIAGRAM_LIMITS.nodes && layout.flows.length <= DIAGRAM_LIMITS.arrows && layout.width <= DIAGRAM_LIMITS.size && layout.height <= DIAGRAM_LIMITS.size;
  return [...(fits ? [drawn] : []), { kind: "table", caption: `Model structure (${labels[runs.indexOf(run)]}): each transition between states, with its rate or duration as Starsim states it. Measures such as vaccination and treatment act on these and are listed above.`, columns: ["Transition", "From", "To", "Rate or duration"], rows }];
}

function starsimText(runs: ReportRun[]): string {
  const groups = new Map<string, number[]>();
  for (const run of runs) {
    const version = run.stats.starsim_version ?? "not recorded";
    groups.set(version, [...(groups.get(version) ?? []), run.index]);
  }
  if (groups.size === 0) return "not recorded";
  if (groups.size === 1) return [...groups.keys()][0];
  return [...groups].map(([version, indexes]) => `${version} (${indexes.map((i) => `Run ${i}`).join(", ")})`).join("; ");
}

function appendix(runs: ReportRun[], labels: string[], literature: DiseasePayload | null): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  if (runs.length > 0) {
    // follow-up spec 8.5: the Parameters section's rows (core, and whatever a run changed from the defaults), not a fixed list of paths
    const table = parameterTable(en, runs.map((run) => run.effectiveParams));
    // owner's test 2026-12-04: initial cases that ran as something else (fewer than one agent, say) are shown as what ran
    const ran = runs.map((run) => seedRanAs(run.effectiveParams, run.popScale));
    const shown = (id: string, value: string | null, k: number): string => {
      const as = id === "initial_infections" && value !== null ? ran[k] : null;
      return as ? `${value} asked; ran as ${commaInt(as.agents)} ${as.agents === 1 ? "agent" : "agents"}, about ${commaInt(as.people)} people` : (value ?? "—");
    };
    blocks.push({ kind: "table", caption: "Effective parameters", columns: ["Parameter", ...labels], rows: table.map((row) => [row.label, ...row.values.map((value, k) => shown(row.id, value, k))]) });
    const repairs = runs.flatMap((run, i) => run.repairs.map((r) => [labels[i], String(r.attempt), r.error, (r.changes ?? []).map((c) => `${c.field}: ${fmtValue(c.from)} → ${fmtValue(c.to)}`).join("; ")]));
    if (repairs.length > 0) blocks.push({ kind: "table", caption: "Repairs", columns: ["Run", "Attempt", "Error", "Changes"], rows: repairs });
  }
  if (literature) {
    const rows = Object.entries(literature.parameters).map(([name, p]) => [
      parameterLabel(en, name),
      p.typical !== undefined ? formatQuantity(en, p.typical, p.unit) : "—",
      p.min !== undefined && p.max !== undefined ? formatRange(en, p.min, p.max, p.unit) : "—",
      p.status.replace(/_/g, " "),
      p.source ?? "—",
    ]);
    if (rows.length > 0) blocks.push({ kind: "table", caption: "Literature parameters", columns: ["Parameter", "Typical", "Range", "Status", "Consensus source"], rows });
  }
  blocks.push({ kind: "keyValues", items: [["EpiChat", "web"], ["Starsim", starsimText(runs)], ["Report format", String(DOCUMENT_VERSION)]] });
  return blocks;
}

/** Round-1 spec 1: an area scenario's limitations always say what stays national. */
function nationalBlock(scenario: Scenario): ReportBlock[] {
  const view = populationView(scenario);
  const note = view && scenario.countryIso3 ? nationalNote(en, view, scenario.countryIso3) : null;
  return note ? [{ kind: "paragraph", text: note }] : [];
}

/** "2 years", "1.1 years", "0.5 years", and "120 days" for under a year that is not a round quarter. */
export function durationText(years: number): string {
  return years >= 1 || Number.isInteger(years * 4) ? formatQuantity(en, years, "years") : formatQuantity(en, simDays(years), "days");
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function composeReport(input: ComposeInput, now: Date): ReportDocument {
  const name = diseaseName(input.scenario, input.literature);
  const labels = runLabels(input.runs);
  // audit 2026-12-07: the scenario's decisions as the model lists them; the conversation's recap (other scenarios, results) only without them
  const decisions = input.narrative.decisions?.length ? input.narrative.decisions : input.recap;
  const section = (id: SectionId, blocks: ReportBlock[]): ReportSection => ({ id, heading: SECTION_HEADINGS[id], blocks });
  return {
    version: DOCUMENT_VERSION,
    title: input.narrative.title?.trim() || scenarioTitle(input.scenario, name),
    subtitle: `EpiChat report · version ${input.version} · ${DATE.format(now)}`,
    generatedAt: now.toISOString(),
    language: "en",
    sections: [
      section("summary", narrativeBlocks(input.narrative.summary)),
      section("results", results(input.runs, labels)),
      section("meaning", narrativeBlocks(input.narrative.meaning)),
      section("modelled", [...modelled(input.scenario, name, input.runs), ...structure(input.runs, labels)]),
      section("decisions", decisions.length > 0 ? [{ kind: "bullets", items: decisions }] : [{ kind: "paragraph", text: "The conversation recorded no decisions." }]),
      section("limitations", [...narrativeBlocks(input.narrative.limitations), ...nationalBlock(input.scenario)]),
      section("next_steps", narrativeBlocks(input.narrative.next_steps)),
      section("appendix", appendix(input.runs, labels, input.literature)),
    ],
  };
}
