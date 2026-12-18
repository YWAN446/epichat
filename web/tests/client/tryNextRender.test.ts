import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RunSummary } from "@/components/RunSummary";
import { TurnBlocks } from "@/components/TurnBlocks";
import type { Block } from "@/lib/chat/events";
import { optionLabel } from "@/lib/client/optionLabel";
import { catalogueFor } from "@/lib/i18n/catalogue";
import type { Diagnostic } from "@/lib/sim/client";
import type { RunPayload } from "@/lib/tools/types";
import { elementsOf, treeOf } from "../helpers/elements";
import { inLanguage, renderIn } from "../helpers/i18n";
import { WHAT_IF_PAYLOADS } from "../helpers/whatIf";

const stats = { peak_infections: 800, peak_day: 60, total_infected: 8600, total_deaths: 0, n_agents: 10000, sim_days: 366 };
const lever = (label: string) => ({ patch: {}, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const, interventions: [{ type: "behavior_response", scale: 0.5 }], label });
const payload = (labels: string[]): RunPayload => ({
  kind: "run", run_id: null, stats, stats_agents: stats, attack_rate_pct: 86, pop_scale: 1, population: 10000, warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false,
  series: { day: [0, 1, 2], n_infectious: [10, 20, 5], n_susceptible: [9990, 9970, 9960], cum_infections: [10, 30, 40], new_infections: [10, 20, 10], n_recovered: [0, 10, 35], new_deaths: [0, 0, 0], cum_deaths: [0, 0, 0] },
  diagnostics: [{ id: "what_if", severity: "info", title: "Interventions to try", evidence: {}, levers: labels.map(lever) }],
} as unknown as RunPayload);
const shown = (labels: string[]) => labels.map((label) => ({ label, english: false }));
const runBlock = (labels: string[]): Block => ({ kind: "tool_result", id: "t", name: "run_simulation", ok: true, payload: payload(labels) } as unknown as Block);

describe("the Try next buttons as they render (follow-up spec 7.4)", () => {
  it("shows a button per option under the run, and nothing without options or without a handler", () => {
    const html = renderToStaticMarkup(createElement(RunSummary, { payload: payload([]), options: shown(["Add masks and rerun", "Close schools and rerun"]), onPick: () => {} }));
    expect(html).toContain('aria-label="Try next"');
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Add masks and rerun");
    expect(renderToStaticMarkup(createElement(RunSummary, { payload: payload([]) }))).not.toContain("Try next");
    expect(renderToStaticMarkup(createElement(RunSummary, { payload: payload([]), options: [], onPick: () => {} }))).not.toContain("Try next");
    expect(renderToStaticMarkup(createElement(RunSummary, { payload: payload([]), options: shown(["A and rerun"]) }))).not.toContain("Try next");
  });

  it("gives the buttons to the run the key names and to no other", () => {
    const blocks = [runBlock(["Old and rerun"]), { kind: "text", text: "then" } as Block, runBlock(["Add masks and rerun", "B and rerun", "C and rerun", "D and rerun"])];
    const latest = renderToStaticMarkup(createElement(TurnBlocks, { blocks, turnId: "turn-9", tryNext: { key: "turn-9:2", onPick: () => {} } }));
    expect(latest.match(/aria-label="Try next"/g)).toHaveLength(1);
    expect(latest).toContain("Add masks and rerun");
    expect(latest).not.toContain("Old and rerun");
    expect(latest).not.toContain("D and rerun");                                             // three at most
    for (const tryNext of [undefined, { key: null, onPick: () => {} }, { key: "turn-8:2", onPick: () => {} }]) {
      expect(renderToStaticMarkup(createElement(TurnBlocks, { blocks, turnId: "turn-9", tryNext }))).not.toContain("Try next");
    }
  });
});

describe("the run card in another language (multi-language stages 2 and 3)", () => {
  it.each(["es", "fr", "zh"] as const)("in %s, names the card and heads the options in the language, and marks English only an option kept in English", (locale) => {
    const t = catalogueFor(locale);
    const options = [{ label: "Isolate cases and rerun", english: true }, { label: t.suggestions.options.closeSchools(23), english: false }];
    const html = renderIn(locale, createElement(RunSummary, { payload: payload([]), options, onPick: () => {}, optionTarget: options[1].label }));
    expect(html).toContain(`<section aria-label="${t.results.label}"`);
    expect(html).toContain(`<div aria-label="${t.results.tryNext}" class="mt-3 flex flex-wrap items-center gap-2"><span class="text-xs font-medium text-ink-faint">${t.results.tryNext}</span>`);
    expect(html.match(/<button type="button" lang="en"/g)).toHaveLength(1);
    expect(html).toContain(`<button type="button" data-tutorial="option" class=`);
    expect(html).not.toContain("Try next");
  });

  it.each(["en", "es", "fr", "zh"] as const)("in %s, each option under the latest run reads the very text it sends", (locale) => {
    const t = catalogueFor(locale);
    for (const [name, diagnostic] of WHAT_IF_PAYLOADS) {
      const block = { kind: "tool_result", id: "t", name: "run_simulation", ok: true, payload: { ...payload([]), diagnostics: [diagnostic as Diagnostic] } } as unknown as Block;
      const sent: string[] = [];
      const tree = treeOf(createElement(TurnBlocks, { blocks: [block], turnId: "turn-1", tryNext: { key: "turn-1:0", onPick: (label: string) => sent.push(label) } }), inLanguage(locale));
      const buttons = elementsOf(tree, (shape) => shape.type === "button");
      expect(buttons, name).toHaveLength(3);
      for (const button of buttons) (button.props.onClick as () => void)();
      expect(sent, name).toEqual(buttons.map((button) => button.children));
      expect(sent, name).toEqual(diagnostic.levers.slice(0, 3).map((l) => (locale === "en" ? l.label : optionLabel(t, l))));
      for (const button of buttons) expect(button.props.lang, name).toBeUndefined();
    }
  });
});
