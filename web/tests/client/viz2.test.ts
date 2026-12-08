import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ByAgeTable } from "@/components/ByAgeTable";
import { Chart } from "@/components/Chart";
import { ModelDiagram } from "@/components/ModelDiagram";
import { byAgeRows } from "@/lib/client/byAge";
import { seriesFor, viewsFor } from "@/lib/client/chart";
import { flowWords, layoutDiagram, stateName } from "@/lib/client/diagram";
import { CHART_VIEWS } from "@/lib/enums";
import { composeReport } from "@/lib/report/compose";
import type { ByAge, ModelDiagram as Diagram } from "@/lib/sim/client";
import { FIXTURE } from "../report/fixture";

/** Visualization round 2, 2026-12-08: by age, each replicate, the model's diagram. */
const DAYS = [0, 1, 2, 3];
const flow = (from: string, to: string | null, name: string, detail = "5 days", transmission = false) => ({ from, to, name, detail, transmission });
const SEIRS: Diagram = { states: ["S", "I", "E", "R"], flows: [flow("S", "E", "infection", "91 per year × I", true), flow("E", "I", "onset"), flow("I", "R", "recovery", "6 days, p = 0.99"), flow("I", null, "death", "6 days, p = 0.01"), flow("R", "S", "waning", "200 days")] };
const COVID: Diagram = { states: ["S", "E", "INS", "ISy", "ISev", "ICr", "R"], flows: [flow("S", "E", "infection", "0.78 × (INS + 0.2 × ISy)", true), flow("E", "INS", "onset"), flow("INS", "ISy", "symptoms"), flow("INS", "R", "symptoms"), flow("ISy", "ISev", "severe"), flow("ISy", "R", "severe"), flow("ISev", "ICr", "critical"), flow("ISev", "R", "critical"), flow("ICr", "R", "outcome"), flow("ICr", null, "outcome")] };
const SEIAR: Diagram = { states: ["S", "I", "E", "A", "R"], flows: [flow("S", "E", "infection", "x", true), flow("E", "A", "onset"), flow("E", "I", "onset"), flow("I", "R", "recovery"), flow("A", "R", "asymp_recovery")] };
const AGES: ByAge = { groups: ["0-17", "18-64", "65+"], people: [1450, 3050, 500], infections: [1412, 3022, 421], deaths: [14, 30, 4] };

describe("the by-age view", () => {
  const series = { day: DAYS, n_infected: [1, 5, 9, 4], new_infections: [1, 4, 6, 2], new_infections_age0: [0, 2, 3, 1], new_infections_age1: [1, 2, 2, 1], new_infections_age2: [0, 0, 1, 0] };
  it("is offered only for a model split by age, with a line per group", () => {
    expect(viewsFor(series, CHART_VIEWS)).toContain("age");
    expect(viewsFor({ day: DAYS, n_infected: [1, 2, 3, 4] }, CHART_VIEWS)).not.toContain("age");
    expect(seriesFor("age", series, AGES.groups).map((line) => line.label)).toEqual(["Age 0-17", "Age 18-64", "Age 65+"]);
    expect(seriesFor("age", series).map((line) => line.label)).toEqual(["Age group 1", "Age group 2", "Age group 3"]);
    const html = renderToStaticMarkup(createElement(Chart, { series, view: "age", ageGroups: AGES.groups }));
    expect(html.match(/<path /g)).toHaveLength(3);
    expect(html).toContain("Age 65+");
  });
  it("lists each group's attack rate and deaths, or infections per person where people are infected again", () => {
    expect(byAgeRows(AGES, false)).toEqual({ columns: ["Age", "People", "Infections", "Attack rate", "Disease deaths"], rows: [["0-17", "1,450", "1,412", "97.4%", "14"], ["18-64", "3,050", "3,022", "99.1%", "30"], ["65+", "500", "421", "84.2%", "4"]] });
    expect(byAgeRows({ ...AGES, infections: [2900, 3022, 0], people: [1450, 3050, 0] }, true).rows.map((row) => row[3])).toEqual(["2.00", "0.99", "—"]);
    expect(renderToStaticMarkup(createElement(ByAgeTable, { ages: AGES }))).toContain("data-by-age");
  });
});

describe("the replicates view", () => {
  const series = { day: DAYS, n_infected: [1, 5, 9, 4], n_infected_rep0: [1, 3, 4, 2], n_infected_rep1: [1, 5, 9, 4], n_infected_rep2: [1, 8, 30, 6] };
  it("is offered for a run of several, and draws each run faint under the run shown", () => {
    expect(viewsFor(series, CHART_VIEWS)).toContain("replicates");
    expect(viewsFor({ day: DAYS, n_infected: [1, 2, 3, 4] }, CHART_VIEWS)).not.toContain("replicates");
    const html = renderToStaticMarkup(createElement(Chart, { series, view: "replicates", replicates: 30 }));
    expect(html.match(/data-replicate=/g)).toHaveLength(3);
    expect(html).toContain("Each of 3 of the 30 runs");
    expect(html).toContain("The run shown");
    expect(html).toContain(">30<");                                         // the axis reaches the highest replicate, not the run shown
    expect(html).not.toContain(">Run 1<");
    expect(renderToStaticMarkup(createElement(Chart, { series, view: "replicates", replicates: 3 }))).toContain("Each of 3 runs");
  });
});

describe("the model's diagram", () => {
  const rowsOf = (d: Diagram) => { const layout = layoutDiagram(d); const ys = [...new Set(layout.nodes.map((n) => n.y))].sort((a, b) => a - b); return ys.map((y) => layout.nodes.filter((n) => n.y === y).map((n) => n.id)); };
  it("puts the states top to bottom in the order of infection, whatever order they came in", () => {
    expect(rowsOf(SEIRS)).toEqual([["S"], ["E"], ["I"], ["R"]]);
    expect(rowsOf(COVID)).toEqual([["S"], ["E"], ["INS"], ["ISy"], ["ISev"], ["ICr"], ["R"]]);
    expect(rowsOf(SEIAR)).toEqual([["S"], ["E"], ["I", "A"], ["R"]]);
  });
  it("draws an arrow per transition, each of its kind, inside the picture", () => {
    for (const d of [SEIRS, COVID, SEIAR]) {
      const layout = layoutDiagram(d);
      expect(layout.flows).toHaveLength(d.flows.length);
      for (const node of layout.nodes) expect(node.x - 69 >= 0 && node.x + 69 <= layout.width && node.y + 14 <= layout.height).toBe(true);
      for (const f of layout.flows) {
        const numbers = f.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
        expect(numbers.every((v) => Number.isFinite(v))).toBe(true);
        expect(f.lx > 0 && f.lx < layout.width).toBe(true);
      }
    }
    const kinds = Object.fromEntries(layoutDiagram(SEIRS).flows.map((f) => [`${f.from}>${f.to}`, f.kind]));
    expect(kinds).toEqual({ "S>E": "next", "E>I": "next", "I>R": "next", "I>null": "death", "R>S": "back" });
  });
  it("names the states in plain words and lists each rate as Starsim states it", () => {
    expect([stateName("S"), stateName("ISev"), stateName("X9")]).toEqual(["Susceptible", "Severe (in hospital)", "X9"]);
    expect(flowWords({ from: "A", to: "R", name: "asymp_recovery" })).toEqual({ name: "asymp recovery", from: "Asymptomatic", to: "Recovered" });
    expect(flowWords({ from: "I", to: null, name: "death" }).to).toBe("Death");
    const html = renderToStaticMarkup(createElement(ModelDiagram, { diagram: SEIRS }));
    expect(html.match(/data-state=/g)).toHaveLength(4);
    expect(html.match(/data-flow=/g)).toHaveLength(5);
    expect(html.match(/stroke-dasharray="5 3"/g)).toHaveLength(1);
    expect(html).toContain("waning (Recovered → Susceptible): <span class=\"font-mono\">200 days</span>");
    if (process.env.VIZ_OUT) for (const [name, d] of [["seirs", SEIRS], ["covid", COVID], ["seiar", SEIAR]] as const) writeFileSync(`${process.env.VIZ_OUT}/${name}.html`, `<body style="--color-surface:#fff;--color-paper:#f7f3ec;--color-ink:#2d2622;--color-ink-soft:#6b625a;background:#f7f3ec;width:340px;font:12px sans-serif">${renderToStaticMarkup(createElement(ModelDiagram, { diagram: d }))}</body>`);
  });
});

describe("the report", () => {
  const NOW = new Date("2026-12-08T12:00:00Z");
  it("adds the table and figure by age, and the model's structure", () => {
    const days = FIXTURE.runs[0].series!.day;
    const runs = FIXTURE.runs.map((run, i) => (i === 0 && run.series ? { ...run, stats: { ...run.stats, by_age: AGES, diagram: SEIRS }, series: { ...run.series, new_infections_age0: days.map(() => 1), new_infections_age1: days.map(() => 2), new_infections_age2: days.map(() => 0) } } : run));
    const doc = composeReport({ ...FIXTURE, runs }, NOW);
    const results = doc.sections.find((s) => s.id === "results")!.blocks;
    const table = results.find((b) => b.kind === "table" && b.caption?.includes("by age group"));
    expect(table).toMatchObject({ columns: ["Age", "People", "Infections", "Attack rate", "Disease deaths"], rows: [["0-17", "1,450", "1,412", "97.4%", "14"], expect.any(Array), expect.any(Array)] });
    const figure = results.find((b) => b.kind === "figure" && b.id === "by-age");
    expect(figure?.kind === "figure" && figure.lines.map((l) => l.label)).toEqual(["Age 0-17", "Age 18-64", "Age 65+"]);
    const structure = doc.sections.find((s) => s.id === "modelled")!.blocks.find((b) => b.kind === "table" && b.caption?.startsWith("Model structure"));
    expect(structure).toMatchObject({ columns: ["Transition", "From", "To", "Rate or duration"], rows: expect.arrayContaining([["death", "Infectious", "Death", "6 days, p = 0.01"], ["waning", "Recovered", "Susceptible", "200 days"]]) });
  });
  it("adds none of them for runs without age groups or a diagram", () => {
    const doc = composeReport(FIXTURE, NOW);
    const all = doc.sections.flatMap((s) => s.blocks);
    expect(all.some((b) => b.kind === "table" && (b.caption?.includes("by age group") || b.caption?.startsWith("Model structure")))).toBe(false);
    expect(all.some((b) => b.kind === "figure" && b.id === "by-age")).toBe(false);
  });
});
