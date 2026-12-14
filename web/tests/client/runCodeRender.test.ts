import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RunsSection } from "@/components/panel/RunsSection";
import { OwnRunsProvider, RunCode } from "@/components/RunCode";
import { RunSummary } from "@/components/RunSummary";
import type { Block } from "@/lib/chat/events";
import { deriveArtifacts } from "@/lib/client/artifacts";
import type { RunPayload } from "@/lib/tools/types";
import { params } from "../tools/helpers";

const STATS = { peak_infections: 900, peak_day: 40, total_infected: 4000, total_deaths: 12, n_agents: 10000, sim_days: 365, solver: "ode" };
const payload = (run_id: string | null) => ({
  kind: "run", run_id, stats: STATS, stats_agents: STATS, attack_rate_pct: 40, pop_scale: 1, population: 10000, effective_params: params({ schema_version: 2 }), warnings: [], repairs: [], data_sources: [], duration_ms: 1000, cold_start: false,
  series: { day: [0, 1], n_infected: [1, 2], n_infectious: [1, 2], n_susceptible: [9, 8], cum_infections: [1, 2], new_infections: [1, 1], n_recovered: [0, 0], new_deaths: [0, 0], cum_deaths: [0, 0] },
}) as unknown as RunPayload;
const own = (child: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(OwnRunsProvider, { value: true }, child));
const BUTTON = "Download Starsim code";

describe("the download of a run's Starsim code (the owner, 2026-12-14)", () => {
  it("is offered under a run of the reader's own conversation, in the conversation and in the Runs section", () => {
    const card = own(createElement(RunSummary, { payload: payload("run-1") }));
    expect(card).toContain(BUTTON);
    expect(card).toContain("A Python script that runs this simulation again in Starsim.");
    const block = { kind: "tool_result", id: "tu", name: "run_simulation", ok: true, payload: payload("run-1") } as unknown as Block;
    const section = own(createElement(RunsSection, { runs: deriveArtifacts([{ id: "t1", blocks: [block] }]).runs, onChartView: () => {} }));
    expect(section.match(new RegExp(BUTTON, "g"))).toHaveLength(1);
  });

  it("is not offered on a shared page or in the tutorial, whose runs are not the reader's, nor for a run that was not stored", () => {
    expect(renderToStaticMarkup(createElement(RunSummary, { payload: payload("run-1") }))).not.toContain(BUTTON);
    expect(renderToStaticMarkup(createElement(RunCode, { runId: "run-1" }))).toBe("");
    expect(own(createElement(RunSummary, { payload: payload(null) }))).not.toContain(BUTTON);
  });
});
