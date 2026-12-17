import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RunsSection } from "@/components/panel/RunsSection";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import type { Locale } from "@/lib/i18n/locales";
import { englishOf, englishShown, renderIn, sameAsEnglish, withoutKeptText } from "../helpers/i18n";
import { screens } from "../helpers/screens";
import { params } from "../tools/helpers";

const RUN_NUMBERS_SKIP = en.charts.runs.numbersSkip;

const STATS = { peak_infections: 900, peak_day: 40, total_infected: 4000, total_deaths: 12, n_agents: 10000, sim_days: 365 };
const run = (effective_params: unknown): Block => ({
  kind: "tool_result", id: "tu", name: "run_simulation", ok: true,
  payload: { kind: "run", run_id: "run-1", stats: STATS, stats_agents: STATS, attack_rate_pct: 40, pop_scale: 1, population: 10000, effective_params, warnings: [], repairs: [], data_sources: [], duration_ms: 1000, cold_start: false, series: { day: [0, 1], n_infectious: [1, 2], n_susceptible: [9, 8], cum_infections: [1, 2], new_infections: [1, 1], n_recovered: [0, 0], new_deaths: [0, 0], cum_deaths: [0, 0] } },
} as unknown as Block);
const render = (blocks: Block[]) => renderToStaticMarkup(createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks }]).runs, onChartView: () => {} }));

const numberedRun = (n: number): Block => ({ ...run(params({ schema_version: 2 })), payload: { ...(run(params({ schema_version: 2 })) as Extract<Block, { kind: "tool_result" }>).payload, run_number: n } } as Block);

describe("the runs panel's numbers (manual testing, 2026-12-15)", () => {
  const numbered = numberedRun;

  it("names each run by its number in the conversation and says why one is missing", () => {
    const html = render([numbered(1), numbered(3)]);
    expect(html).toContain("<span>Run 3</span>");
    expect(html).toContain("<span>Run 1</span>");
    expect(html).not.toContain("<span>Run 2</span>");
    expect(html).toContain(RUN_NUMBERS_SKIP);
    expect(RUN_NUMBERS_SKIP).toBe("Runs are numbered in the order they were made. A number missing here belongs to a reply that was not kept.");
  });

  it("says nothing when no number is missing", () => {
    expect(render([numbered(1), numbered(2)])).not.toContain(RUN_NUMBERS_SKIP);
    expect(render([run(params({ schema_version: 2 }))])).not.toContain(RUN_NUMBERS_SKIP);
  });
});

describe("the runs panel as it renders (review of phase C)", () => {
  it("opens the chart on Currently infected, first of five views (round-1 UI cleanup)", () => {
    const html = render([run(params({ schema_version: 2 }))]);
    const pressed = html.match(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</)!;
    expect(pressed[1]).toBe("Currently infected");
    expect(html.indexOf(">Currently infected<")).toBeLessThan(html.indexOf(">Compartments<"));
    expect(html.match(/aria-pressed=/g)).toHaveLength(5);
  });

  it("lists a run's parameters by the Parameters section's rows", () => {
    const html = render([run(params({ schema_version: 2, disease: { rel_sus_cv: 1 }, interventions: [{ type: "seasonality", scale: 0.3 }] }))]);
    expect(html).toContain("Effective parameters");
    expect(html).toContain("Variation in susceptibility");
    expect(html).toContain("CV 1");
    expect(html).toContain("interventions");
    expect(html).not.toContain("R₀ (approx.)");
  });

  it("still renders a run whose stored parameters no longer validate, and says so", () => {
    // v1 allowed an infectious period of ten years; v2 does not, so the stored parameters cannot be read as today's
    const legacy = { disease_type: "sir", beta: 22.8, dur_inf: 3650, n_agents: 10000, sim_dur_years: 1 };
    const html = render([run(legacy), run({ schema_version: 2, disease: { model: "sir" } }), run(null)]);
    expect(html.match(/<span>Run \d<\/span>/g)).toHaveLength(3);          // each run's own entry (the compare section names them too)
    expect(html).toContain("stored in a form that can no longer be listed");
    expect(deriveArtifacts([{ id: "t1", blocks: [run(legacy)] }]).runs[0].effective).toBeNull();
    expect(deriveArtifacts([{ id: "t1", blocks: [run(params({}))] }]).runs[0].effective).not.toBeNull();
  });
});

const OTHERS = ["es", "fr", "zh"] as const;
/** Words a language writes as English does, where they are a part of a sentence of these areas: each with why. */
const SAME_WORDS: Partial<Record<Locale, string[]>> = {
  fr: ["1 agent ="], // "1 agent = 5,900 personnes": "agent" is also the French word, the glossary's (results.scale)
};
/** The test's own data, the same on every page: each with why. */
const SAMPLES: Record<string, string> = {
  "Hospital beds": "the hospital chart's level as the screens' data names it, already in the page's language where a run names it (charts.reference.beds)",
  "Schools closed": "a shaded measure as the screens' data names it, already in the page's language where a run names it (interventions.spans)",
  SIR: "the model's name, its compartments' letters",
  SEIR: "the model's name, its compartments' letters",
  SEIRS: "the model's name, its compartments' letters",
  SEIAR: "the model's name, its compartments' letters",
  Kenya: "the country's name, English for now (stage 3)",
  Italy: "the country's name, English for now (stage 3)",
  "4 s": "how long the run took: s is the symbol of the second in Spanish too (activity.seconds)",
};
/** A number on an axis or in the readout, written by compact (1.2k, 3M): one way in every language (the controller's decision). */
const isCompact = (text: string) => /^-?[\d.]+[kM]?$/.test(text);

describe("the charts, the comparison and the Runs section in every language (multi-language stage 2)", () => {
  it.each(OTHERS)("in %s, show no English of their areas, and no text in the very words of the English page", async (locale) => {
    const all = await screens();
    const english = englishOf(locale, { charts: en.charts, common: en.common, results: en.results }).filter((words) => !SAME_WORDS[locale]?.includes(words));
    const names = Object.keys(all).filter((key) => /^(chart|compare|run)-/.test(key));
    expect(names.length).toBeGreaterThan(20);
    const found = names.flatMap((name) => {
      const ours = renderIn(locale, all[name]);
      const theirs = renderIn("en", all[name]);
      // (the test's data can hold the area's words, "Hospital beds": the data is not the page's English)
      const withoutSamples = Object.keys(SAMPLES).reduce((html, text) => html.replaceAll(text, ""), withoutKeptText(ours));
      return [...englishShown(withoutSamples, english), ...sameAsEnglish(locale, theirs, ours, SAMPLES).filter((text) => !isCompact(text))].map((text) => `${name}: ${text}`);
    });
    expect(found).toEqual([]);
  });

  it.each(["en", ...OTHERS] as Locale[])("in %s, names a run, its views, its options, its measures and the time it took", (locale) => {
    const t = catalogueFor(locale);
    const coverage = params({ schema_version: 2, interventions: [{ type: "vaccine", coverage: 0.8, start_day: 30 }, { type: "seasonality", scale: 0.3 }] });
    const cold = { ...run(coverage), payload: { ...(run(coverage) as Extract<Block, { kind: "tool_result" }>).payload, cold_start: true, run_number: 4 } } as Block;
    const html = renderIn(locale, createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [cold] }]).runs, onChartView: () => {} }));
    expect(html).toContain(`<span>${t.common.run(4)}</span>`);
    expect(html).toContain(`>${t.charts.card.coldStart(t.activity.seconds(1))}</span>`);
    expect(html).toContain(`aria-label="${t.charts.viewsLabel}"`);
    for (const view of ["infected", "compartments", "incidence", "cumulative", "deaths"] as const) expect(html).toContain(`>${t.charts.views[view]}</button>`);
    expect(html).toContain(`${t.charts.logScale}</label>`);
    expect(html).toContain(`>${t.charts.card.interventions}</dt><dd>${t.quantities.list([t.charts.card.withCoverage(t.parameters.interventionTypes.vaccine, 80), t.parameters.interventionTypes.seasonality])}</dd>`);
    const stacked = renderIn(locale, createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [cold] }]).runs, onChartView: () => {}, view: "compartments" }));
    expect(stacked).toContain(`${t.charts.stacked}</label>`);
    expect(renderIn(locale, createElement(RunsSection, { runs: [], onChartView: () => {} }))).toBe(`<p class="text-ink-faint">${t.charts.runs.empty}</p>`);
    expect(renderIn(locale, createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [numberedRun(1), numberedRun(3)] }]).runs, onChartView: () => {} })).replaceAll("&#x27;", "'")).toContain(`<p class="text-xs text-ink-faint">${t.charts.runs.numbersSkip}</p>`);
  });

  it.each(["en", ...OTHERS] as Locale[])("in %s, heads a run's repairs and data sources in the page's language and keeps their English, marked so", (locale) => {
    const t = catalogueFor(locale);
    const kept = locale === "en" ? "" : ' lang="en"';
    const p = params({ schema_version: 2 });
    const block = { ...run(p), payload: { ...(run(p) as Extract<Block, { kind: "tool_result" }>).payload, warnings: ["The network is small."], repairs: [{ attempt: 1, error: "Too high.", changes: [{ field: "disease.beta", from: 60, to: 43.97 }] }], data_sources: [{ field: "birth_rate", value: 22.5, citation: "UN WPP 2024" }] } } as Block;
    const html = renderIn(locale, createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [block] }]).runs, onChartView: () => {} }));
    expect(html).toContain(`>${t.charts.card.repairs(1)}</summary><ol class="mt-1 list-decimal pl-4 text-xs text-ink-soft"${kept}>`);
    expect(html).toContain(`>${t.charts.card.dataSources(1)}</summary><ul class="mt-1 text-xs text-ink-soft"${kept}>`);
    expect(html).toContain(`<p class="text-xs text-warn-ink"${kept}>The network is small.</p>`);
  });

  it.each(["en", ...OTHERS] as Locale[])("in %s, says why the run has no reproduction number, in the page's language", (locale) => {
    const t = catalogueFor(locale);
    const p = params({ schema_version: 2 });
    const block = { ...run(p), payload: { ...(run(p) as Extract<Block, { kind: "tool_result" }>).payload, stats: { ...STATS, rt_missing: "measures" } } } as Block;
    const html = renderIn(locale, createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [block] }]).runs, onChartView: () => {} })).replaceAll("&#x27;", "'");
    expect(html).toContain(`<p class="text-xs text-ink-faint">${t.charts.rt.thisRunBecause(t.charts.rt.missing.measures)}</p>`);
  });
});
