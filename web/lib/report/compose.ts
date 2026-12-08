/**
 * The report's document from the scenario, its runs, the recap, the literature
 * summaries, and the model's narrative (report spec, section 5). Pure: numbers
 * are formatted here, once, and the renderers never touch them again.
 */
import { SOLVER_LABELS, configurationRows, nationalNote, populationText, sourceOfCitation, countryName, describeField, fitText, fitValueText, formatQuantity, formatRange, parameterLabel } from "@/lib/client/format";
import { parameterTable } from "@/lib/client/parameters";
import type { ReportRun } from "@/lib/db/runs";
import { lookup } from "@/lib/disease/db";
import { DOCUMENT_VERSION, SECTION_HEADINGS, figureLine, narrativeBlocks, type ReportBlock, type ReportDocument, type ReportNarrative, type ReportSection, type SectionId } from "@/lib/report/document";
import { approxR0, type SimParams } from "@/lib/sim/params";
import { INFECTIONS_LABEL, headline, isUnfinished } from "@/lib/sim/headline";
import { commaInt, fmtValue, pyRound } from "@/lib/sim/pyformat";
import { seedRanAs } from "@/lib/sim/units";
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
  const years = scenario.params ? `, ${formatQuantity(scenario.params.run.sim_dur_years, "years")}` : "";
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

/** A replicate run's 10th and 90th percentiles of its curve, stored beside it as `<key>_p10` and `<key>_p90` (round-1 spec 6). */
function band(run: ReportRun): { lower: number[]; upper: number[] } | undefined {
  // a run stored before 2026-12-07 has the infectious under n_infected, and its band under n_infectious
  const key = Array.isArray(run.series?.[`${curveKey(run)}_p10`]) ? curveKey(run) : "n_infectious";
  const lower = run.series?.[`${key}_p10`];
  const upper = run.series?.[`${key}_p90`];
  return Array.isArray(lower) && Array.isArray(upper) ? { lower, upper } : undefined;
}

/** "Run 3", "Run 3 and Run 5", "Run 1, Run 3 and Run 5". */
const andList = (items: string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

const FIGURE_CAPTION = "People infected over time, every run";

/** Live test 2026-11-21: the caption says whose replicates a shaded band shows. */
function figureCaption(banded: ReportRun[]): string {
  if (banded.length === 0) return FIGURE_CAPTION;
  const whose = banded.map((run) => {
    const s = run.stats.replicate_summary;
    const n = s?.died_out && s.died_out < s.n ? s.n - s.died_out : run.effectiveParams.run.n_replicates;        // the band is over those that took off
    return typeof n === "number" && n > 1 ? `Run ${run.index}'s ${n} replicates${s?.died_out && s.died_out < s.n ? " that took off" : ""}` : `Run ${run.index}'s replicates`;
  });
  return `${FIGURE_CAPTION}. The shaded band is the 10th to 90th percentile of ${andList(whose)}.`;
}

/** Round-1 spec 4: a run's doses (or treatments) given, summed over its vaccine (or treatment) interventions; null when it has none. */
function delivered(run: ReportRun, type: "vaccine" | "treatment" | "testing" | "cured_testing"): number | null {
  const entries = Object.entries(run.stats.delivered ?? {}).filter(([name]) => name.startsWith(`${type}_`));
  return entries.length > 0 ? entries.reduce((sum, [, n]) => sum + n, 0) : null;
}

const padded = (cells: string[], n: number): string[] => [...cells, ...Array<string>(Math.max(0, n - cells.length)).fill("—")].slice(0, n);

/** Whether a run that ended before its epidemic did has this cell not final: the totals (cells 2 and 3), and the peak (0 and 1) while infections were still rising. */
function soFar(run: ReportRun, cell: number): boolean {
  const unfinished = isUnfinished(run.diagnostics);
  return cell < 4 && (unfinished === "rising" || (unfinished === "tail" && cell >= 2));
}

function results(runs: ReportRun[], labels: string[]): ReportBlock[] {
  const severity = runs.some((run) => run.stats.peak_hospital !== undefined);
  const extra = ([["vaccine", "Doses"], ["treatment", "Treatments given"], ["testing", "Tests"], ["cured_testing", "Cured after a positive test"]] as const).filter(([type]) => runs.some((run) => delivered(run, type) !== null));
  const blocks: ReportBlock[] = [
    {
      kind: "table",
      caption: "Results by run",
      // a library run's hospital and intensive-care peaks are two more columns, "—" for a run without them
      columns: ["Run", "Peak day", "Peak infected", runs.every((run) => run.stats.repeat_infections) ? INFECTIONS_LABEL : runs.some((run) => run.stats.repeat_infections) ? `Attack rate (${INFECTIONS_LABEL.toLowerCase()} where people can be infected again)` : "Attack rate", "Disease deaths", ...(severity ? ["Peak in hospital", "Peak in intensive care"] : []), ...extra.map(([, column]) => column)],
      rows: runs.map((run, i) => [labels[i], ...padded(headline(run.stats, attackRatePct(run)).cells.map(({ value, range }, c) => `${range ? `${value} (${range})` : value}${soFar(run, c) ? " so far" : ""}`), severity ? 6 : 4),
        ...extra.map(([type]) => { const n = delivered(run, type); return n === null ? "—" : commaInt(n); })]),
    },
  ];
  const open = runs.filter((run) => isUnfinished(run.diagnostics));
  if (open.length > 0) blocks.push({ kind: "note", text: `${andList(open.map((run) => `Run ${run.index}`))} ended before the epidemic did: the numbers marked "so far" are not final.` });
  // a run stored before 2026-12-07 counted the infectious only at its peak and in its curve
  const older = runs.filter((run) => run.stats.peak_infectious === undefined);
  if (older.length > 0 && older.length < runs.length) {
    blocks.push({ kind: "note", text: `${andList(older.map((run) => `Run ${run.index}`))}: the peak and the curve count the infectious only (runs before 7 December 2026); the other runs count everyone infected, the exposed included.` });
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
  if (lines.length > 0) blocks.push({ kind: "figure", id: "infected", caption, xLabel: "Day", yLabel: "People infected", lines });
  runs.forEach((run, i) => {
    if (!hasCurve(run)) blocks.push({ kind: "note", text: `${labels[i]}'s curve is not available.` });
  });
  return blocks;
}

/**
 * Live test 2026-11-21: one row per label, in the order the runs give them; a value every run shares once, otherwise each
 * run's ("Run 1: 500,000; Run 3: 100,000"), "—" for a run without the row.
 */
function mergeRows(perRun: { name: string; rows: [string, string][] }[]): [string, string][] {
  const labels: string[] = [];
  for (const { rows } of perRun) {
    rows.forEach(([label], j) => {
      if (labels.includes(label)) return;
      labels.splice(j > 0 ? labels.indexOf(rows[j - 1][0]) + 1 : 0, 0, label);
    });
  }
  return labels.map((label) => {
    const values = perRun.map(({ rows }) => rows.find(([l]) => l === label)?.[1] ?? "—");
    return [label, values.every((v) => v === values[0]) ? values[0] : perRun.map(({ name }, i) => `${name}: ${values[i]}`).join("; ")];
  });
}

function modelled(scenario: Scenario, name: string, runs: ReportRun[]): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const rowsFor = (p: SimParams, solver?: "ode" | "abm"): [string, string][] => {
    const rows = configurationRows(configView(p, scenario.disease), approxR0(p), name);
    // how Starsim ran it: compartments (deterministic, one run) or agents on a network
    if (solver) rows.push(["Ran as", SOLVER_LABELS[solver]]);
    return rows;
  };
  // live test 2026-11-21: what the covered runs ran, not the configuration as it stands now
  const merged = runs.length > 0 ? mergeRows(runs.map((run) => ({ name: `Run ${run.index}`, rows: rowsFor(run.effectiveParams, run.stats.solver) }))) : null;
  const rows = merged ?? (scenario.params ? rowsFor(scenario.params) : null);
  if (rows) {
    // round-1 spec 1: an area's population and where it came from; otherwise the country's total
    const view = populationView(scenario);
    if (view && !view.national && scenario.area) rows.splice(3, 0, ["Population", populationText(view.value, scenario.area.name, view.origin)]);
    else if (scenario.totalPopulation) rows.splice(3, 0, ["Population", commaInt(scenario.totalPopulation)]);
    // Part 2, 7.7: the latest run's fit, after the R0 rows: what was asked for, what the search reached, in how many runs.
    const fit = runs.at(-1)?.stats.fit;
    if (fit) {
      const after = rows.map(([label]) => label.startsWith("R₀")).lastIndexOf(true) + 1;
      rows.splice(after, 0, ["Fitted to", `${fitText(fit.target, fit.wanted)} (reached ${fitValueText(fit.target, fit.achieved)} in ${fit.runs} runs)`]);
    }
    blocks.push({ kind: "keyValues", items: rows });
  }
  if (scenario.dataSources.length > 0) {
    blocks.push({
      kind: "table",
      caption: "Data sources",
      columns: ["Source", "Field", "Value", "Citation"],
      rows: scenario.dataSources.map((f) => {
        const d = describeField(f.field, f.value);
        return [f.field.startsWith("ref:") ? "Literature" : f.field.startsWith("web:") ? "Web" : sourceOfCitation(f.citation), d.label, d.value, f.citation];
      }),
    });
  }
  // a chosen literature reference is a row of that table, and still no real data
  if (!scenario.dataSources.some((f) => !f.field.startsWith("ref:") && !f.field.startsWith("web:"))) {
    const web = scenario.dataSources.some((f) => f.field.startsWith("web:"));
    blocks.push({ kind: "paragraph", text: web ? "No real data was fetched; every value is a web-sourced value the user confirmed, a literature value or an assumption." : "No real data was fetched; every value is a literature value or an assumption." });
  }
  return blocks;
}

/** Live test 2026-11-21: the version each covered run was stored with; one value when they agree, else grouped by run. */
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
    const table = parameterTable(runs.map((run) => run.effectiveParams));
    // owner's test 2026-12-04: initial cases that ran as something else (fewer than one agent, say) are shown as what ran
    const ran = runs.map((run) => seedRanAs(run.effectiveParams, run.popScale));
    const shown = (label: string, value: string | null, k: number): string => {
      const as = label === "Initial infections" && value !== null ? ran[k] : null;
      return as ? `${value} asked; ran as ${commaInt(as.agents)} ${as.agents === 1 ? "agent" : "agents"}, about ${commaInt(as.people)} people` : (value ?? "—");
    };
    blocks.push({ kind: "table", caption: "Effective parameters", columns: ["Parameter", ...labels], rows: table.map((row) => [row.label, ...row.values.map((value, k) => shown(row.label, value, k))]) });
    const repairs = runs.flatMap((run, i) => run.repairs.map((r) => [labels[i], String(r.attempt), r.error, (r.changes ?? []).map((c) => `${c.field}: ${fmtValue(c.from)} → ${fmtValue(c.to)}`).join("; ")]));
    if (repairs.length > 0) blocks.push({ kind: "table", caption: "Repairs", columns: ["Run", "Attempt", "Error", "Changes"], rows: repairs });
  }
  if (literature) {
    const rows = Object.entries(literature.parameters).map(([name, p]) => [
      parameterLabel(name),
      p.typical !== undefined ? formatQuantity(p.typical, p.unit) : "—",
      p.min !== undefined && p.max !== undefined ? formatRange(p.min, p.max, p.unit) : "—",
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
  const note = view && scenario.countryIso3 ? nationalNote(view, scenario.countryIso3) : null;
  return note ? [{ kind: "paragraph", text: note }] : [];
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function composeReport(input: ComposeInput, now: Date): ReportDocument {
  const name = diseaseName(input.scenario, input.literature);
  const labels = runLabels(input.runs);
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
      section("modelled", modelled(input.scenario, name, input.runs)),
      section("decisions", input.recap.length > 0 ? [{ kind: "bullets", items: input.recap }] : [{ kind: "paragraph", text: "The conversation recorded no decisions." }]),
      section("limitations", [...narrativeBlocks(input.narrative.limitations), ...nationalBlock(input.scenario)]),
      section("next_steps", narrativeBlocks(input.narrative.next_steps)),
      section("appendix", appendix(input.runs, labels, input.literature)),
    ],
  };
}
