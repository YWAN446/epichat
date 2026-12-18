import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Chart } from "@/components/Chart";
import { CompareRuns } from "@/components/panel/CompareRuns";
import { bedsReference } from "@/components/panel/RunsSection";
import type { RunArtifact } from "@/lib/client/artifacts";
import { seriesFor, stackLines, viewsFor, yScale } from "@/lib/client/chart";
import { avertedTotals, baselineOf, compareDays, compareLines, compareSpans, compareViews, rtNote, rtNotes, type ComparedRun } from "@/lib/client/compare";
import { CHART_VIEWS } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { composeReport } from "@/lib/report/compose";
import { figureSvg } from "@/lib/report/svg";
import { validateParams, type SimParams } from "@/lib/sim/params";
import { renderIn } from "../helpers/i18n";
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
    const pile = stackLines(seriesFor(en, "compartments", { day: DAYS, n_susceptible: [90, 70, 40, 30, 25], n_infectious: [10, 25, 40, 20, 5], n_recovered: [0, 5, 20, 50, 70] }));
    expect(pile.map((area) => area.key)).toEqual(["n_susceptible", "n_infectious", "n_recovered"]);
    expect(pile[0].lower).toEqual([0, 0, 0, 0, 0]);
    expect(pile[1].lower).toEqual(pile[0].upper);
    expect(pile[2].upper).toEqual([100, 100, 100, 100, 100]);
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
    expect(bedsReference(en, payload)).toEqual({ value: 2800, label: "All hospital beds (2,800, for every cause)" });
    expect(bedsReference(en, { population: 2_000_000, data_sources: [] } as unknown as RunArtifact["payload"])).toBeUndefined();
    // review: a country without a beds figure has physicians per 1,000 in the same field, which are not beds
    expect(bedsReference(en, { population: 2_000_000, data_sources: [{ field: "treatment_capacity", value: 0.8, description: "physicians/1,000" }] } as unknown as RunArtifact["payload"])).toBeUndefined();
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
    expect(compareLines(en, "averted", [base, closed, other])).toEqual([expect.objectContaining({ index: 2, label: "Run 2 against Run 1", values: [0, 40, 250, 400, 300] })]);
    expect(avertedTotals([base, closed, other])).toEqual([{ index: 2, baseline: 1, averted: 300, share: 0.3 }]);
    expect(compareLines(en, "cumulative", [base, closed]).map((line) => line.label)).toEqual(["Run 1", "Run 2"]);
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
    expect(compareLines(en, "rt", [closed, { ...other, rtMissing: "long" }])).toEqual([]);
    expect(compareLines(en, "rt", [base, closed]).map((line) => line.index)).toEqual([1]);
  });
  it("draws every view over the longest run, and says which runs have no Rt and why (manual testing, 2026-12-15)", () => {
    const long: ComparedRun = { ...closed, index: 4, series: { ...closed.series, day: [0, 100, 200, 300, 3650] }, rtMissing: "long" };
    expect(compareDays([base, long])).toBe(3650);
    expect(compareDays([])).toBe(0);
    // the averted view draws only runs of the baseline's length: a longer run does not squeeze it (review)
    expect(compareDays([base, closed, long], "averted")).toBe(4);
    expect(compareDays([base, closed, long], "rt")).toBe(3650);
    expect(compareLines(en, "averted", [base, closed, long]).map((line) => line.index)).toEqual([2]);
    expect(rtNotes(en, [base, long, other])).toEqual([
      { index: 4, text: "Run 4 has no reproduction number: its model has many groups over a long run, and Rt would take too long to work out." },
      { index: 3, text: "Run 3 has no reproduction number." },
    ]);
    expect(rtNotes(en, [base])).toEqual([]);
    expect(rtNotes(en, [{ ...other, rtMissing: "starsim" }])).toEqual([{ index: 3, text: "Run 3 has no reproduction number." }]);
    expect(rtNote(en, "measures")).toBe("This run has no reproduction number (Rt) view: treatment, testing and isolation cut infections in a way Rt does not count.");
    expect(rtNote(en, "starsim")).toBe("This run has no reproduction number (Rt) view.");
    expect(rtNote(en, undefined)).toBeUndefined();
  });
  it("names each measure with its run, once", () => {
    expect(compareSpans(en, [base, closed, other]).map((span) => span.label)).toEqual(["Run 2: contact reduction, days 1 to 3"]);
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
    const blocks = composeReport({ ...FIXTURE, runs }, NOW, en).sections.find((s) => s.id === "results")!.blocks;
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
    const blocks = composeReport(FIXTURE, NOW, en).sections.find((s) => s.id === "results")!.blocks;
    expect(blocks.filter((b) => b.kind === "figure").map((b) => (b.kind === "figure" ? b.id : ""))).toEqual(["infected"]);
    expect(blocks.find((b) => b.kind === "figure" && b.id === "infected")).not.toHaveProperty("spans");
  });
});

describe("the comparison, the reasons for no Rt and the beds in every language (multi-language stage 2)", () => {
  const run = (index: number, cum: number[], params: SimParams, extra: Record<string, number[]> = {}): ComparedRun => ({ index, population: 10_000, params, series: { day: DAYS, n_infected: cum.map((v) => v / 2), new_infections: cum.map((v, i) => v - (cum[i - 1] ?? 0)), cum_infections: cum, ...extra } });
  const base = run(1, [10, 100, 400, 800, 1000], v2(), { rt: [2.5, 2, 1.5, 0.9, 0.6] });
  const closed = run(2, [10, 60, 150, 400, 700], v2([closure]));
  const worse = run(3, [10, 150, 600, 1000, 1200], v2([closure]));
  const artifact = (r: ComparedRun, replicates?: number): RunArtifact => ({ turnId: "t", index: r.index, effective: r.params, payload: { run_id: null, series: r.series, population: r.population, stats: r.rtMissing ? { rt_missing: r.rtMissing } : {}, ...(replicates ? { replicates: { n: replicates } } : {}) } } as unknown as RunArtifact);
  const page = (locale: (typeof LOCALES)[number], runs: RunArtifact[], initialView?: "infected" | "incidence" | "cumulative" | "averted" | "rt") =>
    renderIn(locale, createElement(CompareRuns, { runs, initialView })).replaceAll("&#x27;", "'");

  it.each(LOCALES)("in %s, gives the infections averted against the baseline, or the infections more, with and without a share", (locale) => {
    const t = catalogueFor(locale).charts.compare;
    const html = page(locale, [base, closed, worse].map((r) => artifact(r)));
    expect(html).toContain(`<li>${t.avertedShare(2, 1, 300, "30.0")}</li>`);
    expect(html).toContain(`<li>${t.moreShare(3, 1, 200, "20.0")}</li>`);
    // a baseline with no infections: no share to give
    const none = run(1, [0, 0, 0, 0, 0], v2());
    const html0 = page(locale, [none, run(2, [0, 0, 0, 0, 0], v2([closure])), run(3, [0, 5, 10, 20, 30], v2([closure]))].map((r) => artifact(r)));
    expect(html0).toContain(`<li>${t.averted(2, 1, 0)}</li>`);
    expect(html0).toContain(`<li>${t.more(3, 1, 30)}</li>`);
    // runs as agents: the numbers are of the one replicate drawn
    expect(html).not.toContain(t.byChance);
    expect(page(locale, [artifact(base, 3), artifact(closed, 3)])).toContain(`<li>${t.byChance}</li>`);
  });

  it.each(LOCALES)("in %s, names the runs, the views, the lines and the measures", (locale) => {
    const t = catalogueFor(locale);
    const c = t.charts.compare;
    const html = page(locale, [artifact(base), artifact(closed)]);
    expect(html).toContain(`<section aria-label="${c.title}"`);
    expect(html).toContain(`>${c.title}</h3>`);
    expect(html).toContain(`aria-label="${c.runsLabel}"`);
    expect(html).toContain(`aria-label="${c.viewsLabel}"`);
    for (const index of [1, 2]) expect(html).toContain(`>${t.common.run(index)}</button>`);
    for (const view of ["infected", "incidence", "cumulative", "averted", "rt"] as const) expect(html).toContain(`>${t.charts.compareViews[view]}</button>`);
    expect(html).toContain(`aria-label="${c.figure(t.charts.compareViews.infected, t.quantities.names([t.common.run(1), t.common.run(2)]))}"`);
    expect(html).toContain(`${t.charts.logScale}</label>`);
    expect(html).toContain(`<span>${t.common.days}</span>`);
    const measure = compareSpans(t, [base, closed])[0].label;
    expect(measure).toBe(c.measureOfRun(2, t.interventions.spans.days(t.interventions.spans.names.contact_reduction, 1, 3)));
    expect(html).toContain(`<span>${t.charts.shaded([measure])}</span>`);
    expect(compareLines(t, "averted", [base, closed]).map((line) => line.label)).toEqual([c.against(2, 1)]);
    expect(page(locale, [artifact(base), artifact(closed)], "averted")).toContain(`</span>${c.against(2, 1)}</span>`);
    expect(page(locale, [artifact(base), artifact(closed)], "rt")).toContain(`<span>${c.rtLevel}</span>`);
  });

  it.each(LOCALES)("in %s, says why there is nothing to draw", (locale) => {
    const c = catalogueFor(locale).charts.compare;
    const bare = (r: ComparedRun): ComparedRun => ({ ...r, series: { day: DAYS, cum_infections: r.series.cum_infections } });
    expect(page(locale, [{ ...base, series: { day: [] } }, { ...closed, series: { day: [] } }].map((r) => artifact(r)))).toContain(`>${c.pick}</p>`);
    expect(page(locale, [{ ...closed, rtMissing: "measures" }, { ...worse, rtMissing: "agents" }].map((r) => artifact(r)), "rt")).toContain(`>${c.noRt}</p>`);
    expect(page(locale, [bare(base), bare(closed)].map((r) => artifact(r)))).toContain(`>${c.nothing}</p>`);
  });

  it.each(LOCALES)("in %s, says why a run has no Rt, by the reason the simulation gives; a reason the page does not know is left out", (locale) => {
    const t = catalogueFor(locale);
    for (const reason of ["agents", "measures", "long"] as const) {
      expect(rtNote(t, reason)).toBe(t.charts.rt.thisRunBecause(t.charts.rt.missing[reason]));
      expect(rtNotes(t, [{ ...closed, rtMissing: reason }])).toEqual([{ index: 2, text: t.charts.rt.runBecause(2, t.charts.rt.missing[reason]) }]);
    }
    for (const unknown of ["starsim", "toString", "something_new"]) {
      expect(rtNote(t, unknown)).toBe(t.charts.rt.thisRun);
      expect(rtNotes(t, [{ ...closed, rtMissing: unknown }])).toEqual([{ index: 2, text: t.charts.rt.run(2) }]);
    }
    expect(rtNotes(t, [base, closed])).toEqual([{ index: 2, text: t.charts.rt.run(2) }]);
    expect(rtNote(t, undefined)).toBeUndefined();
    const html = page(locale, [artifact(base), artifact({ ...closed, rtMissing: "long" })], "rt");
    expect(html).toContain(`<li>${t.charts.rt.runBecause(2, t.charts.rt.missing.long)}</li>`);
  });

  it.each(LOCALES)("in %s, finds the hospital beds by the English description of the figure, and names them in the page's language", (locale) => {
    const t = catalogueFor(locale);
    const sources = (description: string) => ({ population: 2_000_000, data_sources: [{ field: "treatment_capacity", value: 1.4, description, citation: "World Bank" }] }) as unknown as RunArtifact["payload"];
    expect(bedsReference(t, sources("hospital beds/1,000"))).toEqual({ value: 2800, label: t.charts.reference.beds(2800) });
    expect(t.charts.reference.beds(2800)).toContain("2,800");
    expect(bedsReference(t, sources("physicians/1,000"))).toBeUndefined();
  });
});
