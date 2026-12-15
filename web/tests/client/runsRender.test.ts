import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RUN_NUMBERS_SKIP, RunsSection } from "@/components/panel/RunsSection";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import { params } from "../tools/helpers";

const STATS = { peak_infections: 900, peak_day: 40, total_infected: 4000, total_deaths: 12, n_agents: 10000, sim_days: 365 };
const run = (effective_params: unknown): Block => ({
  kind: "tool_result", id: "tu", name: "run_simulation", ok: true,
  payload: { kind: "run", run_id: "run-1", stats: STATS, stats_agents: STATS, attack_rate_pct: 40, pop_scale: 1, population: 10000, effective_params, warnings: [], repairs: [], data_sources: [], duration_ms: 1000, cold_start: false, series: { day: [0, 1], n_infectious: [1, 2], n_susceptible: [9, 8], cum_infections: [1, 2], new_infections: [1, 1], n_recovered: [0, 0], new_deaths: [0, 0], cum_deaths: [0, 0] } },
} as unknown as Block);
const render = (blocks: Block[]) => renderToStaticMarkup(createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks }]).runs, onChartView: () => {} }));

describe("the runs panel's numbers (manual testing, 2026-12-15)", () => {
  const numbered = (n: number): Block => ({ ...run(params({ schema_version: 2 })), payload: { ...(run(params({ schema_version: 2 })) as Extract<Block, { kind: "tool_result" }>).payload, run_number: n } } as Block);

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
