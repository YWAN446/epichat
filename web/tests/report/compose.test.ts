import { describe, expect, it } from "vitest";

import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { composeReport, runLabels } from "@/lib/report/compose";
import { soFarCells } from "@/lib/sim/headline";
import { params } from "../tools/helpers";
import { FIXTURE } from "./fixture";

const NOW = new Date("2026-10-09T15:00:00Z");

/** These label tests are about what changed; number the runs by position, as the Runs section would. */
const numbered = <T extends object>(runs: T[]) => runs.map((r, i) => ({ ...r, index: i + 1 }));

describe("composeReport", () => {
  const doc = composeReport(FIXTURE, NOW, en);
  const section = (id: string) => doc.sections.find((s) => s.id === id)!;

  it("titles the report from the scenario and numbers the version", () => {
    expect(doc.version).toBe(1);
    expect(doc.title).toBe("Measles in Kenya, SIR model, 1 year");
    expect(doc.subtitle).toBe("EpiChat report · version 2 · 9 October 2026");
    expect(doc.generatedAt).toBe(NOW.toISOString());
    expect(doc.sections.map((s) => s.id)).toEqual(["summary", "results", "meaning", "modelled", "decisions", "limitations", "next_steps", "appendix"]);
    expect(composeReport({ ...FIXTURE, narrative: { ...FIXTURE.narrative, title: "My own title" } }, NOW, en).title).toBe("My own title");
  });

  it("fills the key results from the runs: one table row and one curve per run, a note for a run without a series", () => {
    const results = section("results");
    const table = results.blocks[0];
    expect(table).toMatchObject({ kind: "table", columns: ["Run", "Peak day", "Peak infected", "Attack rate", "Disease deaths"] });
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows.map((r) => r[0])).toEqual(["Run 1", "Run 2", "Run 3"]);
    expect(table.rows[0].slice(1)).toEqual(["Day 40", "900", "40.0%", "12"]);
    expect(table.rows[1].slice(1)).toEqual(["Day 55", "300", "12.5%", "3"]);
    const figure = results.blocks.find((b) => b.kind === "figure")!;
    expect(figure).toMatchObject({ kind: "figure", id: "infected", xLabel: "Day", yLabel: "People infected" });
    if (figure.kind !== "figure") throw new Error("figure");
    expect(figure.lines.map((l) => l.label)).toEqual(["Run 1", "Run 2"]);
    expect(figure.lines[0].x.at(-1)).toBe(365);
    expect(results.blocks.at(-1)).toEqual({ kind: "note", text: "Run 3's curve is not available." });
  });

  it("writes the narrative sections as paragraphs and bullets", () => {
    expect(section("summary").blocks).toEqual([{ kind: "paragraph", text: "Measles would spread fast." }, { kind: "paragraph", text: "Vaccination at 90% halves the peak." }]);
    expect(section("meaning").blocks).toEqual([{ kind: "bullets", items: ["Run 2 beats run 1", "Deaths stay low"] }]);
    expect(section("limitations").blocks).toEqual([{ kind: "paragraph", text: "Homogeneous mixing." }]);
  });

  it("describes what was modelled from the configuration and the data sources, in words", () => {
    const modelled = section("modelled");
    const rows = modelled.blocks[0];
    expect(rows).toMatchObject({ kind: "keyValues" });
    if (rows.kind !== "keyValues") throw new Error("kv");
    expect(rows.items).toContainEqual(["Disease", "Measles"]);
    expect(rows.items).toContainEqual(["Country", "Kenya"]);
    expect(rows.items).toContainEqual(["Population", "55,100,586"]);
    expect(rows.items).toContainEqual(["Agents", "10,000"]);
    const sources = modelled.blocks[1];
    expect(sources).toMatchObject({ kind: "table", caption: "Data sources", columns: ["Source", "Field", "Value", "Citation"] });
    if (sources.kind !== "table") throw new Error("table");
    expect(sources.rows[0]).toEqual(["UN World Population Prospects", "Birth rate", "28.3 per 1,000 per year", "https://population.un.org/"]);
  });

  it("names the source of the vaccination and World Bank citations", () => {
    const field = (name: string, value: number, citation: string) => ({ field: name, value, citation, description: "", alternatives: [] });
    const dataSources = [field("mcv1_coverage", 80, "WHO/UNICEF estimates, KEN, 2025"), field("polio_coverage", 87, "WB HNP, KEN, 2022"), field("treatment_capacity", 2.5, "WB WDI, KEN, 2021")];
    const table = composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, dataSources } }, NOW, en).sections.find((s) => s.id === "modelled")!.blocks[1];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows.map((r) => r[0])).toEqual(["WHO/UNICEF immunization estimates", "World Bank Data360", "World Bank Data360"]);
  });

  it("lists the decisions, the appendix tables, and the software", () => {
    expect(section("decisions").blocks).toEqual([{ kind: "bullets", items: ["Measles in Kenya, SIR model, one year", "UN demographics applied"] }]);
    const appendix = section("appendix");
    expect(appendix.blocks[0]).toMatchObject({ kind: "table", caption: "Effective parameters", columns: ["Parameter", "Run 1", "Run 2", "Run 3"] });
    if (appendix.blocks[0].kind !== "table") throw new Error("table");
    expect(appendix.blocks[0].rows.find((r) => r[0] === "Agents")).toEqual(["Agents", "10,000", "10,000", "10,000"]);
    expect(appendix.blocks[0].rows.map((r) => r[0])).not.toContain("run.n_agents");
    const literature = appendix.blocks.find((b) => b.kind === "table" && b.caption === "Literature parameters");
    expect(literature).toBeDefined();
    if (!literature || literature.kind !== "table") throw new Error("table");
    expect(literature.rows[0]).toEqual(["R₀", "15", "12–18", "ok", "https://pubmed.ncbi.nlm.nih.gov/28757186/"]);
    expect(appendix.blocks.at(-1)).toEqual({ kind: "keyValues", items: [["EpiChat", "web"], ["Starsim", "3.3.2"], ["Report format", "1"]] });
  });

  it("says so when there is no data and no recap, and omits the literature when unknown", () => {
    const unversioned = FIXTURE.runs.map((run) => ({ ...run, stats: { ...run.stats, starsim_version: undefined } }));   // runs stored before 2026-11-21
    const bare = composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, dataSources: [] }, recap: [], literature: null, runs: unversioned }, NOW, en);
    expect(bare.sections.find((s) => s.id === "modelled")!.blocks[1]).toEqual({ kind: "paragraph", text: "No real data was fetched; every value is one the user set, a literature value or an assumption." });
    expect(bare.sections.find((s) => s.id === "decisions")!.blocks).toEqual([{ kind: "paragraph", text: "The conversation recorded no decisions." }]);
    const appendix = bare.sections.find((s) => s.id === "appendix")!;
    expect(appendix.blocks.some((b) => b.kind === "table" && b.caption === "Literature parameters")).toBe(false);
    expect(appendix.blocks.at(-1)).toMatchObject({ kind: "keyValues", items: [["EpiChat", "web"], ["Starsim", "not recorded"], ["Report format", "1"]] });
  });

  it("writes a web-sourced population without nesting brackets (round-1 UI cleanup)", () => {
    const area = { name: "Utah", population: 3_271_616, countryIso3: "USA", source: { kind: "web" as const, title: "QuickFacts (2020)", url: "https://example.org/utah" } };
    const doc = composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, area } }, NOW, en);
    const rows = doc.sections.find((s) => s.id === "modelled")!.blocks[0];
    if (rows.kind !== "keyValues") throw new Error("kv");
    expect(rows.items).toContainEqual(["Population", "3,271,616, Utah; source: QuickFacts (2020)"]);
  });

  it("names the area in the title, the Population row and the limitations (round-1 spec 1)", () => {
    const area = { name: "Example County", population: 2_000_000, countryIso3: "KEN", source: { kind: "user" as const } };
    const doc = composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, area } }, NOW, en);
    expect(doc.title).toBe("Measles in Example County, Kenya, SIR model, 1 year");
    const rows = doc.sections.find((s) => s.id === "modelled")!.blocks[0];
    if (rows.kind !== "keyValues") throw new Error("kv");
    expect(rows.items).toContainEqual(["Population", "2,000,000, Example County (you set it)"]);
    const limitations = doc.sections.find((s) => s.id === "limitations")!.blocks;
    expect(limitations.at(-1)).toEqual({ kind: "paragraph", text: "Ages, contact patterns and vaccination coverage are Kenya's national figures." });
    const sources = doc.sections.find((s) => s.id === "modelled")!.blocks.find((b) => b.kind === "table" && b.caption === "Data sources");
    if (sources?.kind !== "table") throw new Error("sources");
    expect(sources.rows.map((r) => r[1])).toContain("Country population");   // final review 7: never a bare "Population" beside the area's
    const national = composeReport(FIXTURE, NOW, en).sections.find((s) => s.id === "limitations")!.blocks;
    expect(national.some((b) => b.kind === "paragraph" && b.text.includes("national figures"))).toBe(false);
  });

  it("report shows doses and treatments given (round-1 spec 4)", () => {
    const base = FIXTURE.runs[0];
    const dosed = { ...base, stats: { ...base.stats, delivered: { vaccine_0: 2_500_000, treatment_1: 1_200 } } };
    const doc = composeReport({ ...FIXTURE, runs: [base, dosed] }, NOW, en);
    const table = doc.sections.find((s) => s.id === "results")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.columns).toEqual(["Run", "Peak day", "Peak infected", "Attack rate", "Disease deaths", "Doses", "Treatments given"]);
    expect(table.rows[1].slice(-2)).toEqual(["2,500,000", "1,200"]);
    expect(table.rows[0].slice(-2)).toEqual(["—", "—"]);
    const plain = composeReport(FIXTURE, NOW, en).sections.find((s) => s.id === "results")!.blocks[0];
    if (plain.kind !== "table") throw new Error("table");
    expect(plain.columns).not.toContain("Doses");
  });

  it("labels runs by their panel numbers and nothing else (round-1 spec 8; owner's test 2026-12-04)", () => {
    const [a, b] = FIXTURE.runs;
    expect(runLabels(en, [{ ...a, index: 4 }, { ...b, index: 6 }])).toEqual(["Run 4", "Run 6"]);
    expect(runLabels(en, FIXTURE.runs)).toEqual(["Run 1", "Run 2", "Run 3"]);
    // in the report's language, as the Runs section names them (common.run)
    expect(runLabels(catalogueFor("es"), [{ ...a, index: 4 }, { ...b, index: 6 }])).toEqual(["Simulación 4", "Simulación 6"]);
    expect(runLabels(catalogueFor("zh"), [{ ...a, index: 4 }])).toEqual(["第 4 次运行"]);
  });

  it("reports a run with replicates by their means, with the range, and says so (owner's test 2026-12-04)", () => {
    const spread = (mean: number, min: number, max: number) => ({ mean, min, max });
    const summary = { n: 5, peak_day: spread(42, 38, 47), peak_infections: spread(950, 800, 1100), total_infected: spread(4100, 3900, 4300), total_deaths: spread(12, 12, 12), attack_rate_pct: spread(41, 39, 43) };
    const [first, second] = FIXTURE.runs;
    const results = composeReport({ ...FIXTURE, runs: [{ ...first, stats: { ...first.stats, replicate_summary: summary } }, second] }, NOW, en).sections.find((s) => s.id === "results")!;
    const table = results.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows[0].slice(1, 5)).toEqual(["Day 42 (38 to 47)", "950 (800 to 1,100)", "41.0% (39.0% to 43.0%)", "12"]);
    expect(table.rows[1].slice(1, 5)).toEqual(["Day 55", "300", "12.5%", "3"]);
    expect(results.blocks[2]).toEqual({ kind: "note", text: "Run 1: each number is the median over the run's replicates that took off (the mean over all of them for Run 1, stored before 7 December 2026), with the lowest and highest in brackets. The figure draws the middle replicate." });
    expect(doc.sections.find((s) => s.id === "results")!.blocks.some((b) => b.kind === "note" && b.text.includes("median over"))).toBe(false);
  });

  it("shows each run's difference from the baseline, the warnings, and the settings in words (audit 2026-12-07)", () => {
    const [first] = FIXTURE.runs;
    const base = { ...first, index: 5, effectiveParams: params({ n_agents: 10000, sim_dur_years: 0.329, dur_inf: 3 }), stats: { ...first.stats, solver: "ode" as const, peak_day: 12, peak_infections: 14_938, total_infected: 39_850, total_deaths: 0, peak_infectious: 14_938 }, statsAgents: { ...first.statsAgents, n_agents: 50_000 }, popScale: 1 };
    const cut = { ...base, index: 6, effectiveParams: params({ n_agents: 10000, sim_dur_years: 0.329, dur_inf: 3, interventions: [{ type: "contact_reduction", scale: 0.4, start_day: 20, end_day: 60 }] }), stats: { ...base.stats, total_infected: 39_699 },
      diagnostics: [{ id: "sub_person_rebound", severity: "warning", title: "Infections fell below one person and came back", evidence: {}, levers: [] }, { id: "what_if", severity: "info", title: "Interventions to try", evidence: {}, levers: [] }] as never };
    const report = composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, disease: null, countryIso3: null }, runs: [cut, base], narrative: { ...FIXTURE.narrative, decisions: ["A fixed infectious period of 3 days", "Run as a compartmental model"] } }, NOW, en);
    const results = report.sections.find((s) => s.id === "results")!;
    // the baseline is the run without interventions, wherever it stands
    expect(results.blocks[1]).toEqual({ kind: "table", caption: "Difference from Run 5 (no interventions)", columns: ["Run", "Peak day", "Peak infected", "Infections", "Disease deaths"],
      rows: [["Run 6", "same day", "no change", "−151 (−0.3 points of attack rate)", "no change"]] });
    expect(results.blocks).toContainEqual({ kind: "note", text: "Warning on Run 6: infections fell below one person and came back." });
    expect(JSON.stringify(results)).not.toContain("interventions to try");
    const rows = new Map((report.sections.find((s) => s.id === "modelled")!.blocks[0] as { items: [string, string][] }).items);
    expect(rows.get("Disease")).toBe("not named");
    expect(rows.get("Country")).toBe("not set");
    expect(rows.get("Duration")).toBe("120 days");
    expect(rows.get("R₀")).toMatch(/^\d+\.\d$/);          // exact on a compartmental run: no "(approx.)"
    expect(rows.has("R₀ (approx.)")).toBe(false);
    // review, 2026-12-15: a compartmental run from the default 10 people and runs as agents from the default share differ by
    // their start, so the baseline is the run without interventions the others can be compared with, and no difference is
    // given across the two starts
    const seeded = <T extends { effectiveParams: typeof base.effectiveParams }>(run: T, seed: { mode: "count" | "fraction"; value: number }): T => ({ ...run, effectiveParams: { ...run.effectiveParams, disease: { ...run.effectiveParams.disease, seed: { ...seed, day: 0 } } } });
    const few = seeded(base, { mode: "count", value: 10 });
    const again = seeded({ ...base, index: 7, stats: { ...base.stats, solver: "abm" as const, total_infected: 39_900 } }, { mode: "fraction", value: 0.0005 });
    const measure = seeded({ ...cut, index: 8, stats: { ...cut.stats, solver: "abm" as const }, diagnostics: [] as never }, { mode: "fraction", value: 0.0005 });
    const tables = (runs: unknown[]) => composeReport({ ...FIXTURE, runs: runs as never }, NOW, en).sections.find((s) => s.id === "results")!.blocks.filter((b) => b.kind === "table" && String((b as { caption?: string }).caption).startsWith("Difference"));
    expect(tables([few, again, measure])).toEqual([expect.objectContaining({ caption: "Difference from Run 7 (no interventions)", rows: [["Run 8", "same day", "no change", "−201 (−0.4 points of attack rate)", "no change"]] })]);
    expect(tables([few, measure])).toEqual([]);
    expect(tables([seeded(base, { mode: "count", value: 300 }), measure])).toHaveLength(1);           // a start the user gave is a change like any other
    // runs of both modes share the row (review)
    const mixed = composeReport({ ...FIXTURE, runs: [base, { ...cut, stats: { ...cut.stats, solver: "abm" as const } }] }, NOW, en).sections.find((s) => s.id === "modelled")!.blocks[0] as { items: [string, string][] };
    expect(mixed.items.filter(([label]) => label.startsWith("R₀")).map(([, value]) => value)).toEqual([expect.stringMatching(/^Run 5: \d+\.\d; Run 6: \d+\.\d \(approx\.\)$/)]);
    // the signed paths, and what is not compared (review)
    const diff = (run: object, baseline: object = base) => {
      const t = composeReport({ ...FIXTURE, runs: [baseline, run] as never }, NOW, en).sections.find((s) => s.id === "results")!.blocks.find((b) => b.kind === "table" && b.caption?.startsWith("Difference"));
      return t && t.kind === "table" ? t.rows[0].slice(1) : null;
    };
    expect(diff({ ...cut, stats: { ...cut.stats, peak_day: 15, peak_infections: 12_000, total_infected: 39_840, total_deaths: 4 } })).toEqual(["+3 days", "−2,938 (−19.7%)", "−10", "+4"]);
    expect(diff({ ...cut, stats: { ...cut.stats, peak_day: 11, total_infected: 41_850 } })).toEqual(["−1 day", "no change", "+2,000 (+4.0 points of attack rate)", "no change"]);
    const unfinished = [{ id: "unfinished", severity: "warning", title: "The run ended before the epidemic did", evidence: { still_rising: false }, levers: [] }] as never;
    expect(diff({ ...cut, diagnostics: unfinished })).toBeNull();
    expect(diff(cut, { ...base, diagnostics: unfinished })).toBeNull();
    expect(diff({ ...cut, effectiveParams: params({ n_agents: 10000, sim_dur_years: 1, dur_inf: 3 }) })).toBeNull();           // another duration
    expect(diff({ ...cut, stats: { ...cut.stats, repeat_infections: true } })).toBeNull();
    const spread = (v: number) => ({ mean: v, median: v, min: v, max: v });
    const summary = (died_out: number) => ({ n: 4, died_out, peak_day: spread(14), peak_infections: spread(14_000), total_infected: spread(39_000), total_deaths: spread(0), attack_rate_pct: spread(78) });
    expect(diff({ ...cut, stats: { ...cut.stats, replicate_summary: summary(1) } })).toEqual(["+2 days", "−938 (−6.3%)", "−850 (−1.7 points of attack rate)", "no change"]);      // the medians of those that took off
    expect(diff({ ...cut, stats: { ...cut.stats, replicate_summary: summary(4) } })).toBeNull();          // all died out
    expect(composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, params: params({ n_agents: 10000, sim_dur_years: 0.329 }) }, narrative: { ...FIXTURE.narrative, title: undefined } }, NOW, en).title).toContain("120 days");
    // the panel's words for a run's duration (runDuration): days below a year, years from a year up when two decimals hold them
    const titled = (years: number) => composeReport({ ...FIXTURE, scenario: { ...FIXTURE.scenario, params: params({ n_agents: 10000, sim_dur_years: years }) }, narrative: { ...FIXTURE.narrative, title: undefined } }, NOW, en).title;
    expect([1.1, 2, 0.5, 2.7397].map(titled)).toEqual(["1.1 years", "2 years", "182 days", "1,000 days"].map((duration) => `Measles in Kenya, SIR model, ${duration}`));
    expect(rows.get("Interventions")).toBe("Run 6: All contacts reduced by 40% from day 20 to day 60; Run 5: none");
    expect(report.sections.find((s) => s.id === "decisions")!.blocks).toEqual([{ kind: "bullets", items: ["A fixed infectious period of 3 days", "Run as a compartmental model"] }]);
    // a run of another population is not compared
    const other = composeReport({ ...FIXTURE, runs: [base, { ...cut, statsAgents: { ...cut.statsAgents, n_agents: 80_000 } }] }, NOW, en).sections.find((s) => s.id === "results")!;
    expect(other.blocks.some((b) => b.kind === "table" && b.caption?.startsWith("Difference"))).toBe(false);
  });

  it("marks a run that ended before its epidemic did (run audit, 2026-12-07)", () => {
    const [first, second, third] = FIXTURE.runs;
    const unfinished = (still_rising: boolean) => [{ id: "unfinished", evidence: { still_rising } }] as never;
    const results = composeReport({ ...FIXTURE, runs: [{ ...first, diagnostics: unfinished(true) }, { ...second, diagnostics: unfinished(false) }, third] }, NOW, en).sections.find((s) => s.id === "results")!;
    const table = results.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows[0].slice(1, 5)).toEqual(["Day 40 so far", "900 so far", "40.0% so far", "12 so far"]);
    expect(table.rows[1].slice(1, 5)).toEqual(["Day 55", "300", "12.5% so far", "3 so far"]);        // after the peak, the peak is final
    expect(table.rows[2].join(" ")).not.toContain("so far");
    expect(results.blocks).toContainEqual({ kind: "note", text: 'Run 1 and Run 2 ended before the epidemic did: the numbers marked "so far" are not final.' });
    expect(JSON.stringify(doc.sections.find((s) => s.id === "results"))).not.toContain("so far");
  });

  it("marks the same cells \"so far\" by what they are, the hospital peaks and infections per person among them", () => {
    const [first, second] = FIXTURE.runs;
    const unfinished = (still_rising: boolean) => [{ id: "unfinished", evidence: { still_rising } }] as never;
    const severe = { peak_hospital: 80, peak_hospital_day: 70, peak_icu: 25, peak_icu_day: 76 };
    const rows = (runs: unknown[]) => {
      const table = composeReport({ ...FIXTURE, runs: runs as never }, NOW, en).sections.find((s) => s.id === "results")!.blocks[0];
      if (table.kind !== "table") throw new Error("table");
      return table.rows;
    };
    const severity = rows([{ ...first, stats: { ...first.stats, ...severe }, diagnostics: unfinished(true) }, { ...second, stats: { ...second.stats, ...severe }, diagnostics: unfinished(false) }]);
    expect(severity[0].slice(1)).toEqual(["Day 40 so far", "900 so far", "40.0% so far", "12 so far", "80 (day 70)", "25 (day 76)"]);
    expect(severity[1].slice(1)).toEqual(["Day 55", "300", "12.5% so far", "3 so far", "80 (day 70)", "25 (day 76)"]);
    const again = rows([{ ...first, stats: { ...first.stats, repeat_infections: true }, diagnostics: unfinished(false) }]);
    expect(again[0].slice(1)).toEqual(["Day 40", "900", "0.40 so far", "12 so far"]);
    // one rule for the tiles and the report (lib/sim/headline.ts soFarCells): the totals, and the peak while still rising
    expect(soFarCells(unfinished(true))).toEqual(["peak_day", "peak_infected", "attack_rate", "infections_per_person", "deaths"]);
    expect(soFarCells(unfinished(false))).toEqual(["attack_rate", "infections_per_person", "deaths"]);
    expect(soFarCells([])).toEqual([]);
    expect(soFarCells(undefined)).toEqual([]);
    // in the report's language: each cell marked in the language's words
    const spanish = composeReport({ ...FIXTURE, runs: [{ ...first, diagnostics: unfinished(true) }] }, NOW, catalogueFor("es")).sections.find((s) => s.id === "results")!.blocks[0];
    if (spanish.kind !== "table") throw new Error("table");
    expect(spanish.rows[0]).toEqual(["Simulación 1", "Día 40 hasta ahora", "900 hasta ahora", "40.0\u00a0% hasta ahora", "12 hasta ahora"]);
  });

  it("shows initial cases that ran as one agent as what ran (owner's test 2026-12-04)", () => {
    const base = FIXTURE.runs[0];
    const seeded = (solver: "abm" | "ode") => ({ ...base, popScale: 1170, effectiveParams: { ...base.effectiveParams, disease: { ...base.effectiveParams.disease, seed: { mode: "count" as const, value: 20, day: 0 } }, run: { ...base.effectiveParams.run, solver } } });
    const table = composeReport({ ...FIXTURE, runs: numbered([base, seeded("abm"), seeded("ode")]) }, NOW, en).sections.find((s) => s.id === "appendix")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    const row = table.rows.find((r) => r[0] === "Initial infections")!;
    expect(row[2]).toBe("20 people asked; ran as 1 agent, about 1,170 people");
    expect(row[3]).toBe("20 people");                                   // a compartmental run starts with exactly the people asked
    expect(row[1]).not.toContain("ran as");
  });
});

describe("the appendix lists the Parameters section's rows (follow-up spec 8.5)", () => {
  it("shows what differs from the defaults, the variation and the fit among it, and nothing a run's network does not have", () => {
    const base = FIXTURE.runs[0];
    const varied = { ...base, effectiveParams: { ...base.effectiveParams, disease: { ...base.effectiveParams.disease, rel_sus_cv: 1 }, run: { ...base.effectiveParams.run, fit: { target: "attack_rate" as const, value: 0.3, lever: "disease.rel_sus_cv" as const } } } };
    const doc = composeReport({ ...FIXTURE, runs: [base, varied] }, NOW, en);
    const table = doc.sections.find((s) => s.id === "appendix")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.caption).toBe("Effective parameters");
    expect(table.columns[0]).toBe("Parameter");
    const row = (label: string) => table.rows.find((r) => r[0] === label);
    expect(row("Variation in susceptibility")).toEqual(["Variation in susceptibility", "none", "CV 1"]);
    expect(row("Fitted to")).toEqual(["Fitted to", "not fitted", "attack rate 30% by moving the variation in susceptibility"]);
    expect(row("Model")).toEqual(["Model", "SIR", "SIR"]);
    for (const absent of ["Household size", "Contact duration", "Contact matrix"]) expect(row(absent)).toBeUndefined();   // the old list printed these on every run
    expect(table.rows.every((r) => r.length === 3 && r.every((cell) => typeof cell === "string"))).toBe(true);
  });

  it("is written in English, the same rows the English Parameters section shows (multi-language stage 2)", () => {
    const base = FIXTURE.runs[0];
    const calibrated = { ...base, effectiveParams: params({ schema_version: 2, network: { network_type: "hybrid", school_contacts: 30 }, run: { solver: "abm", calibration: { cases: [3, 9, 20, 41, 60], reporting_rate: 0.3, start_day: 14, fit_seed: true } } }) };
    const table = composeReport({ ...FIXTURE, runs: [base, calibrated] }, NOW, en).sections.find((s) => s.id === "appendix")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    const row = (label: string) => table.rows.find((r) => r[0] === label);
    expect(row("Calibrated to")).toEqual(["Calibrated to", "not calibrated", "5 weeks of reported cases from day 14 (133 in all), 30% of infections reported; also fitted: the seed"]);
    expect(row("Layers")?.[2]).toBe("household ×3; school 30 a day ×0.6; workplace 16 a day ×0.6; community 20 a day ×0.3");
    expect(row("Run as")?.[2]).toBe("agents (simulated people), which this scenario needs");
    expect(table.rows.map((r) => r[0]).every((label) => Object.values(en.parameters.rows).includes(label as never) || label === "Interventions")).toBe(true);
  });
});

describe("the appendix across networks, with interventions (review of phase C)", () => {
  it("shows a dash where a row is not a parameter of that run, the interventions as a row, and no derived R₀", () => {
    const base = FIXTURE.runs[0];
    const hybrid = { ...base, effectiveParams: { ...base.effectiveParams, network: { ...base.effectiveParams.network, network_type: "hybrid" as const, household_size: 4.9 } } };
    const doc = composeReport({ ...FIXTURE, runs: [base, hybrid] }, NOW, en);
    const table = doc.sections.find((s) => s.id === "appendix")!.blocks[0];
    if (table.kind !== "table") throw new Error("table");
    const row = (label: string) => table.rows.find((r) => r[0] === label);
    expect(row("Household size")).toEqual(["Household size", "—", "4.9 people"]);
    expect(row("Contacts per day")?.[2]).toBe("—");
    expect(row("R₀ (approx.)")).toBeUndefined();
    expect(row("Interventions")).toBeUndefined();                                            // neither run has any
    const seasonal = { ...base, effectiveParams: params({ schema_version: 2, interventions: [{ type: "seasonality", scale: 0.3 }] }) };
    const all = composeReport({ ...FIXTURE, runs: [base, seasonal] }, NOW, en).sections.find((s) => s.id === "appendix")!.blocks[0];
    if (all.kind !== "table") throw new Error("table");
    expect(all.rows.find((r) => r[0] === "Interventions")).toEqual(["Interventions", "none", "Seasonality: amplitude 0.3, shift 0"]);
  });
});

describe("a chosen reference in the report (follow-up spec 9.4)", () => {
  it("is a literature row of the data sources", () => {
    const citation = "The basic reproduction number (R0) of measles: a systematic review (2017). https://pubmed.ncbi.nlm.nih.gov/28757186/";
    const scenario = { ...FIXTURE.scenario, dataSources: [...FIXTURE.scenario.dataSources, { field: "ref:r0", value: 14, citation, description: "Chosen from the literature table", alternatives: [] }] };
    const doc = composeReport({ ...FIXTURE, scenario }, NOW, en);
    const tables = doc.sections.flatMap((s) => s.blocks).filter((b) => b.kind === "table" && b.caption === "Data sources");
    expect(tables).toHaveLength(1);
    const table = tables[0];
    if (table.kind !== "table") throw new Error("table");
    expect(table.rows).toContainEqual(["Literature", "R₀ (literature)", "14", citation]);
    expect(table.rows.filter((row) => row[0] === "Literature")).toHaveLength(1);
  });
});

describe("a chosen reference alone is not real data (review of phase D)", () => {
  it("keeps the sentence that no real data was fetched beside the literature row", () => {
    const citation = "A review (2017). https://example.org/paper";
    const scenario = { ...FIXTURE.scenario, dataSources: [{ field: "ref:r0", value: 14, citation, description: "Chosen from the literature table", alternatives: [] }] };
    const blocks = composeReport({ ...FIXTURE, scenario }, NOW, en).sections.flatMap((section) => section.blocks);
    const table = blocks.find((b) => b.kind === "table" && b.caption === "Data sources");
    if (!table || table.kind !== "table") throw new Error("table");
    expect(table.rows).toEqual([["Literature", "R₀ (literature)", "14", citation]]);
    expect(blocks).toContainEqual({ kind: "paragraph", text: "No real data was fetched; every value is one the user set, a literature value or an assumption." });
  });
});

describe("report fixes from the 2026-11-21 live test", () => {
  const section = (doc: ReturnType<typeof composeReport>, id: string) => doc.sections.find((s) => s.id === id)!;
  const figureOf = (doc: ReturnType<typeof composeReport>) => {
    const figure = section(doc, "results").blocks.find((b) => b.kind === "figure");
    if (!figure || figure.kind !== "figure") throw new Error("figure");
    return figure;
  };
  const kv = (doc: ReturnType<typeof composeReport>) => {
    const rows = section(doc, "modelled").blocks[0];
    if (rows.kind !== "keyValues") throw new Error("kv");
    return rows.items;
  };
  const withReplicates = (run: (typeof FIXTURE.runs)[number], n: number) => ({ ...run, effectiveParams: { ...run.effectiveParams, run: { ...run.effectiveParams.run, n_replicates: n } } });

  it("shades a replicate run's 10th to 90th percentile band and says whose replicates it shows", () => {
    const middle = FIXTURE.runs[1];
    const y = middle.series!.n_infected;
    const lower = y.map((v) => v * 0.9);
    const upper = y.map((v) => v * 1.1);
    const banded = { ...withReplicates(middle, 5), series: { ...middle.series!, n_infected_p10: lower, n_infected_p90: upper } };
    const figure = figureOf(composeReport({ ...FIXTURE, runs: [FIXTURE.runs[0], banded] }, NOW, en));
    expect(figure.lines[0].band).toBeUndefined();
    expect(figure.lines[1].band).toEqual({ lower, upper });
    expect(figure.caption).toBe("People infected over time, every run. The shaded band is the 10th to 90th percentile of Run 2's 5 replicates.");
    // a compartmental run fitted to counts: the band of its fit, said to be that (2026-12-09)
    const fitted = { ...FIXTURE.runs[0], series: { ...FIXTURE.runs[0].series!, n_infected_low95: FIXTURE.runs[0].series!.n_infected.map((v) => v * 0.8), n_infected_high95: FIXTURE.runs[0].series!.n_infected.map((v) => v * 1.2) } };
    const alone = figureOf(composeReport({ ...FIXTURE, runs: [fitted, FIXTURE.runs[1]] }, NOW, en));
    expect(alone.lines[0].band).toEqual({ lower: fitted.series.n_infected_low95, upper: fitted.series.n_infected_high95 });
    expect(alone.lines[1].band).toBeUndefined();
    expect(alone.caption).toBe("People infected over time, every run. The shaded band of Run 1 holds 95% of the curves at values the fit to the counts allows, every other value held fixed.");
    const both = figureOf(composeReport({ ...FIXTURE, runs: [fitted, banded] }, NOW, en));
    expect(both.caption).toBe("People infected over time, every run. The shaded band of Run 2 is the 10th to 90th percentile of Run 2's 5 replicates. The shaded band of Run 1 holds 95% of the curves at values the fit to the counts allows, every other value held fixed.");
    // with the ranges of the fit in its stats: the caption gives the number of runs, the table's brackets are the ranges, and a note says what they are
    const s = fitted.stats;
    const posterior = { n: 200, level: 95, of: ["r0"], peak_day: [s.peak_day - 2, s.peak_day + 3] as [number, number], peak_infections: [s.peak_infections - 10, s.peak_infections + 10] as [number, number],
      total_infected: [s.total_infected - 100, s.total_infected + 100] as [number, number], total_deaths: [s.total_deaths, s.total_deaths] as [number, number] };
    const ranged = { ...fitted, stats: { ...s, posterior } };
    const doc = composeReport({ ...FIXTURE, runs: [ranged, FIXTURE.runs[1]] }, NOW, en);
    expect(figureOf(doc).caption).toContain("The shaded band of Run 1 holds 95% of the curves at values the fit to the counts allows (200 runs), every other value held fixed.");
    const results = doc.sections.flatMap((section) => section.blocks);
    const table = results.find((block) => block.kind === "table" && block.caption === "Results by run");
    if (!table || table.kind !== "table") throw new Error("table");
    expect(table.rows[0][1]).toBe(`Day ${s.peak_day} (${s.peak_day - 2} to ${s.peak_day + 3})`);
    expect(table.rows[1][1]).not.toContain("(");                                           // the run without a fit has no brackets
    expect(results).toContainEqual({ kind: "note", text: "Run 1: the brackets and the shaded band hold 95% of 200 runs at values of R0 the fit to the counts allows, every other value held fixed, so the real uncertainty is wider." });
    // two fitted runs: each has its own curves
    const pair = figureOf(composeReport({ ...FIXTURE, runs: [ranged, { ...ranged, id: "other", index: 2 }] }, NOW, en));
    expect(pair.caption).toBe("People infected over time, every run. The shaded band of Run 1 and Run 2 holds 95% of each run's curves at values the fit to the counts allows, every other value held fixed.");
    expect(figureOf(composeReport(FIXTURE, NOW, en)).caption).toBe("People infected over time, every run");
  });

  it("thins a band with its line, so the two keep the same days", () => {
    const days = Array.from({ length: 1000 }, (_, i) => i);
    const y = days.map((d) => d % 50);
    const series = { day: days, n_infected: y, n_infected_p10: y.map((v) => v - 1), n_infected_p90: y.map((v) => v + 1) };
    const line = figureOf(composeReport({ ...FIXTURE, runs: [{ ...withReplicates(FIXTURE.runs[0], 3), series }] }, NOW, en)).lines[0];
    expect(line.x.length).toBeLessThan(1000);
    expect(line.band!.lower).toHaveLength(line.x.length);
    expect(line.band!.upper).toEqual(line.y.map((v) => v + 1));
  });

  it("names the Starsim version that ran the runs, each run's when they differ, from the runs themselves", () => {
    const versions = (doc: ReturnType<typeof composeReport>) => {
      const last = section(doc, "appendix").blocks.at(-1);
      if (!last || last.kind !== "keyValues") throw new Error("kv");
      return last.items.find(([key]) => key === "Starsim")![1];
    };
    expect(versions(composeReport(FIXTURE, NOW, en))).toBe("3.3.2");
    const [a, b, c] = FIXTURE.runs;
    const mixed = [{ ...a, stats: { ...a.stats, starsim_version: "3.7.2" } }, { ...b, stats: { ...b.stats, starsim_version: "4.0.0rc5" } }, { ...c, stats: { ...c.stats, starsim_version: undefined } }];
    expect(versions(composeReport({ ...FIXTURE, runs: mixed }, NOW, en))).toBe("3.7.2 (Run 1); 4.0.0rc5 (Run 2); not recorded (Run 3)");
  });

  it("describes what was modelled from the runs it covers, each run's value where they differ", () => {
    const [a, , c] = FIXTURE.runs;
    const big = { ...a, effectiveParams: params({ n_agents: 500000, sim_dur_years: 1 }), stats: { ...a.stats, solver: "abm" as const } };
    const small = { ...c, effectiveParams: params({ n_agents: 100000, sim_dur_years: 1 }), stats: { ...c.stats, solver: "abm" as const } };
    const scenario = { ...FIXTURE.scenario, params: params({ n_agents: 20000, sim_dur_years: 1, country: "KEN" }) };   // configured since, never run
    const items = kv(composeReport({ ...FIXTURE, scenario, runs: [big, small] }, NOW, en));
    expect(items).toContainEqual(["Agents", "Run 1: 500,000; Run 3: 100,000"]);
    expect(items).toContainEqual(["Disease", "Measles"]);
    expect(items).toContainEqual(["Ran as", "agents (simulated people)"]);
    const same = kv(composeReport({ ...FIXTURE, scenario, runs: [a, c] }, NOW, en));
    expect(same).toContainEqual(["Agents", "10,000"]);
    const mixedMode = kv(composeReport({ ...FIXTURE, runs: [big, { ...small, stats: { ...small.stats, solver: "ode" as const } }] }, NOW, en));
    expect(mixedMode).toContainEqual(["Ran as", "Run 1: agents (simulated people); Run 3: a compartmental model"]);
  });
});
