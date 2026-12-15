import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Chart } from "@/components/Chart";
import { CompareRuns } from "@/components/panel/CompareRuns";
import { bedsReference } from "@/components/panel/RunsSection";
import type { RunArtifact } from "@/lib/client/artifacts";
import { seriesFor, stackLines, viewsFor, yScale } from "@/lib/client/chart";
import { avertedTotals, baselineOf, compareDays, compareLines, compareSpans, compareViews, rtNote, rtNotes, type ComparedRun } from "@/lib/client/compare";
import { interventionSpans } from "@/lib/client/spans";
import { CHART_VIEWS } from "@/lib/enums";
import { composeReport } from "@/lib/report/compose";
import { figureSvg } from "@/lib/report/svg";
import { validateParams, type SimParams } from "@/lib/sim/params";
import { FIXTURE } from "../report/fixture";

/** Visualization round, 2026-12-08. */
const v2 = (interventions: unknown[] = []): SimParams => {
  const r = validateParams({ schema_version: 2, disease: { model: "sir" }, interventions, run: { sim_dur_years: 0.5 } });
  if (!r.ok) throw new Error(r.error);
  return r.params;
};
const DAYS = [0, 1, 2, 3, 4];
const closure = { type: "contact_reduction", scale: 0.5, start_day: 1, end_day: 3 };

describe("the y axis", () => {
  it("is linear from 0, or log from 1 in powers of ten", () => {
    expect(yScale(900, false)).toMatchObject({ ticks: [0, 250, 500, 750, 1000], top: 1000 });
    const log = yScale(4200, true);
    expect(log.ticks).toEqual([1, 10, 100, 1000, 10000]);
    expect([log.at(0), log.at(1), log.at(100), log.top]).toEqual([0, 0, 2, 4]);
    expect(yScale(3e9, true).ticks).toEqual([1, 100, 10000, 1e6, 1e8, 1e10]);
    expect(yScale(0, true).ticks).toEqual([1, 10]);
  });
});

describe("stacked compartments", () => {
  it("piles the lines so the top is the population", () => {
    const pile = stackLines(seriesFor("compartments", { day: DAYS, n_susceptible: [90, 70, 40, 30, 25], n_infectious: [10, 25, 40, 20, 5], n_recovered: [0, 5, 20, 50, 70] }));
    expect(pile.map((area) => area.key)).toEqual(["n_susceptible", "n_infectious", "n_recovered"]);
    expect(pile[0].lower).toEqual([0, 0, 0, 0, 0]);
    expect(pile[1].lower).toEqual(pile[0].upper);
    expect(pile[2].upper).toEqual([100, 100, 100, 100, 100]);
  });
});

describe("the measures of a run as spans", () => {
  it("gives a span to each measure with a window, and none to those that act all along", () => {
    const spans = interventionSpans(v2([closure, { type: "transmission_reduction", scale: 0.2, start_day: 100 }, { type: "seasonality", scale: 0.3 }, { type: "behavior_response", scale: 0.5 },
      { type: "vaccine", coverage: 0.5, start_day: 20, end_day: 60 }, { type: "contact_reduction", layer: "all", scale: 0.2, start_day: 400 }]), 182);
    expect(spans).toEqual([
      { start: 1, end: 3, label: "contact reduction, days 1 to 3" },
      { start: 100, end: 182, label: "transmission reduction, days 100 to 182 (to the end)" },
      { start: 20, end: 60, label: "vaccination, days 20 to 60" },
    ]);
    expect(interventionSpans(null, 100)).toEqual([]);
    expect(interventionSpans({ disease: {} } as never, 100)).toEqual([]);                    // stored parameters of an older shape
    // review: a behaviour response or routine vaccination is shaded only when it was given a window
    expect(interventionSpans(v2([{ type: "behavior_response", scale: 0.5, start_day: 30, end_day: 90 }, { type: "vaccine", kind: "routine", coverage: 0.9 }]), 182).map((s) => s.label)).toEqual(["behaviour response, days 30 to 90"]);
  });
});

describe("the chart's options", () => {
  const series = { day: DAYS, n_infected: [1, 10, 100, 1000, 500], n_susceptible: [9000, 8000, 6000, 3000, 2000], n_infectious: [1, 10, 100, 1000, 500], n_recovered: [0, 5, 50, 500, 2000], n_hospital: [0, 1, 5, 20, 10], n_icu: [0, 0, 1, 4, 2], rt: [2.5, 2.2, 1.6, 0.9, 0.6] };
  const html = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(Chart, { series, view: "infected", ...props } as never));
  it("offers Rt only for a run that carries it", () => {
    expect(viewsFor(series, CHART_VIEWS)).toContain("rt");
    expect(viewsFor({ day: DAYS, n_infected: [1, 2, 3, 4, 5] }, CHART_VIEWS)).not.toContain("rt");
  });
  it("draws a log axis in powers of ten", () => {
    const log = html({ log: true });
    expect(log).toContain(">1k<");
    expect(log).toContain(">10<");
    expect(html({})).not.toContain(">10<");
  });
  it("shades the measures and names them", () => {
    const shaded = html({ spans: [{ start: 1, end: 3, label: "contact reduction, days 1 to 3" }] });
    expect(shaded).toContain('data-span="contact reduction, days 1 to 3"');
    expect(shaded).toContain("Shaded: contact reduction, days 1 to 3");
    expect(html({})).not.toContain("data-span");
  });
  it("piles the compartments as areas, with no log axis", () => {
    const stacked = html({ view: "compartments", stacked: true, log: true });
    expect(stacked.match(/data-area=/g)).toHaveLength(3);
    expect(stacked).toContain(">10k<");                                    // the top is the population, not the largest compartment
    expect(html({ view: "compartments" })).not.toContain("data-area");
  });
  it("draws Rt with its line at 1 on a plain axis", () => {
    const rt = html({ view: "rt", log: true });
    expect(rt).toContain('data-reference="Rt = 1: each case infects one other"');
    expect(rt).toContain(">3<");
  });
  it("draws the beds beside the people in hospital, or names them when far above", () => {
    expect(html({ view: "hospital", reference: { value: 60, label: "All hospital beds (60, for every cause)" } })).toContain('data-reference="All hospital beds (60, for every cause)"');
    const far = html({ view: "hospital", reference: { value: 5000, label: "All hospital beds (5,000, for every cause)" } });
    expect(far).not.toContain("data-reference");
    expect(far).toContain("All hospital beds (5,000, for every cause) (above the chart)");
  });
  it("reads the beds from the run's data sources and population", () => {
    const payload = { population: 2_000_000, data_sources: [{ field: "treatment_capacity", value: 1.4, description: "hospital beds/1,000", citation: "World Bank" }] } as unknown as RunArtifact["payload"];
    expect(bedsReference(payload)).toEqual({ value: 2800, label: "All hospital beds (2,800, for every cause)" });
    expect(bedsReference({ population: 2_000_000, data_sources: [] } as unknown as RunArtifact["payload"])).toBeUndefined();
    // review: a country without a beds figure has physicians per 1,000 in the same field, which are not beds
    expect(bedsReference({ population: 2_000_000, data_sources: [{ field: "treatment_capacity", value: 0.8, description: "physicians/1,000" }] } as unknown as RunArtifact["payload"])).toBeUndefined();
  });
});

describe("runs compared", () => {
  const run = (index: number, cum: number[], params: SimParams, extra: Record<string, number[]> = {}, population = 10_000): ComparedRun => ({ index, population, params, series: { day: DAYS, n_infected: cum.map((v) => v / 2), new_infections: cum.map((v, i) => v - (cum[i - 1] ?? 0)), cum_infections: cum, ...extra } });
  const base = run(1, [10, 100, 400, 800, 1000], v2(), { rt: [2.5, 2, 1.5, 0.9, 0.6] });
  const closed = run(2, [10, 60, 150, 400, 700], v2([closure]));
  const other = run(3, [10, 50, 90, 120, 130], v2([closure]), {}, 50_000);
  it("takes the run without measures as the baseline, wherever it is", () => {
    expect(baselineOf([closed, base])?.index).toBe(1);
    expect(baselineOf([closed, other])?.index).toBe(2);
  });
  it("gives the infections averted over time and by the end, for runs of the same people only", () => {
    expect(compareLines("averted", [base, closed, other])).toEqual([expect.objectContaining({ index: 2, label: "Run 2 against Run 1", values: [0, 40, 250, 400, 300] })]);
    expect(avertedTotals([base, closed, other])).toEqual([{ index: 2, baseline: 1, averted: 300, share: 0.3 }]);
    expect(compareLines("cumulative", [base, closed]).map((line) => line.label)).toEqual(["Run 1", "Run 2"]);
  });
  it("subtracts only runs of the same model that ran to the end (review)", () => {
    const seir = { ...closed, params: { ...closed.params!, disease: { ...closed.params!.disease, model: "seir" } } as SimParams };
    expect(avertedTotals([base, seir])).toEqual([]);
    expect(avertedTotals([base, { ...closed, whole: false }])).toEqual([]);
    expect(avertedTotals([{ ...base, whole: false }, closed])).toEqual([]);
    expect(avertedTotals([base, { ...closed, repeats: true }])).toEqual([]);
  });
  it("offers Rt and the averted view only when the runs have them", () => {
    expect(compareViews([base, closed])).toEqual(["infected", "incidence", "cumulative", "averted", "rt"]);
    expect(compareViews([closed, other])).toEqual(["infected", "incidence", "cumulative"]);
    // no run has Rt, and one says why: the view is offered, to say so (review, 2026-12-15)
    expect(compareViews([closed, { ...other, rtMissing: "long" }])).toEqual(["infected", "incidence", "cumulative", "rt"]);
    expect(compareLines("rt", [closed, { ...other, rtMissing: "long" }])).toEqual([]);
    expect(compareLines("rt", [base, closed]).map((line) => line.index)).toEqual([1]);
  });
  it("draws every view over the longest run, and says which runs have no Rt and why (manual testing, 2026-12-15)", () => {
    const long: ComparedRun = { ...closed, index: 4, series: { ...closed.series, day: [0, 100, 200, 300, 3650] }, rtMissing: "long" };
    expect(compareDays([base, long])).toBe(3650);
    expect(compareDays([])).toBe(0);
    // the averted view draws only runs of the baseline's length: a longer run does not squeeze it (review)
    expect(compareDays([base, closed, long], "averted")).toBe(4);
    expect(compareDays([base, closed, long], "rt")).toBe(3650);
    expect(compareLines("averted", [base, closed, long]).map((line) => line.index)).toEqual([2]);
    expect(rtNotes([base, long, other])).toEqual([
      "Run 4 has no reproduction number: its model has many groups over a long run, and Rt would take too long to work out.",
      "Run 3 has no reproduction number.",
    ]);
    expect(rtNotes([base])).toEqual([]);
    expect(rtNotes([{ ...other, rtMissing: "starsim" }])).toEqual(["Run 3 has no reproduction number."]);
    expect(rtNote("measures")).toBe("This run has no reproduction number (Rt) view: treatment, testing and isolation cut infections in a way Rt does not count.");
    expect(rtNote("starsim")).toBe("This run has no reproduction number (Rt) view.");
    expect(rtNote(undefined)).toBeUndefined();
  });
  it("names each measure with its run, once", () => {
    expect(compareSpans([base, closed, other]).map((span) => span.label)).toEqual(["Run 2: contact reduction, days 1 to 3"]);
  });
  it("renders the picked runs with the averted line under the chart, and nothing for one run", () => {
    const artifact = (r: ComparedRun): RunArtifact => ({ turnId: "t", index: r.index, effective: r.params, payload: { run_id: null, series: r.series, population: r.population, stats: {} } } as unknown as RunArtifact);
    const html = renderToStaticMarkup(createElement(CompareRuns, { runs: [artifact(base), artifact(closed)] }));
    expect(html.match(/data-run=/g)).toHaveLength(2);
    expect(html).toContain("Run 2 against Run 1: 300 infections averted (30.0% fewer)");
    expect(html).toContain('data-span="Run 2: contact reduction, days 1 to 3"');
    expect(renderToStaticMarkup(createElement(CompareRuns, { runs: [artifact(base)] }))).toBe("");
  });
  it("draws the Rt view over the longest run and says under it which run has none and why (manual testing, 2026-12-15)", () => {
    const artifact = (r: ComparedRun): RunArtifact => ({ turnId: "t", index: r.index, effective: r.params, payload: { run_id: null, series: r.series, population: r.population, stats: r.rtMissing ? { rt_missing: r.rtMissing } : {} } } as unknown as RunArtifact);
    const long: ComparedRun = { ...closed, index: 4, series: { ...closed.series, day: [0, 100, 200, 300, 3650] }, rtMissing: "long" };
    const html = renderToStaticMarkup(createElement(CompareRuns, { runs: [artifact(base), artifact(long)], initialView: "rt" }));
    expect(html.match(/data-run=/g)).toHaveLength(1);                                    // Run 1's line alone
    expect(html).toContain("Run 4 has no reproduction number: its model has many groups over a long run, and Rt would take too long to work out.");
    expect(html).toMatch(/>3000<\/text>/);                                               // the axis runs to the ten years
    // in another view the sentence is not shown
    expect(renderToStaticMarkup(createElement(CompareRuns, { runs: [artifact(base), artifact(long)] }))).not.toContain("has no reproduction number");
    // no run has Rt: the view is there to say why, with no chart
    const none = renderToStaticMarkup(createElement(CompareRuns, { runs: [artifact({ ...closed, rtMissing: "measures" }), artifact(long)], initialView: "rt" }));
    expect(none).toContain("None of these runs has a reproduction number.");
    expect(none).toContain("Run 2 has no reproduction number: treatment, testing and isolation cut infections in a way Rt does not count.");
    expect(none).not.toContain("<svg");
  });
});

describe("the report's figures", () => {
  const NOW = new Date("2026-12-08T12:00:00Z");
  it("shades the measures, and adds cumulative infections and Rt", () => {
    const days = FIXTURE.runs[0].series!.day;
    const runs = FIXTURE.runs.map((run, i) => (run.series ? {
      ...run,
      effectiveParams: i === 1 ? { ...run.effectiveParams, interventions: v2([{ ...closure, start_day: 30, end_day: 90 }]).interventions } : run.effectiveParams,
      series: { ...run.series, cum_infections: days.map((d) => d * (i + 1)), ...(i === 0 ? { rt: days.map((d) => 2.5 - d / 200) } : {}) },
    } : run));
    const blocks = composeReport({ ...FIXTURE, runs }, NOW).sections.find((s) => s.id === "results")!.blocks;
    const figure = (id: string) => { const b = blocks.find((block) => block.kind === "figure" && block.id === id); if (b?.kind !== "figure") throw new Error(id); return b; };
    expect(figure("infected").spans).toEqual([expect.objectContaining({ start: 30, end: 90, label: expect.stringMatching(/^Run \d+.*: contact reduction, days 30 to 90$/) })]);
    expect(figure("infected").caption).toContain("Shaded: ");
    expect(figure("cumulative").lines).toHaveLength(2);
    expect(figure("cumulative").caption).toContain("Between two runs of the same population and model, the gap between their lines on a day is the infections averted by then");
    expect(figure("rt")).toMatchObject({ level: { value: 1, label: "Rt = 1" }, lines: [expect.objectContaining({ y: expect.arrayContaining([2.5]) })] });
    expect(figure("rt").caption).toContain("Not available for every run");
    const svg = figureSvg(figure("rt"));
    expect(svg).toContain("stroke-dasharray");
    expect(svg).toContain(">Rt = 1<");
    expect(svg).toContain('fill-opacity="0.07"');
    expect(svg).toContain(">3<");
  });
  it("adds none of them to a report whose runs have no measures, cumulative series or Rt", () => {
    const blocks = composeReport(FIXTURE, NOW).sections.find((s) => s.id === "results")!.blocks;
    expect(blocks.filter((b) => b.kind === "figure").map((b) => (b.kind === "figure" ? b.id : ""))).toEqual(["infected"]);
    expect(blocks.find((b) => b.kind === "figure" && b.id === "infected")).not.toHaveProperty("spans");
  });
});
