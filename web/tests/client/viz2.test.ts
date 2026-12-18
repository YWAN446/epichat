import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ByAgeTable } from "@/components/ByAgeTable";
import { Chart } from "@/components/Chart";
import { ModelDiagram } from "@/components/ModelDiagram";
import { RunSummary } from "@/components/RunSummary";
import { byAgeNote, byAgeRows } from "@/lib/client/byAge";
import { ageLines, runViews, seriesFor, viewsFor } from "@/lib/client/chart";
import { flowWords, layoutDiagram, stateName } from "@/lib/client/diagram";
import { CHART_VIEWS } from "@/lib/enums";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";
import { composeReport } from "@/lib/report/compose";
import { renderHtml } from "@/lib/report/html";
import { renderMarkdown } from "@/lib/report/markdown";
import { diagramSvg } from "@/lib/report/svg";
import type { ByAge, ModelDiagram as Diagram } from "@/lib/sim/client";
import { renderIn } from "../helpers/i18n";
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
    expect(seriesFor(en, "age", series, AGES.groups).map((line) => line.label)).toEqual(["Age 0-17", "Age 18-64", "Age 65+"]);
    expect(seriesFor(en, "age", series).map((line) => line.label)).toEqual(["Age group 1", "Age group 2", "Age group 3"]);
    const html = renderToStaticMarkup(createElement(Chart, { series, view: "age", ageGroups: AGES.groups }));
    expect(html.match(/<path /g)).toHaveLength(3);
    expect(html).toContain("Age 65+");
  });
  it("adds neighbouring groups together past eight, so each line keeps a colour", () => {
    const groups = ["0", "1-4", "5-9", "10-14", "15-19", "20-39", "40-49", "50-59", "60-64", "65-69", "70-79", "80-84", "85+"];
    const many = Object.fromEntries([["day", DAYS], ...groups.map((_, k) => [`new_infections_age${k}`, DAYS.map(() => k + 1)])]);
    const lines = ageLines(en, many, groups);
    expect(lines.map((line) => line.label)).toEqual(["Age 0-4", "Age 5-14", "Age 15-39", "Age 40-59", "Age 60-69", "Age 70-84", "Age 85+"]);
    expect(lines.map((line) => line.values[0])).toEqual([3, 7, 11, 15, 19, 23, 13]);
    expect(ageLines(en, series, AGES.groups).map((line) => line.label)).toEqual(["Age 0-17", "Age 18-64", "Age 65+"]);
  });
  it("lists each group's attack rate and deaths, or infections per person where people are infected again", () => {
    expect(byAgeRows(en, AGES, false)).toEqual({ columns: [{ id: "age", label: "Age" }, { id: "people", label: "People" }, { id: "infections", label: "Infections" }, { id: "rate", label: "Attack rate" }, { id: "deaths", label: "Disease deaths" }], rows: [["0-17", "1,450", "1,412", "97.4%", "14"], ["18-64", "3,050", "3,022", "99.1%", "30"], ["65+", "500", "421", "84.2%", "4"]] });
    expect(byAgeRows(en, { ...AGES, infections: [2900, 3022, 0], people: [1450, 3050, 0] }, true).rows.map((row) => row[3])).toEqual(["2.00", "0.99", "—"]);
    // review: a group people age into can have more infections than it had people; the share is shown as it is, and explained
    const over = { ...AGES, infections: [1412, 3022, 515] };
    expect(byAgeRows(en, over, false).rows[2][3]).toBe("103.0%");
    expect(byAgeNote(en, over, false)).toContain("A share above 100%");
    expect(byAgeNote(en, AGES, false)).toBe("The people are those in each group at the start of the run; the infections do not count the people seeded.");
    expect(byAgeNote(en, AGES, false, true)).toMatch(/^Of the one run shown, not the median of the runs\. /);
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
    expect(html).not.toContain("of the 30 runs");                             // (30 is the band's count: the legend takes the total)
    expect(renderToStaticMarkup(createElement(Chart, { series, view: "replicates", replicates: 20, replicateTotal: 30 }))).toContain("Each of 3 of the 30 runs, with those that died out early");
    // (said only when some did: 30 runs that all took off)
    const all = renderToStaticMarkup(createElement(Chart, { series, view: "replicates", replicates: 30, replicateTotal: 30 }));
    expect(all).toContain("Each of 3 of the 30 runs");
    expect(all).not.toContain("died out early");
    expect(html).toContain("The run shown");
    expect(html).toContain(">30<");                                         // the axis reaches the highest replicate, not the run shown
    expect(html).not.toContain(">Run 1<");
    expect(renderToStaticMarkup(createElement(Chart, { series, view: "replicates", replicates: 3, replicateTotal: 3 }))).toContain("Each of 3 runs");
  });
});

describe("the model's diagram", () => {
  const rowsOf = (d: Diagram) => { const layout = layoutDiagram(en, d); const ys = [...new Set(layout.nodes.map((n) => n.y))].sort((a, b) => a - b); return ys.map((y) => layout.nodes.filter((n) => n.y === y).map((n) => n.id)); };
  it("puts the states top to bottom in the order of infection, whatever order they came in", () => {
    expect(rowsOf(SEIRS)).toEqual([["S"], ["E"], ["I"], ["R"]]);
    expect(rowsOf(COVID)).toEqual([["S"], ["E"], ["INS"], ["ISy"], ["ISev"], ["ICr"], ["R"]]);
    expect(rowsOf(SEIAR)).toEqual([["S"], ["E"], ["I", "A"], ["R"]]);
  });
  it("draws an arrow per transition, each of its kind, inside the picture", () => {
    for (const d of [SEIRS, COVID, SEIAR]) {
      const layout = layoutDiagram(en, d);
      expect(layout.flows).toHaveLength(d.flows.length);
      for (const node of layout.nodes) expect(node.x - 69 >= 0 && node.x + 69 <= layout.width && node.y + 14 <= layout.height).toBe(true);
      for (const f of layout.flows) {
        const numbers = f.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
        expect(numbers.every((v) => Number.isFinite(v))).toBe(true);
        expect(f.lx > 0 && f.lx < layout.width).toBe(true);
      }
    }
    const kinds = Object.fromEntries(layoutDiagram(en, SEIRS).flows.map((f) => [`${f.from}>${f.to}`, f.kind]));
    expect(kinds).toEqual({ "S>E": "next", "E>I": "next", "I>R": "next", "I>null": "death", "R>S": "back" });
  });
  it("sends a death out of the outer side of its row, and lists deaths from other causes without drawing them (review)", () => {
    const deadly: Diagram = { ...SEIAR, flows: [...SEIAR.flows, flow("I", null, "death"), flow("A", null, "death"), ...SEIAR.states.map((s) => flow(s, null, "deaths"))] };
    const layout = layoutDiagram(en, deadly);
    expect(layout.flows).toHaveLength(7);                                      // the five of the model and the two deaths: none of the five from other causes
    const x = (id: string) => layout.nodes.find((n) => n.id === id)!.x;
    const end = (from: string) => Number(layout.flows.find((f) => f.from === from && f.to === null)!.d.match(/L(-?[\d.]+)/)![1]);
    expect(end("I")).toBeLessThan(x("I") - 69);
    expect(end("A")).toBeGreaterThan(x("A") + 69);
    expect(end("A")).toBeLessThan(layout.width);
    const html = renderToStaticMarkup(createElement(ModelDiagram, { diagram: deadly }));
    expect(html).toContain("nor are births and deaths from other causes");
    expect(html).toContain("deaths (Susceptible → Death)");
    expect(renderToStaticMarkup(createElement(ModelDiagram, { diagram: SEIRS }))).not.toContain("from other causes");
  });
  it("names the states in plain words and lists each rate as Starsim states it", () => {
    expect([stateName(en, "S"), stateName(en, "ISev"), stateName(en, "X9")]).toEqual(["Susceptible", "Severe (in hospital)", "X9"]);
    expect(flowWords(en, { from: "A", to: "R", name: "asymp_recovery" })).toMatchObject({ name: "asymp recovery", from: "Asymptomatic", to: "Recovered" });
    expect(flowWords(en, { from: "I", to: null, name: "death" }).to).toBe("Death");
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
    const doc = composeReport({ ...FIXTURE, runs }, NOW, en);
    const results = doc.sections.find((s) => s.id === "results")!.blocks;
    const table = results.find((b) => b.kind === "table" && b.caption?.includes("by age group"));
    expect(table).toMatchObject({ columns: ["Age", "People", "Infections", "Attack rate", "Disease deaths"], rows: [["0-17", "1,450", "1,412", "97.4%", "14"], expect.any(Array), expect.any(Array)] });
    const figure = results.find((b) => b.kind === "figure" && b.id === "by-age");
    expect(figure?.kind === "figure" && figure.lines.map((l) => l.label)).toEqual(["Age 0-17", "Age 18-64", "Age 65+"]);
    // the diagram drawn: the Dashboard's layout as boxes and arrows a renderer without it can draw (Word and PDF)
    const modelled = doc.sections.find((s) => s.id === "modelled")!.blocks;
    const drawn = modelled.find((b) => b.kind === "diagram");
    if (drawn?.kind !== "diagram") throw new Error("no diagram");
    const layout = layoutDiagram(en, SEIRS);
    expect(drawn).toMatchObject({ id: "model-diagram", width: layout.width, height: layout.height });
    expect(drawn.caption).toMatch(/^Model diagram \(Run 1\): the states a person passes through, from Starsim's own diagram of the model\. Dashed: transmission\./);
    expect(drawn.caption).not.toContain("from other causes");
    expect(drawn.nodes.map((n) => n.label)).toEqual(["Susceptible", "Exposed", "Infectious", "Recovered"]);
    expect(drawn.nodes.every((n) => n.w === 138 && n.h === 28)).toBe(true);
    expect(drawn.arrows.map((a) => [a.label, a.anchor, a.dashed ?? false, Boolean(a.via)])).toEqual(layout.flows.map((f) => [f.name.replace(/_/g, " "), f.kind === "death" ? expect.stringMatching(/start|end/) : "middle", f.transmission, f.kind === "skip" || f.kind === "back"]));
    // the points themselves: down from the foot of one box to the head of the next, a death out of the side, waning bent back up the left
    const [s, e, i, r] = drawn.nodes;
    expect(drawn.arrows.find((a) => a.label === "infection")).toMatchObject({ from: [s.x, s.y + 14], to: [e.x, e.y - 14], anchor: "middle", dashed: true });
    const death = drawn.arrows.find((a) => a.label === "death")!;
    expect(death.from).toEqual([i.x + 69, i.y]);
    expect(death.to[0]).toBeGreaterThan(death.from[0]);
    expect(death).toMatchObject({ anchor: "start" });
    const waning = drawn.arrows.find((a) => a.label === "waning")!;
    expect(waning).toMatchObject({ from: [r.x - 69, r.y], to: [s.x - 69, s.y] });
    expect(waning.via![0]).toBeLessThan(s.x - 69);
    expect(waning.via![1]).toBe((r.y + s.y) / 2);
    for (const a of drawn.arrows.filter((arrow) => arrow.anchor === "middle")) { expect(a.at[0] - a.label.length * 3).toBeGreaterThanOrEqual(0); expect(a.at[0] + a.label.length * 3).toBeLessThanOrEqual(drawn.width); }
    expect(modelled.indexOf(drawn)).toBe(modelled.findIndex((b) => b.kind === "table" && b.caption?.startsWith("Model structure")) - 1);
    const html = renderHtml(doc);
    expect(html).toContain('<figure id="model-diagram" class="diagram"><svg');
    expect((html.match(/marker-end="url\(#model-diagram-arrow\)"/g) ?? []).length).toBe(drawn.arrows.length);
    expect(html).toContain('stroke-dasharray="5 3"');
    expect(html).toMatch(/<path d="M[\d.]+ [\d.]+ Q[\d.-]+ [\d.]+ [\d.]+ [\d.]+"/);
    expect(renderMarkdown(doc)).toContain("*Diagram: Model diagram (Run 1): the states a person passes through");
    expect(diagramSvg({ ...drawn, nodes: [{ ...drawn.nodes[0], label: "<S>" }], arrows: [] })).toContain("&lt;S&gt;");
    const structure = modelled.find((b) => b.kind === "table" && b.caption?.startsWith("Model structure"));
    expect(structure).toMatchObject({ columns: ["Transition", "From", "To", "Rate or duration"], rows: expect.arrayContaining([["death", "Infectious", "Death", "6 days, p = 0.01"], ["waning", "Recovered", "Susceptible", "200 days"]]) });
  });
  it("adds none of them for runs without age groups or a diagram", () => {
    const doc = composeReport(FIXTURE, NOW, en);
    const all = doc.sections.flatMap((s) => s.blocks);
    expect(all.some((b) => b.kind === "table" && (b.caption?.includes("by age group") || b.caption?.startsWith("Model structure")))).toBe(false);
    expect(all.some((b) => b.kind === "figure" && b.id === "by-age")).toBe(false);
    expect(all.some((b) => b.kind === "diagram")).toBe(false);
  });
  it("says what the drawing leaves out, keeps long bends' labels inside it, and leaves out a drawing too large for Word and PDF", () => {
    const withDiagram = (diagram: Diagram) => composeReport({ ...FIXTURE, runs: FIXTURE.runs.map((run, k) => (k === 0 ? { ...run, stats: { ...run.stats, diagram } } : run)) }, NOW, en).sections.find((s) => s.id === "modelled")!.blocks;
    const seiar = withDiagram({ ...SEIAR, flows: [...SEIAR.flows, ...SEIAR.states.map((state) => ({ from: state, to: null, name: "deaths", detail: "7 per 1,000 per year", transmission: false }))] }).find((b) => b.kind === "diagram");
    expect(seiar?.kind === "diagram" && seiar.caption).toContain("are not drawn; nor are births and deaths from other causes, which every state has.");
    const covid = withDiagram(COVID).find((b) => b.kind === "diagram");
    if (covid?.kind !== "diagram") throw new Error("no diagram");
    for (const a of covid.arrows.filter((arrow) => arrow.via)) { expect(a.at[0] - a.label.length * 3).toBeGreaterThanOrEqual(0); expect(a.at[0] + a.label.length * 3).toBeLessThanOrEqual(covid.width); }
    const states = Array.from({ length: 45 }, (_, k) => `X${k}`);
    const chain = withDiagram({ states, flows: states.slice(1).map((to, k) => ({ from: states[k], to, name: "next", detail: "1 day", transmission: false })) });
    expect(chain.some((b) => b.kind === "diagram")).toBe(false);
    expect(chain.some((b) => b.kind === "table" && b.caption?.startsWith("Model structure"))).toBe(true);
  });
});

describe("a run's views by name (manual testing, 2026-12-09)", () => {
  it("lists the chart views the series has, then the fit and the diagram when the run carries them", () => {
    const base = { day: DAYS, n_infected: [1, 2, 3, 4] };
    expect(runViews(en, base, {}, CHART_VIEWS)).toEqual(["Currently infected", "Compartments", "Incidence", "Cumulative", "Disease deaths"]);
    // (the fitted model against the counts has no name on the card, so it is not listed)
    expect(runViews(en, { ...base, rt: [2, 2, 1, 1] }, { calibration: {}, diagram: {} } as never, CHART_VIEWS).slice(-2)).toEqual(["Rt", "Model diagram"]);
    expect(runViews(en, null, {}, CHART_VIEWS)[0]).toBe("Currently infected");
  });

  it("the run's card in the conversation names the views it does not draw", () => {
    const stats = { peak_infections: 4, peak_day: 3, total_infected: 10, total_deaths: 0, n_agents: 100, sim_days: 4 };
    const card = (series: Record<string, number[]>, more: object = {}) => renderToStaticMarkup(createElement(RunSummary, { payload: {
      kind: "run", run_id: null, stats: { ...stats, ...more }, stats_agents: stats, attack_rate_pct: 10, pop_scale: 1, population: 100, warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false, series, diagnostics: [],
    } as never }));
    const plain = card({ day: DAYS, n_infected: [1, 2, 3, 4] });
    expect(plain).toContain('More views of this run in the Runs section: <span class="text-ink-soft">Compartments, Incidence, Cumulative, Disease deaths</span>.');
    expect(plain).not.toContain("Currently infected,");                                    // the view the card itself draws is not among them
    const rich = card({ day: DAYS, n_infected: [1, 2, 3, 4], rt: [2, 2, 1, 1], new_infections_age0: [1, 1, 1, 1], new_infections_age1: [1, 1, 1, 1] }, { diagram: { states: [], flows: [] } });
    expect(rich).toContain("Disease deaths, Rt, By age, Model diagram</span>.");
    // a replayed run whose series are still loading names nothing yet
    expect(renderToStaticMarkup(createElement(RunSummary, { payload: { kind: "run", run_id: "r1", stats, stats_agents: stats, attack_rate_pct: 10, pop_scale: 1, population: 100, warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false, diagnostics: [] } as never }))).not.toContain("More views");
  });
});

describe("the ages and the diagram in every language (multi-language stage 2)", () => {
  it.each(LOCALES)("in %s, heads the by-age table from the catalogue, keyed by the column's id, its numbers written one way", (locale) => {
    const t = catalogueFor(locale);
    const c = t.charts.byAge.columns;
    const { columns, rows } = byAgeRows(t, AGES, false);
    expect(columns).toEqual([{ id: "age", label: c.age }, { id: "people", label: c.people }, { id: "infections", label: c.infections }, { id: "rate", label: c.attackRate }, { id: "deaths", label: c.deaths }]);
    expect(rows[0]).toEqual(["0-17", "1,450", "1,412", t.charts.byAge.share("97.4"), "14"]);
    expect(byAgeRows(t, AGES, true).columns[3]).toEqual({ id: "rate", label: c.perPerson });
    expect(byAgeRows(t, { ...AGES, people: [1450, 3050, 0] }, true).rows[2][3]).toBe("—");
    const html = renderIn(locale, createElement(ByAgeTable, { ages: AGES })).replaceAll("&#x27;", "'");
    for (const column of columns) expect(html).toContain(`>${column.label}</th>`);
    expect(html).toContain(`>${t.charts.byAge.share("97.4")}</td>`);
    expect(html).toContain(`<caption class="mt-1 caption-bottom text-left text-ink-faint">${byAgeNote(t, AGES, false)}</caption>`);
  });

  it.each(LOCALES)("in %s, says who the people are, of which replicate, and why a share can pass 100%%", (locale) => {
    const n = catalogueFor(locale).charts.byAge.note;
    const over = { ...AGES, infections: [1412, 3022, 515] };
    expect(byAgeNote(catalogueFor(locale), AGES, false)).toBe(n.people);
    expect(byAgeNote(catalogueFor(locale), over, false)).toBe(n.overHundred(n.people));
    expect(byAgeNote(catalogueFor(locale), AGES, false, true)).toBe(n.ofShownReplicate(n.people));
    expect(byAgeNote(catalogueFor(locale), over, false, true)).toBe(n.ofShownReplicate(n.overHundred(n.people)));
  });

  it.each(LOCALES)("in %s, names the states and the arrows from Starsim's names; a name the catalogue lacks is shown as it is", (locale) => {
    const t = catalogueFor(locale);
    const d = t.charts.diagram;
    expect([stateName(t, "S"), stateName(t, "ISev"), stateName(t, "X9"), stateName(t, "toString")]).toEqual([d.states.S, d.states.ISev, "X9", "toString"]);
    const known = { name: false, from: false, to: false };
    expect(flowWords(t, { from: "A", to: "R", name: "asymp_recovery" })).toEqual({ name: d.flows.asymp_recovery, from: d.states.A, to: d.states.R, starsim: known });
    expect(flowWords(t, { from: "I", to: null, name: "death" })).toEqual({ name: d.flows.death, from: d.states.I, to: d.death, starsim: known });
    expect(flowWords(t, { from: "Q", to: "R", name: "new_flow" }).starsim).toEqual({ name: true, from: true, to: false });
    expect(flowWords(t, { from: "I", to: "R", name: "new_flow" }).name).toBe("new flow");
    expect(flowWords(t, { from: "I", to: "R", name: "constructor" }).name).toBe("constructor");
    const layout = layoutDiagram(t, SEIRS);
    expect(layout.nodes.map((node) => node.label)).toEqual(["S", "E", "I", "R"].map((id) => d.states[id as keyof typeof d.states]));
    expect(layout.flows.map((flow) => flow.label)).toEqual(["infection", "onset", "recovery", "death", "waning"].map((name) => d.flows[name as keyof typeof d.flows]));
    expect(layout.nodes.map((node) => node.starsim)).toEqual([false, false, false, false]);
    expect(layoutDiagram(t, { states: ["S", "Q"], flows: [flow("S", "Q", "new_flow", "x", true)] }).nodes.map((node) => node.starsim)).toEqual([false, true]);
    // the same rows in every language (a bend's long name can widen its side: tests/client/diagramLabels.test.ts), the labels kept inside the drawing
    expect(layout.nodes.map(({ y }) => y)).toEqual(layoutDiagram(en, SEIRS).nodes.map(({ y }) => y));
    for (const model of [SEIRS, COVID, SEIAR]) {
      const drawn = layoutDiagram(t, model);
      for (const flow of drawn.flows.filter((f) => f.kind !== "death")) { expect(flow.lx - flow.label.length * 3 - 4, `${locale} ${flow.label}`).toBeGreaterThanOrEqual(-4); expect(flow.lx + flow.label.length * 3 + 4).toBeLessThanOrEqual(drawn.width + 4); }
    }
  });

  it.each(LOCALES)("in %s, draws the diagram with its states, its arrows, its caption and its rates; Starsim's own detail kept in English", (locale) => {
    const t = catalogueFor(locale);
    const d = t.charts.diagram;
    const html = renderIn(locale, createElement(ModelDiagram, { diagram: SEIRS })).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
    expect(html).toContain(`aria-label="${d.statesLabel(t.quantities.names(["S", "E", "I", "R"].map((id) => d.states[id as keyof typeof d.states])))}"`);
    expect(html).toContain(`>${d.flows.waning}</text>`);
    expect(html).toContain(`<figcaption class="mt-1 text-xs text-ink-soft">${d.caption}<details`);
    expect(html).toContain(`>${d.rates}</summary>`);
    expect(html).toContain(`${d.transition(d.flows.waning, d.states.R, d.states.S, "\uE000")}`.split("\uE000")[0]);
    expect(html).toContain(`<span class="font-mono" lang="en">200 days</span>`.replace(' lang="en"', locale === "en" ? "" : ' lang="en"'));
    const withBackground = renderIn(locale, createElement(ModelDiagram, { diagram: { ...SEIAR, flows: [...SEIAR.flows, ...SEIAR.states.map((state) => ({ from: state, to: null, name: "deaths", detail: "7 per 1,000 per year", transmission: false }))] } })).replaceAll("&#x27;", "'");
    expect(withBackground).toContain(`>${d.captionWithBackground}<details`);
  });

  it.each(LOCALES)("in %s, marks a state or an arrow the catalogue has no words for as Starsim's own name, in English", (locale) => {
    const t = catalogueFor(locale);
    const d = t.charts.diagram;
    const html = renderIn(locale, createElement(ModelDiagram, { diagram: { states: ["S", "I", "Q"], flows: [flow("S", "I", "infection", "x", true), flow("I", "Q", "new_flow", "1 day")] } })).replaceAll("&#x27;", "'");
    const lang = locale === "en" ? "" : ' lang="en"';
    expect(html).toContain(`fill="var(--color-ink)">${d.states.S}</text>`);
    expect(html).toContain(`fill="var(--color-ink)"${lang}>Q</text>`);
    expect(html).toContain(`paint-order="stroke">${d.flows.infection}</text>`);
    expect(html).toContain(`paint-order="stroke"${lang}>new flow</text>`);
    const kept = (text: string) => (locale === "en" ? text : `<span lang="en">${text}</span>`);
    expect(html).toContain(`<li>${d.transition(kept("new flow"), d.states.I, kept("Q"), `<span class="font-mono"${lang}>1 day</span>`)}</li>`);
    if (locale === "en") expect(html).not.toContain("lang=");
  });

  it.each(LOCALES)("in %s, a run with no diagram, no ages and no series shows the page's words for it", (locale) => {
    const t = catalogueFor(locale);
    expect(runViews(t, null, {}, CHART_VIEWS)).toEqual((["infected", "compartments", "incidence", "cumulative", "deaths"] as const).map((view) => t.charts.views[view]));
    expect(renderIn(locale, createElement(Chart, { series: { day: [] }, view: "infected" }))).toContain(t.charts.unavailable);
    const stats = { peak_infections: 0, peak_day: 0, total_infected: 0, total_deaths: 0, n_agents: 100, sim_days: 0 };
    const payload = (series: Record<string, number[]>, more: object = {}) => ({ kind: "run", run_id: null, stats: { ...stats, ...more }, stats_agents: stats, attack_rate_pct: 0, pop_scale: 1, population: 100, warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false, series, diagnostics: [] }) as never;
    const html = renderIn(locale, createElement(RunSummary, { payload: payload({ day: [] }) }));
    expect(html).toContain(`<p class="text-sm text-ink-faint">${t.charts.unavailable}</p>`);
    expect(html).not.toContain("data-by-age");
    expect(html).not.toContain("data-state=");
    // the card names the views it does not draw, as their buttons in the Runs section name them
    const rich = renderIn(locale, createElement(RunSummary, { payload: payload({ day: DAYS, n_infected: [1, 2, 3, 4], rt: [2, 2, 1, 1], new_infections_age0: [1, 1, 1, 1], new_infections_age1: [1, 1, 1, 1] }, { diagram: { states: [], flows: [] } }) }));
    const views = t.quantities.names([...(["compartments", "incidence", "cumulative", "deaths", "rt", "age"] as const).map((view) => t.charts.views[view]), t.charts.modelDiagram]);
    const [before, after] = t.charts.moreViews("\uE000").split("\uE000");
    expect(rich).toContain(`${before}<span class="text-ink-soft">${views}</span>${after}`);
  });
});
