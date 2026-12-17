import { describe, expect, it } from "vitest";

import type { Block } from "@/lib/chat/events";
import { formatDuration, summarizeActivity } from "@/lib/client/activity";
import { toolName } from "@/lib/client/toolLine";
import { statusText } from "@/lib/client/turn";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { LOCALES } from "@/lib/i18n/locales";

const STATS = { peak_infections: 9, peak_day: 4, total_infected: 40, total_deaths: 0, n_agents: 100, sim_days: 30 };
const run = (duration_ms: number, ok = true): Block => ({
  kind: "tool_result", id: "tu", name: "run_simulation", ok,
  payload: ok
    ? { kind: "run", run_id: null, stats: STATS, stats_agents: STATS, attack_rate_pct: 40, pop_scale: 1, population: 100, effective_params: {} as never, warnings: [], repairs: [], data_sources: [], duration_ms, cold_start: false }
    : { kind: "tool_error", message: "boom" },
});
const tool = (name: string, payload: Extract<Block, { kind: "tool_result" }>["payload"], ok = true): Block => ({ kind: "tool_result", id: "tu", name, ok, payload });
const fetched = tool("fetch_demographics", { kind: "data", source: "un_wpp", iso3: "KEN", applied: {}, citations: [] });

describe("summarizeActivity", () => {
  it("names a parameter list by its count, and a stored result without the payload by its label", () => {
    expect(summarizeActivity(en, [tool("describe_parameters", { kind: "parameters", model: "seir", disease: "measles", count: 31 })])).toBe("Listed 31 parameters");
    expect(summarizeActivity(en, [tool("describe_parameters", { kind: "tool_error", message: "{}" })])).toBe("Parameter list");
  });

  it("names each step in order and counts the fetches, searches, and pages", () => {
    const blocks: Block[] = [
      tool("lookup_disease", { kind: "disease", canonical_name: "measles", display_name: "Measles", parameters: {} }),
      tool("configure_simulation", { kind: "config", applied: {}, approx_r0: 12, warnings: [], new_scenario: true, config: { disease: "measles", disease_type: "sir", country: null, n_agents: 1, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] } }),
      tool("fetch_demographics", { kind: "data", source: "un_wpp", iso3: "KEN", applied: {}, citations: [] }),
      tool("fetch_health_system", { kind: "data", source: "wb_data360", iso3: "KEN", applied: {}, citations: [] }),
      tool("fetch_vaccination_coverage", { kind: "data", source: "who_gho", iso3: "KEN", applied: {}, citations: [] }),
      run(108000),
    ];
    expect(summarizeActivity(en, blocks)).toBe("Looked up Measles · Started a new scenario · Fetched 3 data sources · Ran the simulation, 1.8 min");
    // a run held back for the user's choice (initial cases below one agent) did not run
    expect(summarizeActivity(en, [tool("run_simulation", { kind: "tool_error", message: "Not run yet" })])).toBe("Asked before running");
    expect(summarizeActivity(en, [{ kind: "web_search", query: "a" }, { kind: "web_search", query: "b" }, { kind: "web_fetch", url: "https://x", title: "X" }])).toBe("Searched the web (2) · Read 1 page");
    expect(summarizeActivity(en, [tool("configure_simulation", { kind: "config", applied: {}, approx_r0: 2, warnings: [], new_scenario: false, config: { disease: null, disease_type: "sir", country: null, n_agents: 1, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] } }), tool("fetch_demographics", { kind: "data", source: "un_wpp", iso3: "KEN", applied: {}, citations: [] })])).toBe("Configured the simulation · Fetched 1 data source");
    expect(summarizeActivity(en, [run(0, false)])).toBe("⚠ Simulation failed");
    expect(summarizeActivity(en, [tool("fetch_vaccination_coverage", { kind: "tool_error", message: "x" }, false)])).toBe("⚠ Vaccination coverage failed");
    expect(summarizeActivity(en, [{ kind: "text", text: "hi" }])).toBe("");
  });

  it("formats durations as seconds under a minute and minutes with one decimal above", () => {
    expect(formatDuration(en, 300)).toBe("1 s");
    expect(formatDuration(en, 42000)).toBe("42 s");
    expect(formatDuration(en, 108000)).toBe("1.8 min");
    expect(formatDuration(en, 120000)).toBe("2 min");
  });
});

describe("summarizeActivity for the report", () => {
  it("says the report was written, with its version", () => {
    const payload = { kind: "report" as const, report_id: "rep-1", version: 2, title: "T", sections: [], words: 100 };
    expect(summarizeActivity(en, [tool("write_report", payload)])).toBe("Wrote the report, version 2");
    expect(summarizeActivity(en, [tool("write_report", { kind: "tool_error", message: "x" }, false)])).toBe("⚠ Report failed");
  });
});

describe("summarizeActivity for a memory", () => {
  it("says what was remembered, and names the tool", () => {
    expect(summarizeActivity(en, [tool("remember", { kind: "memory", memory_id: "m1", memory_kind: "preference", text: "Prefers tables", replaced: false })])).toBe("Remembered: Prefers tables");
    expect(summarizeActivity(en, [tool("remember", { kind: "tool_error", message: "x" }, false)])).toBe("⚠ Memory failed");
    expect(toolName(en, "remember")).toEqual({ icon: "🧠", name: "Memory" });
    expect(statusText(en, { tool: "remember" })).toBe("Remembering…");
  });
});

describe("the steps of a reply in French", () => {
  const fr = catalogueFor("fr");

  it("counts one fetch and three", () => {
    expect(summarizeActivity(fr, [fetched])).toBe("1 source de données récupérée");
    expect(summarizeActivity(fr, [fetched, fetched, fetched])).toBe("3 sources de données récupérées");
  });

  it("names a failed step by its tool", () => {
    expect(summarizeActivity(fr, [run(0, false)])).toBe("⚠ Échec : Simulation");
    expect(summarizeActivity(fr, [fetched, run(0, false)])).toBe("1 source de données récupérée · ⚠ Échec : Simulation");
  });

  it("gives a run its time, in the units French writes", () => {
    expect(summarizeActivity(fr, [run(108000)])).toBe("Simulation effectuée en 1.8 min");
    expect(summarizeActivity(fr, [run(42000)])).toBe("Simulation effectuée en 42 s");
  });
});

describe("a tool the catalogue has no word for", () => {
  it.each(LOCALES)("in %s, is named by its own name: as a step, as a failure and as a status", (locale) => {
    const t = catalogueFor(locale);
    const done = summarizeActivity(t, [tool("something_new", { kind: "tool_error", message: "x" })]);
    const failed = summarizeActivity(t, [tool("something_new", { kind: "tool_error", message: "x" }, false)]);
    const status = statusText(t, { tool: "something_new" });
    expect(done).toBe("something_new");
    expect(failed).toBe(`⚠ ${t.activity.summary.failed("something_new")}`);
    for (const text of [failed, status]) expect(text).toContain("something_new");
    for (const text of [done, failed, status]) expect(text).not.toContain("undefined");
    // a name an object has of its own is no tool either
    expect(summarizeActivity(t, [tool("constructor", { kind: "tool_error", message: "x" })])).toBe("constructor");
    if (locale !== "en") {
      expect(failed).not.toBe(summarizeActivity(en, [tool("something_new", { kind: "tool_error", message: "x" }, false)]));
      expect(status).not.toBe(statusText(en, { tool: "something_new" }));
    }
  });
});

describe("the time a step took", () => {
  it.each([
    ["en", "42 s", "1.8 min"],
    ["es", "42 s", "1.8 min"],
    ["fr", "42 s", "1.8 min"],
    ["zh", "42 秒", "1.8 分钟"],
  ] as const)("in %s, is %s under a minute and %s above, the number written one way", (locale, seconds, minutes) => {
    const t = catalogueFor(locale);
    expect(formatDuration(t, 42000)).toBe(seconds);
    expect(formatDuration(t, 108000)).toBe(minutes);
    expect(formatDuration(t, 120000)).toBe(minutes.replace("1.8", "2"));
  });
});
