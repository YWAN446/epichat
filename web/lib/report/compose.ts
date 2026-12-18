/**
 * The report's document from the scenario, its runs, the recap, the literature
 * summaries, and the model's narrative (report spec, section 5). Pure: numbers
 * are formatted here, once, and the renderers never touch them again. Every word
 * is the catalogue's, in the report's language (multi-language stage 4).
 */
import { configurationRows, nationalNote, populationText, sourceOfCitation, countryName, describeField, diseaseName, fitText, fitValueText, formatQuantity, formatRange, parameterLabel, runDuration, type ViewRow, type ViewRowId } from "@/lib/client/format";
import { parameterTable } from "@/lib/client/parameters";
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { longDate } from "@/lib/i18n/dates";
import type { ReportRun } from "@/lib/db/runs";
import { lookup } from "@/lib/disease/db";
import { entryOf } from "@/lib/records";
import { DIAGRAM_LIMITS, DOCUMENT_VERSION, figureLine, narrativeBlocks, type ReportBlock, type ReportDocument, type ReportNarrative, type ReportSection, type SectionId } from "@/lib/report/document";
import { approxR0, r0IsApproximate, type SimParams } from "@/lib/sim/params";
import { headline, headlineStats, isUnfinished, posteriorBrackets, soFarCells } from "@/lib/sim/headline";
import { commaInt, fmtValue, pyRound } from "@/lib/sim/pyformat";
import { seedRanAs, startsDifferByDefault } from "@/lib/sim/units";
import { interventionSpans } from "@/lib/client/spans";
import { NODE, flowWords, isBackgroundDeath, labelAnchor, layoutDiagram } from "@/lib/client/diagram";
import { byAgeNote, byAgeRows } from "@/lib/client/byAge";
import { ageLines } from "@/lib/client/chart";
import { calibrationNotes, calibrationText, fittedSeries, periodWord } from "@/lib/sim/calibration";
import type { Diagnostic } from "@/lib/sim/client";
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


/**
 * The disease's name on its own, in the report's language (names.diseases); one the database does not know as the
 * conversation named it, its first letter capital; "Epidemic" (report.title.unnamed) when it named none.
 */
function diseaseOf(t: Catalogue, scenario: Scenario, literature: DiseasePayload | null): string {
  if (!scenario.disease) return t.report.title.unnamed;
  const named = literature && literature.canonical_name === scenario.disease ? literature.display_name : lookup(scenario.disease)?.display_name;
  return diseaseName(t, scenario.disease, named ?? scenario.disease.charAt(0).toUpperCase() + scenario.disease.slice(1));
}

/** "Measles in Kenya, SIR model, 1 year", or "Measles in Example County, Kenya, …" for an area (round-1 spec 1): one entry of report.title per shape. */
export function scenarioTitle(t: Catalogue, scenario: Scenario, name: string): string {
  const country = scenario.countryIso3 ? countryName(t, scenario.countryIso3) : null;
  const place = scenario.area ? (country ? t.quantities.population.areaIn(scenario.area.name, country) : scenario.area.name) : country;
  const title = t.report.title;
  const p = scenario.params;
  if (!p) return place ? title.in(name, place) : name;
  const duration = runDuration(t, p.run.sim_dur_years);
  if (p.disease.library !== null) return place ? title.libraryIn(name, place, duration) : title.library(name, duration);
  const model = p.disease.model.toUpperCase();
  return place ? title.modelIn(name, place, model, duration) : title.model(name, model, duration);
}

/** "Run 1", "Run 3": numbered as the Runs section numbers them (round-1 spec 8), in the report's language (common.run). What differs between runs is in "What was modelled" (owner's test 2026-12-04: a label that named a change for one run and not the other read as uneven). */
export function runLabels(t: Catalogue, runs: ReportRun[]): string[] {
  return runs.map((run) => t.common.run(run.index));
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

/** Live test 2026-11-21: the sentences after the figure's caption that say whose replicates a shaded band shows; none without a band. */
function bandSentences(t: Catalogue, all: ReportRun[]): string[] {
  const b = t.report.results.band;
  const name = (run: ReportRun): string => t.common.run(run.index);
  const fitted = all.filter(fitBanded);
  const banded = all.filter((run) => !fitBanded(run));
  // a compartmental run fitted to counts: its band is what the fit leaves open, not chance
  const posterior = fitted.length === 1 ? fitted[0].stats.posterior : undefined;
  const ofFit = fitted.length > 1 ? [b.fits(fitted.map(name))] : fitted.length === 1 ? [posterior ? b.fit(name(fitted[0]), posterior.n) : b.fitUncounted(name(fitted[0]))] : [];
  if (banded.length === 0) return ofFit;
  const whose = banded.map((run) => {
    const s = run.stats.replicate_summary;
    const tookOff = Boolean(s?.died_out && s.died_out < s.n);
    const n = tookOff ? s!.n - s!.died_out! : run.effectiveParams.run.n_replicates;        // the band is over those that took off
    return typeof n === "number" && n > 1 ? (tookOff ? b.ofRunTookOff(name(run), n) : b.ofRun(name(run), n)) : b.ofRunUncounted(name(run));
  });
  return [fitted.length > 0 ? b.replicatesOf(banded.map(name), whose) : b.replicates(whose), ...ofFit];
}

/** Round-1 spec 4: a run's doses (or treatments) given, summed over its vaccine (or treatment) interventions; null when it has none. */
function delivered(run: ReportRun, type: "vaccine" | "treatment" | "testing" | "cured_testing" | "isolation"): number | null {
  const entries = Object.entries(run.stats.delivered ?? {}).filter(([name]) => name.startsWith(`${type}_`));
  return entries.length > 0 ? entries.reduce((sum, [, n]) => sum + n, 0) : null;
}

const padded = (cells: string[], n: number): string[] => [...cells, ...Array<string>(Math.max(0, n - cells.length)).fill("—")].slice(0, n);

/** "+1,200", "−151" (a minus sign), or the language's "no change". */
const signed = (t: Catalogue, n: number): string => (n === 0 ? t.report.results.difference.noChange : `${n > 0 ? "+" : "−"}${commaInt(Math.abs(n))}`);
/** A share in percent, signed, with one decimal and no thousands separator, as the report has always written it ("−0.3", "+39900.0"); null when it rounds to 0.0. */
const signedShare = (pct: number): string | null => (Math.abs(pct) < 0.05 ? null : `${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}`);

/** The people a run stands for. */
const peopleOf = (run: ReportRun): number => (run.statsAgents.n_agents || 0) * (run.popScale || 1);

/**
 * Audit 2026-12-07: a report on several runs showed them side by side and the difference nowhere. Each other run against the
 * baseline: a run without interventions (see below which), else the first. Only runs of the same population and the same kind of count.
 */
function differences(t: Catalogue, runs: ReportRun[], labels: string[]): ReportBlock[] {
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
  const d = t.report.results.difference;
  const then = headlineStats(base.stats);
  const people = peopleOf(base);
  const rows = others.map(({ run, label }) => {
    const now = headlineStats(run.stats);
    const days = now.peak_day - then.peak_day;
    const peak = now.peak_infections - then.peak_infections;
    const total = now.total_infected - then.total_infected;
    const share = peak !== 0 && then.peak_infections > 0 ? signedShare((peak / then.peak_infections) * 100) : null;
    const points = total !== 0 && !base.stats.repeat_infections && people > 0 ? signedShare((total / people) * 100) : null;
    return [
      label,
      days === 0 ? d.sameDay : days > 0 ? d.later(days) : d.earlier(-days),
      share === null ? signed(t, peak) : d.share(signed(t, peak), share),
      points === null ? signed(t, total) : d.points(signed(t, total), points),
      signed(t, now.total_deaths - then.total_deaths),
    ];
  });
  const columns = [d.columns.run, d.columns.peakDay, d.columns.peakInfected, d.columns.infections, d.columns.deaths];
  return [{ kind: "table", caption: base.effectiveParams.interventions.length === 0 ? d.captionBare(labels[at]) : d.caption(labels[at]), columns, rows }];
}

/** Warnings that have their own note in the results (the "so far" marks and the count of die-outs). */
export const NOTED = ["unfinished", "most_died_out"];

/** The words of a check in a catalogue (report.checks), chosen by its evidence as the service chooses its title (epichat/sim/diagnostics.py); undefined for a check it has none for. */
function checkWords(t: Catalogue, check: Pick<Diagnostic, "id" | "evidence">): string | undefined {
  const checks: Record<string, string | { nobody: string; diedOut: string }> = t.report.checks;
  if (!Object.hasOwn(checks, check.id)) return undefined;
  const words = checks[check.id];
  return typeof words === "string" ? words : check.evidence?.seeds === 0 && check.evidence?.total_infected === 0 ? words.nobody : words.diedOut;
}

/**
 * Audit 2026-12-07: a warning that fired on a run, by the service's title with a small first letter. In another language
 * the catalogue's words, only where its English words are that title letter for letter: a check the catalogue does not
 * know, or whose title the service has since changed, keeps its title, in a note wholly English.
 */
function warningNote(t: Catalogue, run: ReportRun, check: Diagnostic): string {
  const title = `${check.title.charAt(0).toLowerCase()}${check.title.slice(1)}`;
  const words = checkWords(t, check);
  return words !== undefined && checkWords(en, check) === title ? t.report.results.warningOn(t.common.run(run.index), words) : en.report.results.warningOn(en.common.run(run.index), title);
}

/** The day runs began to count everyone infected at their peak and in their curve. */
const STORED_SINCE = new Date(Date.UTC(2026, 11, 7));

function results(t: Catalogue, runs: ReportRun[], labels: string[]): ReportBlock[] {
  const r = t.report.results;
  const names = (some: ReportRun[]): string[] => some.map((run) => t.common.run(run.index));
  const severity = runs.some((run) => run.stats.peak_hospital !== undefined);
  const extra = (["vaccine", "treatment", "testing", "cured_testing", "isolation"] as const).filter((type) => runs.some((run) => delivered(run, type) !== null));
  const columns = r.columns;
  const blocks: ReportBlock[] = [
    {
      kind: "table",
      caption: r.caption,
      // a library run's hospital and intensive-care peaks are two more columns, "—" for a run without them
      columns: [columns.run, columns.peakDay, columns.peakInfected, runs.every((run) => run.stats.repeat_infections) ? columns.perPerson : runs.some((run) => run.stats.repeat_infections) ? columns.someAgain : columns.attackRate, columns.deaths, ...(severity ? [columns.hospital, columns.icu] : []), ...extra.map((type) => columns.delivered[type])],
      rows: runs.map((run, i) => {
        const soFar = soFarCells(run.diagnostics);
        const cells = headline(t, run.stats, attackRatePct(run), { population: Math.round((run.statsAgents.n_agents || 0) * run.popScale) }).cells.map(({ id, value, range }) => {
          const text = range ? r.withRange(value, range) : value;
          return soFar.includes(id) ? r.soFar(text) : text;
        });
        return [labels[i], ...padded(cells, severity ? 6 : 4), ...extra.map((type) => { const n = delivered(run, type); return n === null ? "—" : commaInt(n); })];
      }),
    },
  ];
  blocks.push(...differences(t, runs, labels));
  // audit 2026-12-07: a warning that fired on a covered run stands beside its numbers, whatever the text says
  for (const run of runs) {
    for (const d of run.diagnostics ?? []) {
      if (d.severity === "warning" && !NOTED.includes(d.id)) blocks.push({ kind: "note", text: warningNote(t, run, d) });
    }
  }
  const open = runs.filter((run) => isUnfinished(run.diagnostics));
  if (open.length > 0) blocks.push({ kind: "note", text: r.endedEarly(names(open)) });
  // a run stored before 2026-12-07 counted the infectious only at its peak and in its curve
  const older = runs.filter((run) => run.stats.peak_infectious === undefined);
  if (older.length > 0 && older.length < runs.length) blocks.push({ kind: "note", text: r.olderRuns(names(older), longDate(t.locale, STORED_SINCE)) });
  // a compartmental run fitted to counts: its brackets are the range of its fit, not a lowest and highest (review, 2026-12-09)
  for (const run of runs) {
    if (run.stats.posterior && !run.stats.replicate_summary) blocks.push({ kind: "note", text: r.posterior(t.common.run(run.index), posteriorBrackets(t, run.stats.posterior)) });
  }
  // owner's test 2026-12-04: a run with replicates is reported by their means
  const averaged = runs.filter((run) => run.stats.replicate_summary);
  if (averaged.length > 0) {
    const means = averaged.filter((run) => run.stats.replicate_summary!.peak_day.median === undefined);
    blocks.push({ kind: "note", text: means.length > 0 ? r.mediansAndMeans(names(averaged), names(means), longDate(t.locale, STORED_SINCE)) : r.medians(names(averaged)) });
    for (const run of averaged) {
      const s = run.stats.replicate_summary!;
      if (s.died_out) blocks.push({ kind: "note", text: s.died_out === s.n ? r.allDiedOut(t.common.run(run.index), s.n) : r.diedOut(t.common.run(run.index), s.died_out, s.n) });
    }
  }
  const drawn = runs.flatMap((run, i) => (hasCurve(run) ? [{ run, line: figureLine(labels[i], run.series!.day, curve(run)!, band(run)) }] : []));
  const lines = drawn.map((d) => d.line);
  const bands = bandSentences(t, drawn.filter((d) => d.line.band).map((d) => d.run));
  // visualization round, 2026-12-08: the measures in place are shaded, and the runs are also drawn as cumulative infections (the
  // gap between two lines is the infections averted) and as the reproduction number over time
  const seen = new Set<string>();                         // the same measure in two runs is shaded and named once
  const spans = runs.flatMap((run) => (hasCurve(run) ? interventionSpans(t, run.effectiveParams, run.series!.day.at(-1) ?? 0).filter((span) => !seen.has(span.label) && Boolean(seen.add(span.label))).map((span) => ({ ...span, label: t.charts.compare.measureOfRun(run.index, span.label) })) : []));
  const shaded = spans.length > 0 ? [r.shaded(spans.map((span) => span.label))] : [];
  const withSpans = spans.length > 0 ? { spans } : {};
  // (a caption alone has no full stop, and keeps none before the measures shaded)
  const infected = bands.length > 0 ? t.notes.sentences([r.infected.first, ...bands, ...shaded]) : shaded.length > 0 ? r.infected.withShaded(shaded[0]) : r.infected.alone;
  if (lines.length > 0) blocks.push({ kind: "figure", id: "infected", caption: infected, xLabel: r.day, yLabel: r.infected.axis, lines, ...withSpans });
  const series = (key: string) => runs.flatMap((run, i) => (hasCurve(run) && Array.isArray(run.series![key]) && run.series![key].length === run.series!.day.length ? [figureLine(labels[i], run.series!.day, run.series![key])] : []));
  const cumulative = series("cum_infections");
  if (cumulative.length > 1) {
    blocks.push({ kind: "figure", id: "cumulative", caption: t.notes.sentences([r.cumulative.caption, ...shaded]), xLabel: r.day, yLabel: r.cumulative.axis, lines: cumulative, ...withSpans });
  }
  const rt = series("rt");
  if (rt.length > 0) {
    blocks.push({
      kind: "figure", id: "rt", xLabel: r.day, yLabel: r.rt.axis, lines: rt, ...withSpans, level: { value: 1, label: r.rt.level },
      caption: t.notes.sentences([r.rt.caption, ...(rt.length < lines.length ? [r.rt.missing] : []), ...shaded]),
    });
  }
  // a calibration: the counts against the fitted model, and what to keep in mind about the fit (the latest calibrated run's)
  const calibrated = runs.findLast((run) => run.stats.calibration);
  if (calibrated) {
    const c = calibrated.stats.calibration!;
    const mid = c.days.map((day) => day + c.period_days / 2);
    const run = t.common.run(calibrated.index);
    // one figure per fitted series (cases, deaths): their counts differ a hundredfold, so they do not share an axis
    fittedSeries(t, c).forEach((s, k) => {
      const band = s.low && s.high ? { lower: s.low, upper: s.high } : undefined;
      const named = t.parameters.calibration.series[s.name];
      blocks.push({
        kind: "figure", id: s.name === "cases" ? "calibration" : "calibration-deaths", xLabel: r.day, yLabel: t.results.fit.perPeriod(s.label, periodWord(t, c.period_days, false)),
        caption: t.notes.sentences([band ? r.calibration.captionBand(run, named) : r.calibration.caption(run, named), ...(k === 0 ? [t.results.fit.sentence(calibrationText(t, c))] : [])]),
        lines: [figureLine(t.results.fit.model, mid, s.expected, band), figureLine(s.label, mid, s.observed)],
      });
    });
    for (const note of calibrationNotes(t, c)) blocks.push({ kind: "note", text: note });
  }
  // by age group, for the latest run of a model split by age: the numbers, and the new infections a day of each group
  const aged = runs.findLast((run) => run.stats.by_age);
  if (aged) {
    const ages = aged.stats.by_age!;
    const label = labels[runs.indexOf(aged)];
    const table = byAgeRows(t, ages, Boolean(aged.stats.repeat_infections));
    blocks.push({ kind: "table", caption: t.notes.sentences([r.byAge.caption(label), byAgeNote(t, ages, Boolean(aged.stats.repeat_infections), Boolean(aged.stats.replicate_summary))]), columns: table.columns.map((column) => column.label), rows: table.rows });
    // (at most eight lines: a model with more groups has neighbours added together, as the Dashboard's chart does)
    const byGroup = hasCurve(aged) ? ageLines(t, aged.series!, ages.groups).flatMap((line) => (line.values.length === aged.series!.day.length ? [figureLine(line.label, aged.series!.day, line.values)] : [])) : [];
    if (byGroup.length > 1) blocks.push({ kind: "figure", id: "by-age", caption: r.byAge.figure(label), xLabel: r.day, yLabel: r.byAge.axis, lines: byGroup });
  }
  runs.forEach((run, i) => {
    if (!hasCurve(run)) blocks.push({ kind: "note", text: r.noCurve(labels[i]) });
  });
  return blocks;
}

/**
 * Live test 2026-11-21: one row per id, in the order the runs give them; a value every run shares once, otherwise each
 * run's ("Run 1: 500,000; Run 3: 100,000"), "—" for a run without the row.
 */
function mergeRows(t: Catalogue, perRun: { name: string; rows: ViewRow[] }[]): ViewRow[] {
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
    return { id, label: labels.get(id)!, value: values.every((v) => v === values[0]) ? values[0] : t.parameters.values.parts(perRun.map(({ name }, i) => t.report.modelled.ofRun(name, values[i]))) };
  });
}

/**
 * A table of settings. In a report not in English it names its two columns, which the Markdown heads it with; an English
 * document keeps none, as it always has, and the renderers take English's.
 */
const keyValues = (t: Catalogue, items: [string, string][]): ReportBlock =>
  t.locale === "en" ? { kind: "keyValues", items } : { kind: "keyValues", items, columns: [t.report.renderers.setting, t.report.renderers.value] };

/** Where the Population row goes: after the Country row, or after the Model row when there is none. */
function afterPlace(rows: ViewRow[]): number {
  const country = rows.findIndex((row) => row.id === "country");
  return (country >= 0 ? country : rows.findIndex((row) => row.id === "model")) + 1;
}

/**
 * Which data source a citation is from, by its name, which stays English (sourceOfCitation); a source EpiChat does not name
 * is a source in the report's language.
 */
function sourceOf(t: Catalogue, citation: string): string {
  const named = sourceOfCitation(citation);
  return named === en.parameters.populationView.source ? t.parameters.populationView.source : named;
}

function modelled(t: Catalogue, scenario: Scenario, name: string, runs: ReportRun[]): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const m = t.report.modelled;
  const label = t.parameters.scenario;
  const rowsFor = (p: SimParams, solver?: "ode" | "abm"): ViewRow[] => {
    const config = configView(p, scenario.disease);
    // audit 2026-12-07: in words, as the appendix has them, not as settings ("Epidemic", "0.329 years", "contact_reduction")
    const rows = configurationRows(t, config, approxR0(p), scenario.disease ? name : m.notNamed).map((row): ViewRow => {
      if (row.id === "interventions") return { ...row, value: parameterTable(t, [p]).find((r) => r.id === "interventions")?.values[0] ?? t.parameters.values.none };
      if (row.id === "country" && !config.country) return { ...row, value: m.notSet };
      // a compartmental run has the formula's R0 exactly, unless the formula itself is approximate (hybrid, Poisson contacts)
      // (one label for runs of both modes, the value saying which is approximate)
      if (row.id === "r0") return { ...row, label: m.r0, value: solver === "ode" && !r0IsApproximate(p) ? row.value : m.approx(row.value) };
      return row;
    });
    // how Starsim ran it: compartments (deterministic, one run) or agents on a network
    if (solver) rows.push({ id: "ran_as", label: label.ran_as, value: t.parameters.solvers[solver] });
    return rows;
  };
  // live test 2026-11-21: what the covered runs ran, not the configuration as it stands now
  const merged = runs.length > 0 ? mergeRows(t, runs.map((run) => ({ name: t.common.run(run.index), rows: rowsFor(run.effectiveParams, run.stats.solver) }))) : null;
  const rows = merged ?? (scenario.params ? rowsFor(scenario.params) : null);
  if (rows) {
    // round-1 spec 1: an area's population and where it came from (lib/tools/population.ts writes EpiChat's own words in
    // English: the user's is the report's); otherwise the country's total
    const view = populationView(scenario);
    if (view && !view.national && scenario.area) {
      const origin = view.origin === en.parameters.populationView.user ? m.userSet : view.origin;
      rows.splice(afterPlace(rows), 0, { id: "population", label: label.population, value: populationText(t, view.value, scenario.area.name, origin) });
    } else if (scenario.totalPopulation) rows.splice(afterPlace(rows), 0, { id: "population", label: label.population, value: commaInt(scenario.totalPopulation) });
    // Part 2, 7.7: the latest run's fit, after the R0 rows: what was asked for, what the search reached, in how many runs.
    const fit = runs.at(-1)?.stats.fit;
    if (fit) {
      const after = rows.map((row) => row.id === "r0").lastIndexOf(true) + 1;
      rows.splice(after, 0, { id: "fitted_to", label: label.fitted_to, value: m.fitted(fitText(t, fit.target, fit.wanted), fitValueText(t, fit.target, fit.achieved), fit.runs) });
    }
    // the latest calibrated run: what its R0 was fitted to and what the fit found
    const calibrated = runs.findLast((run) => run.stats.calibration);
    if (calibrated) {
      const after = rows.map((row) => row.id === "r0").lastIndexOf(true) + 1;
      rows.splice(after, 0, { id: "calibrated_to", label: label.calibrated_to, value: m.calibrated(calibrationText(t, calibrated.stats.calibration!), t.common.run(calibrated.index)) });
    }
    blocks.push(keyValues(t, rows.map((row): [string, string] => [row.label, row.value])));
  }
  if (scenario.dataSources.length > 0) {
    const s = m.sources;
    blocks.push({
      kind: "table",
      caption: s.caption,
      columns: [s.columns.source, s.columns.field, s.columns.value, s.columns.citation],
      rows: scenario.dataSources.map((f) => {
        const d = describeField(t, f.field, f.value);
        return [f.field.startsWith("ref:") ? s.literature : f.field.startsWith("web:") ? s.web : sourceOf(t, f.citation), d.label, d.value, f.citation];
      }),
    });
  }
  // a chosen literature reference is a row of that table, and still no real data
  if (!scenario.dataSources.some((f) => !f.field.startsWith("ref:") && !f.field.startsWith("web:"))) {
    const web = scenario.dataSources.some((f) => f.field.startsWith("web:"));
    blocks.push({ kind: "paragraph", text: web ? m.noDataWeb : m.noData });
  }
  return blocks;
}

/** The model's states and transitions as Starsim's own diagram gives them (the latest run's), as a table: what the Dashboard draws. */
function structure(t: Catalogue, runs: ReportRun[], labels: string[]): ReportBlock[] {
  const run = runs.findLast((r) => r.stats.diagram);
  if (!run) return [];
  const diagram = run.stats.diagram!;
  const s = t.report.structure;
  const label = labels[runs.indexOf(run)];
  // the names of the states and arrows in the report's language; Starsim's statement of a rate or duration stays as it is
  const rows = diagram.flows.map((flow) => { const words = flowWords(t, flow); return [words.name, words.from, words.to, flow.detail]; });
  const layout = layoutDiagram(t, diagram);
  const drawn: ReportBlock = {
    kind: "diagram", id: "model-diagram", width: layout.width, height: layout.height,
    caption: diagram.flows.some(isBackgroundDeath) ? s.diagramBirths(label) : s.diagram(label),
    nodes: layout.nodes.map((node) => ({ label: node.label, x: node.x, y: node.y, w: NODE.w, h: NODE.h })),
    arrows: layout.flows.map((flow) => ({ from: flow.from_xy, to: flow.to_xy, ...(flow.via_xy ? { via: flow.via_xy } : {}), label: flow.label, at: [flow.lx, flow.ly] as [number, number], anchor: labelAnchor(flow, layout.width), ...(flow.transmission ? { dashed: true as const } : {}) })),
  };
  // a model too large for the renderer's limits keeps its table and loses the drawing, not the whole Word or PDF export
  const fits = layout.nodes.length > 0 && layout.nodes.length <= DIAGRAM_LIMITS.nodes && layout.flows.length <= DIAGRAM_LIMITS.arrows && layout.width <= DIAGRAM_LIMITS.size && layout.height <= DIAGRAM_LIMITS.size;
  return [...(fits ? [drawn] : []), { kind: "table", caption: s.table(label), columns: [s.columns.transition, s.columns.from, s.columns.to, s.columns.rate], rows }];
}

/** Live test 2026-11-21: the version each covered run was stored with; one value when they agree, else grouped by run. */
function starsimText(t: Catalogue, runs: ReportRun[]): string {
  const a = t.report.appendix;
  const groups = new Map<string, number[]>();
  for (const run of runs) {
    const version = run.stats.starsim_version ?? a.notRecorded;
    groups.set(version, [...(groups.get(version) ?? []), run.index]);
  }
  if (groups.size === 0) return a.notRecorded;
  if (groups.size === 1) return [...groups.keys()][0];
  return t.parameters.values.parts([...groups].map(([version, indexes]) => a.version(version, t.quantities.names(indexes.map((i) => t.common.run(i))))));
}

/** A literature value's status: "ok" for one the database adopted, else the catalogue's words; a status it does not name, by its code. */
const statusText = (t: Catalogue, status: string): string =>
  status === "ok" ? t.report.appendix.literature.ok : (entryOf<string>(t.data.literature.status, status) ?? status.replace(/_/g, " "));

function appendix(t: Catalogue, runs: ReportRun[], labels: string[], literature: DiseasePayload | null): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const a = t.report.appendix;
  if (runs.length > 0) {
    // follow-up spec 8.5: the Parameters section's rows (core, and whatever a run changed from the defaults), not a fixed list of paths
    const table = parameterTable(t, runs.map((run) => run.effectiveParams));
    // owner's test 2026-12-04: initial cases that ran as something else (fewer than one agent, say) are shown as what ran
    const ran = runs.map((run) => seedRanAs(run.effectiveParams, run.popScale));
    const shown = (id: string, value: string | null, k: number): string => {
      const as = id === "initial_infections" ? ran[k] : null;
      return as && value !== null ? a.seedRanAs(value, as.agents, as.people) : (value ?? "—");
    };
    blocks.push({ kind: "table", caption: a.parameters.caption, columns: [a.parameters.parameter, ...labels], rows: table.map((row) => [row.label, ...row.values.map((value, k) => shown(row.id, value, k))]) });
    // a repair's error and the settings it changed stay as the service wrote them
    const repairs = runs.flatMap((run, i) => run.repairs.map((r) => [labels[i], String(r.attempt), r.error, (r.changes ?? []).map((c) => `${c.field}: ${fmtValue(c.from)} → ${fmtValue(c.to)}`).join("; ")]));
    const r = a.repairs;
    if (repairs.length > 0) blocks.push({ kind: "table", caption: r.caption, columns: [r.columns.run, r.columns.attempt, r.columns.error, r.columns.changes], rows: repairs });
  }
  if (literature) {
    // the consensus source stays as the database cites it
    const rows = Object.entries(literature.parameters).map(([name, p]) => [
      parameterLabel(t, name),
      p.typical !== undefined ? formatQuantity(t, p.typical, p.unit) : "—",
      p.min !== undefined && p.max !== undefined ? formatRange(t, p.min, p.max, p.unit) : "—",
      statusText(t, p.status),
      p.source ?? "—",
    ]);
    const columns = t.data.literature.columns;
    if (rows.length > 0) blocks.push({ kind: "table", caption: a.literature.caption, columns: [columns.parameter, columns.typical, columns.range, a.literature.status, a.literature.source], rows });
  }
  // EpiChat's build ("web", the web app) and Starsim are names, beside their versions
  blocks.push(keyValues(t, [["EpiChat", "web"], ["Starsim", starsimText(t, runs)], [a.format, String(DOCUMENT_VERSION)]]));
  return blocks;
}

/** Round-1 spec 1: an area scenario's limitations always say what stays national. */
function nationalBlock(t: Catalogue, scenario: Scenario): ReportBlock[] {
  const view = populationView(scenario);
  const note = view && scenario.countryIso3 ? nationalNote(t, view, scenario.countryIso3) : null;
  return note ? [{ kind: "paragraph", text: note }] : [];
}

/**
 * The report in the catalogue's language (multi-language stage 4): every word but the assistant's own, the citations, the
 * names of data sources, Starsim's statement of a rate or duration, and a repair's error and its field names.
 */
export function composeReport(input: ComposeInput, now: Date, t: Catalogue): ReportDocument {
  const name = diseaseOf(t, input.scenario, input.literature);
  const labels = runLabels(t, input.runs);
  // audit 2026-12-07: the scenario's decisions as the model lists them; the conversation's recap (other scenarios, results) only without them
  const decisions = input.narrative.decisions?.length ? input.narrative.decisions : input.recap;
  const section = (id: SectionId, blocks: ReportBlock[]): ReportSection => ({ id, heading: t.report.sections[id], blocks });
  return {
    version: DOCUMENT_VERSION,
    title: input.narrative.title?.trim() || scenarioTitle(t, input.scenario, name),
    subtitle: t.report.subtitle(input.version, longDate(t.locale, now)),
    generatedAt: now.toISOString(),
    language: t.locale,
    sections: [
      section("summary", narrativeBlocks(input.narrative.summary)),
      section("results", results(t, input.runs, labels)),
      section("meaning", narrativeBlocks(input.narrative.meaning)),
      section("modelled", [...modelled(t, input.scenario, name, input.runs), ...structure(t, input.runs, labels)]),
      section("decisions", decisions.length > 0 ? [{ kind: "bullets", items: decisions }] : [{ kind: "paragraph", text: t.report.decisions.none }]),
      section("limitations", [...narrativeBlocks(input.narrative.limitations), ...nationalBlock(t, input.scenario)]),
      section("next_steps", narrativeBlocks(input.narrative.next_steps)),
      section("appendix", appendix(t, input.runs, labels, input.literature)),
    ],
  };
}
