import { describe, expect, it } from "vitest";

import type { Block } from "@/lib/chat/events";
import { deriveArtifacts, emptyArtifacts, numberRuns, runNumbersSkip } from "@/lib/client/artifacts";
import type { ReportPayload } from "@/lib/report/document";
import type { CardPayload, ConfigPayload, DataPayload, DiseasePayload, MemoryPayload, RunPayload } from "@/lib/tools/types";
import { params } from "../tools/helpers";

const STATS = { peak_infections: 900, peak_day: 40, total_infected: 4000, total_deaths: 12, n_agents: 10000, sim_days: 365 };
const DISEASE: DiseasePayload = { kind: "disease", canonical_name: "measles", display_name: "Measles", parameters: {} };
const CONFIG = (new_scenario: boolean): ConfigPayload => ({
  kind: "config", applied: {}, approx_r0: 12, warnings: [], new_scenario,
  config: { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] },
});
const DATA: DataPayload & { duration_ms?: number } = { kind: "data", source: "un_wpp", iso3: "KEN", applied: { birth_rate: 28.1 }, citations: ["UN WPP 2024"], duration_ms: 310 };
const RUN: RunPayload = {
  kind: "run", run_id: "run-1", stats: STATS, stats_agents: STATS, attack_rate_pct: 40, pop_scale: 1, population: 10000, effective_params: params({}),
  warnings: [], repairs: [], data_sources: [], duration_ms: 108000, cold_start: false,
};
const result = (name: string, payload: CardPayload, ok = true): Block => ({ kind: "tool_result", id: "tu", name, ok, payload });

describe("deriveArtifacts", () => {
  it("artifacts keep data across a carried-over scenario (round-1 spec 1)", () => {
    const population = { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false };
    const carried = { ...CONFIG(true), carried_over: true, population };
    const a = deriveArtifacts([{ id: "t1", blocks: [result("configure_simulation", CONFIG(true)), result("fetch_demographics", DATA)] }, { id: "t2", blocks: [result("configure_simulation", carried)] }]);
    expect(a.data).toEqual([DATA]);
    expect(a.population).toEqual(population);
    const reset = deriveArtifacts([{ id: "t1", blocks: [result("fetch_demographics", DATA), result("configure_simulation", { ...CONFIG(true), population })] }]);
    expect(reset.data).toEqual([]);
  });

  it("a new scenario with no disease named is not headed by the earlier scenario's literature table", () => {
    const unnamed: ConfigPayload = { ...CONFIG(true), config: { ...CONFIG(true).config, disease: null } };
    const first = [result("lookup_disease", DISEASE), result("configure_simulation", CONFIG(false))];
    expect(deriveArtifacts([{ id: "t1", blocks: first }, { id: "t2", blocks: [result("configure_simulation", unnamed)] }]).disease).toBeNull();
    // looked up for the new scenario before its settings: kept
    const pertussis: DiseasePayload = { ...DISEASE, canonical_name: "pertussis", display_name: "Pertussis" };
    expect(deriveArtifacts([{ id: "t1", blocks: first }, { id: "t2", blocks: [result("lookup_disease", pertussis), result("configure_simulation", unnamed)] }]).disease).toBe(pertussis);
    // a change to the same scenario, and a scenario carried over to another place, keep the table
    const edited: ConfigPayload = { ...CONFIG(false), config: { ...CONFIG(false).config, disease: null } };
    expect(deriveArtifacts([{ id: "t1", blocks: first }, { id: "t2", blocks: [result("configure_simulation", edited)] }]).disease).toBe(DISEASE);
    expect(deriveArtifacts([{ id: "t1", blocks: first }, { id: "t2", blocks: [result("configure_simulation", { ...unnamed, carried_over: true })] }]).disease).toBe(DISEASE);
    // and a failed lookup does not count as one
    expect(deriveArtifacts([{ id: "t1", blocks: first }, { id: "t2", blocks: [result("lookup_disease", pertussis, false), result("configure_simulation", unnamed)] }]).disease).toBeNull();
  });

  it("numbers a run by the conversation's count, not by its place among the runs shown (manual testing, 2026-12-15)", () => {
    const run = (run_id: string, run_number?: number): Block => result("run_simulation", { ...RUN, run_id, ...(run_number ? { run_number } : {}) });
    // three runs are shown; two more belonged to replies that were not kept (runs 2 and 3)
    const shown = deriveArtifacts([{ id: "t1", blocks: [run("a", 1)] }, { id: "t2", blocks: [run("d", 4), run("e", 5)] }]).runs;
    expect(shown.map((r) => r.index)).toEqual([1, 4, 5]);
    expect(runNumbersSkip(shown)).toBe(true);
    // a run stored before the number was kept: its place, as before
    const old = deriveArtifacts([{ id: "t1", blocks: [run("a"), run("b")] }]).runs;
    expect(old.map((r) => r.index)).toEqual([1, 2]);
    expect(runNumbersSkip(old)).toBe(false);
    expect(runNumbersSkip([])).toBe(false);
    // a run that was never stored has no number of its own: it takes the next one, and no two runs share a number
    const mixed = deriveArtifacts([{ id: "t1", blocks: [run("a", 1), run("x"), run("b", 2), run("c", 5)] }]).runs;
    expect(mixed.map((r) => r.index)).toEqual([1, 2, 3, 5]);
  });

  it("gives stored runs their numbers from the runs table, and leaves the rest alone", () => {
    const run = (run_id: string | null, run_number?: number): Block => result("run_simulation", { ...RUN, run_id, ...(run_number ? { run_number } : {}) });
    const text: Block = { kind: "text", text: "Done." };
    const failed = result("run_simulation", { kind: "error", message: "no" } as unknown as CardPayload, false);
    const turns = [{ id: "t1", userText: "go", blocks: [text, run("a"), run("c"), run("gone"), run(null), run("b", 9), failed] }];
    const numbered = numberRuns(turns, new Map([["a", 1], ["b", 2], ["c", 3]]));
    const numbers = numbered[0].blocks.map((block) => (block.kind === "tool_result" && block.payload.kind === "run" ? block.payload.run_number ?? null : "other"));
    // a: 1; c: 3 (b was made between them); a run the table no longer has and a run never stored keep no number; a number already there stays
    expect(numbers).toEqual(["other", 1, 3, null, null, 9, "other"]);
    expect(numbered[0].userText).toBe("go");
    expect(turns[0].blocks[1]).toEqual(run("a"));                 // the stored turns are not changed
    expect(numberRuns(turns, new Map())).toEqual(turns);
  });

  it("starts empty", () => {
    expect(deriveArtifacts([])).toEqual(emptyArtifacts());
  });

  it("keeps the latest disease and configuration, the data since the last new scenario, every run, and every step", () => {
    const turns = [
      { id: "t1", blocks: [result("lookup_disease", DISEASE), result("configure_simulation", CONFIG(true)), { kind: "web_search" as const, query: "measles Kenya 2026" }] },
      { id: "t2", blocks: [result("fetch_demographics", DATA), result("fetch_vaccination_coverage", { kind: "tool_error", message: "WHO timed out" }, false)] },
      { id: "t3", blocks: [result("run_simulation", RUN)] },
      { id: "t4", blocks: [result("configure_simulation", CONFIG(true)), result("run_simulation", { ...RUN, run_id: "run-2" })] },
    ];
    const a = deriveArtifacts(turns);
    expect(a.disease).toBe(DISEASE);
    expect(a.config?.new_scenario).toBe(true);
    expect(a.data).toEqual([]);
    expect(a.runs.map((r) => [r.turnId, r.index, r.payload.run_id])).toEqual([["t3", 1, "run-1"], ["t4", 2, "run-2"]]);
    expect(a.activity.map((s) => [s.turnId, s.kind, s.name, s.ok, s.durationMs])).toEqual([
      ["t1", "tool", "lookup_disease", true, null], ["t1", "tool", "configure_simulation", true, null], ["t1", "web_search", "web_search", true, null],
      ["t2", "tool", "fetch_demographics", true, 310], ["t2", "tool", "fetch_vaccination_coverage", false, null],
      ["t3", "tool", "run_simulation", true, 108000], ["t4", "tool", "configure_simulation", true, null], ["t4", "tool", "run_simulation", true, 108000],
    ]);
    expect(a.activity[2].detail).toBe("measles Kenya 2026");
    // a step carries no words of a language: the page names it from its tool, and the detail is the payload's own fields
    for (const step of a.activity) expect(step).not.toHaveProperty("label");
    expect(a.activity[3].detail).toBe("source: un_wpp; iso3: KEN; applied: birth_rate: 28.1; citations: UN WPP 2024");
    expect(a.activity[4].detail).toBe("message: WHO timed out");
    expect(deriveArtifacts(turns.slice(0, 3)).data).toEqual([DATA]);
  });
});

describe("deriveArtifacts and the report", () => {
  const REPORT: ReportPayload = { kind: "report", report_id: "rep-1", version: 1, title: "T", sections: [{ id: "summary", heading: "Summary" }], words: 120 };

  it("keeps the latest report and clears it on a new scenario", () => {
    expect(emptyArtifacts().report).toBeNull();
    const turns = [
      { id: "t1", blocks: [result("run_simulation", RUN), result("write_report", REPORT)] },
      { id: "t2", blocks: [result("write_report", { ...REPORT, version: 2 })] },
    ];
    expect(deriveArtifacts(turns).report).toEqual({ ...REPORT, version: 2 });
    expect(deriveArtifacts([...turns, { id: "t3", blocks: [result("configure_simulation", CONFIG(true))] }]).report).toBeNull();
    expect(deriveArtifacts([...turns, { id: "t3", blocks: [result("write_report", { kind: "tool_error", message: "x" }, false)] }]).report).toEqual({ ...REPORT, version: 2 });
    expect(deriveArtifacts(turns).activity.map((s) => s.name)).toEqual(["run_simulation", "write_report", "write_report"]);
  });
});

describe("deriveArtifacts and the parameters", () => {
  const P1 = params({ n_agents: 5000 });
  const P2 = params({ n_agents: 7000 });

  it("keeps the parameters of the latest configuration, data step, or run: what the next run uses", () => {
    expect(emptyArtifacts().params).toBeNull();
    const turns = [
      { id: "t1", blocks: [result("configure_simulation", { ...CONFIG(true), params: P1 })] },
      { id: "t2", blocks: [result("fetch_demographics", { ...DATA, params: P2 })] },
      { id: "t3", blocks: [result("run_simulation", { ...RUN, effective_params: params({ n_agents: 9000 }) })] },
      { id: "t4", blocks: [result("configure_simulation", { ...CONFIG(false), params: P1 })] },
    ];
    expect(deriveArtifacts(turns.slice(0, 1)).params).toEqual(P1);
    expect(deriveArtifacts(turns.slice(0, 2)).params).toEqual(P2);
    expect(deriveArtifacts(turns.slice(0, 3)).params?.run.n_agents).toBe(9000);
    expect(deriveArtifacts(turns).params).toEqual(P1);
  });

  it("falls back to the latest run for conversations stored before the payloads carried parameters", () => {
    const turns = [
      { id: "t1", blocks: [result("configure_simulation", CONFIG(true))] },
      { id: "t2", blocks: [result("fetch_demographics", DATA)] },
    ];
    expect(deriveArtifacts(turns).params).toBeNull();
    const ran = [...turns, { id: "t3", blocks: [result("run_simulation", RUN)] }];
    expect(deriveArtifacts(ran).params).toEqual(RUN.effective_params);
    expect(deriveArtifacts([...ran, { id: "t4", blocks: [result("fetch_demographics", DATA)] }]).params).toEqual(RUN.effective_params);
    expect(deriveArtifacts([...ran, { id: "t4", blocks: [result("configure_simulation", CONFIG(true))] }]).params).toBeNull();
  });

  it("migrates a v1 payload stored before schema v2 on read", () => {
    const stored = [{ id: "t0", blocks: [result("configure_simulation", { ...CONFIG(true), params: { disease_type: "sir", beta: 5, n_agents: 123 } as never })] }];
    expect(deriveArtifacts(stored).params?.run.n_agents).toBe(123);
  });
});

describe("deriveArtifacts and the memory", () => {
  const MEMORY: MemoryPayload = { kind: "memory", memory_id: "m1", memory_kind: "preference", text: "Prefers tables", replaced: false };

  it("counts successful remember calls so the tab knows to re-read the list", () => {
    expect(emptyArtifacts().memoryWrites).toBe(0);
    const turns = [
      { id: "t1", blocks: [result("remember", MEMORY), result("remember", { ...MEMORY, memory_id: "m2" })] },
      { id: "t2", blocks: [result("remember", { kind: "tool_error", message: "x" }, false)] },
    ];
    expect(deriveArtifacts(turns).memoryWrites).toBe(2);
    expect(deriveArtifacts(turns).activity.map((s) => s.name)).toEqual(["remember", "remember", "remember"]);
    expect(deriveArtifacts([...turns, { id: "t3", blocks: [result("configure_simulation", CONFIG(true))] }]).memoryWrites).toBe(2);
  });
});

describe("the sources follow the parameters (follow-up spec 8.4)", () => {
  it("come from the payload that gave the parameters, and are none for a payload stored before them", () => {
    const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 };
    const config = (sources?: Record<string, string>, fresh = false) => ({ kind: "config" as const, applied: {}, approx_r0: 2, config: { disease: null, disease_type: "sir", country: null, n_agents: 10000, sim_dur_years: 1, dur_inf: 10, dur_exp: null, interventions: [] }, warnings: [], new_scenario: fresh, params: params({}), ...(sources ? { sources } : {}) });
    const block = (name: string, payload: unknown) => ({ kind: "tool_result" as const, id: name, name, ok: true, payload } as never);
    const run = { kind: "run" as const, run_id: "r", stats, stats_agents: stats, attack_rate_pct: 1, pop_scale: 1, population: 10000, effective_params: params({}), warnings: [], repairs: [], data_sources: [], duration_ms: 1, cold_start: false, sources: { "run.n_agents": "default" } };
    expect(emptyArtifacts().sources).toBeNull();
    expect(deriveArtifacts([{ id: "t1", blocks: [block("configure_simulation", config({ "disease.beta": "user" }))] }]).sources).toEqual({ "disease.beta": "user" });
    expect(deriveArtifacts([{ id: "t1", blocks: [block("configure_simulation", config({ "disease.beta": "user" })), block("run_simulation", run)] }]).sources).toEqual({ "run.n_agents": "default" });
    expect(deriveArtifacts([{ id: "t1", blocks: [block("configure_simulation", config({ "disease.beta": "user" })), block("configure_simulation", config())] }]).sources).toBeNull();
    const data = { kind: "data" as const, source: "un_wpp" as const, iso3: "KEN", applied: {}, citations: [], params: params({}), sources: { "demographics.birth_rate": "fetch" } };
    expect(deriveArtifacts([{ id: "t1", blocks: [block("configure_simulation", config({ "disease.beta": "user" })), block("fetch_demographics", data)] }]).sources).toEqual({ "demographics.birth_rate": "fetch" });
    expect(deriveArtifacts([{ id: "t1", blocks: [block("configure_simulation", config({ "disease.beta": "user" })), block("fetch_demographics", { ...data, params: undefined })] }]).sources).toEqual({ "disease.beta": "user" });
  });
});

describe("the references follow the sources (follow-up spec 9.4)", () => {
  it("come from the payload that gave the parameters", () => {
    const config = (extra: Record<string, unknown>) => ({ kind: "config" as const, applied: {}, approx_r0: 2, config: { disease: null, disease_type: "sir", country: null, n_agents: 10000, sim_dur_years: 1, dur_inf: 10, dur_exp: null, interventions: [] }, warnings: [], new_scenario: false, params: params({}), ...extra });
    const block = (payload: unknown) => ({ kind: "tool_result" as const, id: "t", name: "configure_simulation", ok: true, payload } as never);
    const noted = { sources: { "disease.beta": "reference" }, references: { "disease.beta": "A review (2017)" } };
    expect(emptyArtifacts().references).toBeNull();
    expect(deriveArtifacts([{ id: "t1", blocks: [block(config(noted))] }]).references).toEqual({ "disease.beta": "A review (2017)" });
    expect(deriveArtifacts([{ id: "t1", blocks: [block(config(noted)), block(config({ sources: { "disease.beta": "user" } }))] }]).references).toBeNull();
  });
});
