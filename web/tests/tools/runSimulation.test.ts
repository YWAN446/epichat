import { describe, expect, it } from "vitest";

import type { SimSuccess } from "@/lib/sim/client";
import { validateParams } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { SMALL_SEED_HELD, compareRuns, runSimulation, seedHold } from "@/lib/tools/runSimulation";
import { makeDeps, params, rf } from "./helpers";

const STATS = { peak_infections: 900, peak_day: 40, total_infected: 6000, total_deaths: 12, n_agents: 50000, sim_days: 366 };
function success(over: Partial<SimSuccess> = {}): SimSuccess {
  return {
    ok: true, effective_params: params({ n_agents: 50000 }), population: 213_000_000,
    stats: { ...STATS, peak_infections: 900 * 4260, total_infected: 6000 * 4260, total_deaths: 12 * 4260 },
    stats_agents: STATS, series: { day: [0, 1], n_infectious: [500, 600], n_infected: [500, 600] }, pop_scale: 4260, repairs: [], attempts: 1,
    duration_ms: 7000, cold_start: false, starsim_version: "3.3.2", ...over,
  };
}

describe("run_simulation", () => {
  it("records the mode of the first run when none was chosen", async () => {
    const deps = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 50000 } as never, deps);
    expect(deps.scenario.params?.run.solver).toBeNull();
    await runSimulation({}, deps);
    expect(deps.sent[0].run.solver).toBe("ode");                       // a compartmental model is the recommendation (2026-12-05)
    expect(deps.scenario.params?.run.solver).toBe("ode");
    // agents where the rule recommends them: few initial infections at a low R0 can die out by chance
    const few = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 10000, r0: 1.5, seed_count: 2 } as never, few);
    await runSimulation({}, few);
    expect(few.sent[0].run.solver).toBe("abm");
  });

  it("keeps a mode the user chose", async () => {
    const deps = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 50000, solver: "ode" } as never, deps);
    await runSimulation({}, deps);
    expect(deps.sent[0].run.solver).toBe("ode");
    expect(deps.scenario.params?.run.solver).toBe("ode");
  });

  it("runs with the population scale, records the run, and returns stats without the series", async () => {
    const deps = makeDeps({ simulate: success(), runId: "run-9" });
    await configureSimulation({ disease: "dengue", model: "sir", n_agents: 50000, solver: "abm" } as never, deps);
    deps.scenario.totalPopulation = 213_000_000;
    deps.scenario.dataSources.push(rf("total_population", 213_000_000, "UN WPP 2024"));
    deps.scenario.reportCurrent = true;
    const out = await runSimulation({}, deps);
    expect(out.isError).toBeUndefined();
    const body = JSON.parse(out.content);
    expect(body.stats).toEqual(success().stats);
    expect(body.attack_rate_pct).toBe(12);
    expect(body.pop_scale).toBe(4260);
    expect(body.series).toBeUndefined();
    expect(body.data_sources).toEqual([{ field: "total_population", value: 213_000_000, citation: "UN WPP 2024" }]);
    expect(out.payload).toMatchObject({ kind: "run", run_id: "run-9", attack_rate_pct: 12, pop_scale: 4260, population: 213_000_000, series: { day: [0, 1] } });
    expect(deps.scenario.hasRun).toBe(true);
    expect(deps.scenario.reportCurrent).toBe(false);
    expect(deps.runs).toHaveLength(1);
    expect(deps.runs[0].popScale).toBe(4260);
    expect(deps.runs[0].result.ok).toBe(true);
  });

  it("uses pop_scale 1 without a population and rounds the reported scale", async () => {
    const deps = makeDeps({ simulate: success({ population: 10000, pop_scale: 1 }) });
    await configureSimulation({ disease: "dengue", model: "sir", solver: "abm" } as never, deps);
    deps.scenario.totalPopulation = 12345;
    await runSimulation({}, deps);
    expect(deps.runs[0].popScale).toBeCloseTo(1.2345, 9);
    const unscaled = await runSimulation({}, makeDeps({ simulate: success(), scenario: { ...deps.scenario, totalPopulation: null } }));
    expect(JSON.parse(unscaled.content).pop_scale).toBe(1);
  });

  it("reports a failed run as a SIMULATION ERROR with the repair log and still records it", async () => {
    const repairs = [{ attempt: 1, error: "KeyError: dur_exp", changes: [{ field: "dur_exp", from: null, to: 5 }], usage: { model: "claude-opus-5-5", input_tokens: 10, output_tokens: 5 } }];
    const deps = makeDeps({ simulate: { ok: false, status: 500, kind: "execution_failed", detail: "Traceback …", repairs, attempts: 2 } });
    await configureSimulation({ disease: "dengue", model: "sir" } as never, deps);
    const out = await runSimulation({}, deps);
    expect(out.isError).toBe(true);
    expect(out.content.startsWith("SIMULATION ERROR: Traceback …")).toBe(true);
    expect(out.content).toContain('"attempt": 1');
    expect(out.payload).toMatchObject({ kind: "tool_error" });
    expect(deps.scenario.hasRun).toBe(false);
    expect(deps.runs[0].result.ok).toBe(false);
  });

  it("explains a timeout and a cap refusal in terms the model can act on", async () => {
    const timeout = makeDeps({ simulate: { ok: false, status: 504, kind: "timeout", detail: "The simulation timed out after 120 seconds.", repairs: [], attempts: 1, seconds: 120 } });
    await configureSimulation({ disease: "dengue", model: "sir" } as never, timeout);
    expect((await runSimulation({}, timeout)).content).toBe("SIMULATION ERROR: The simulation timed out after 120 seconds. Fewer agents or a shorter duration usually fixes this.");
    const capped = makeDeps({ simulate: { ok: false, status: 422, kind: "too_large", detail: "n_agents × sim_dur_years = 2,000,000 exceeds the cap of 500,000 agent-years; reduce n_agents or sim_dur_years", repairs: [], attempts: null } });
    await configureSimulation({ disease: "dengue", model: "sir" } as never, capped);
    expect((await runSimulation({}, capped)).content).toBe("SIMULATION ERROR: n_agents × sim_dur_years = 2,000,000 exceeds the cap of 500,000 agent-years; reduce n_agents or sim_dur_years");
  });

  it("warns that deaths count the disease only when demographics are on, and summarizes replicates without the bands", async () => {
    const replicates = { n: 3, seeds: [1, 2, 3], representative: 2, stats: [STATS, STATS, STATS], bands: { n_infectious: { p10: [1, 2], p90: [3, 4] }, cum_infections: { p10: [1, 2], p90: [3, 4] } } };
    const deps = makeDeps({ simulate: success({ replicates }) });
    await configureSimulation({ disease: "dengue", model: "sir", country_iso3: "KEN" } as never, deps);
    deps.scenario.params = params({ ...deps.scenario.params, demographics: { ...deps.scenario.params!.demographics, use_demographics: true } });
    const out = await runSimulation({}, deps);
    const body = JSON.parse(out.content);
    expect(body.warnings).toContain("Deaths in this run count disease deaths only; cum_deaths_all is deaths from every cause, the disease included, and no chart shows it.");
    expect(body.replicates).toEqual({ n: 3, seeds: [1, 2, 3], representative: 2, stats: [STATS, STATS, STATS] });
    expect(out.payload).toMatchObject({ kind: "run", replicates: { n: 3 } });
    expect((out.payload as { replicates?: { bands?: unknown } }).replicates?.bands).toBeUndefined();
  });

  it("requires configuration and tolerates a failed run insert", async () => {
    expect((await runSimulation({}, makeDeps())).content).toBe("Call configure_simulation first to establish the simulation before running.");
    const deps = makeDeps({ simulate: success(), runId: null });
    await configureSimulation({ disease: "dengue", model: "sir" } as never, deps);
    const out = await runSimulation({}, deps);
    expect(out.payload).toMatchObject({ kind: "run", run_id: null });
  });
});

describe("run_simulation: diagnostics and the comparison", () => {
  const diagnostics = [{
    id: "unfinished", severity: "warning" as const, title: "The run ended before the epidemic did", evidence: { last_infectious: 40 },
    levers: [{ patch: { "run.sim_dur_years": 2 }, current: { "run.sim_dur_years": 1 }, direction: "increase" as const, rationale: "r", basis: "rule" as const }],
  }];

  it("passes the diagnostics and the disease along, and compares with the previous run", async () => {
    const agents = { ...STATS, peak_infections: 800, peak_day: 35, total_infected: 5000, total_deaths: 10 };
    const previous = { id: "run-8", effectiveParams: params({ n_agents: 50000, dur_inf: 10 }), stats: { ...agents, peak_infections: 800 * 4260, total_infected: 5000 * 4260, total_deaths: 10 * 4260 }, statsAgents: agents, popScale: 4260, diagnostics: [] };
    const deps = makeDeps({ simulate: success({ diagnostics, effective_params: params({ n_agents: 50000, dur_inf: 8 }) }), previousRun: previous });
    await configureSimulation({ disease: "dengue", model: "sir", n_agents: 50000, solver: "abm" } as never, deps);
    deps.scenario.totalPopulation = 213_000_000;
    deps.scenario.hasRun = true;
    const out = await runSimulation({}, deps);
    const body = JSON.parse(out.content);
    expect(deps.simulated).toEqual([{ popScale: 4260, contextText: "", disease: "dengue" }]);
    expect(body.diagnostics).toEqual(diagnostics);
    expect(body.compare).toEqual({
      previous_run_id: "run-8",
      changed: [{ path: "disease.dur_inf.mean_days", from: 10, to: 8 }],
      stats_delta: { peak_infections: 100 * 4260, peak_day: 5, total_infected: 1000 * 4260, total_deaths: 2 * 4260 },
      pop_scale: { from: 4260, to: 4260 },
      peak_not_comparable: true,          // the stored run has no peak_infectious: it counted the infectious only
    });
    expect(out.payload).toMatchObject({ kind: "run", diagnostics, compare: { previous_run_id: "run-8" } });
  });

  it("says when the previous run was made in the other mode (test run, 2026-12-11)", async () => {
    const agents = { ...STATS, peak_infections: 800, peak_day: 35, total_infected: 5000, total_deaths: 10, peak_infectious: 700 };
    const earlier = (solver?: string) => ({ id: "run-8", effectiveParams: params({ n_agents: 50000 }), stats: { ...agents, ...(solver ? { solver } : {}) }, statsAgents: agents, popScale: 4260 });
    const compared = async (solver?: string) => {
      const deps = makeDeps({ simulate: success({ stats: { ...agents, solver: "abm" } }), previousRun: earlier(solver) as never });
      await configureSimulation({ n_agents: 50000 } as never, deps);
      deps.scenario.hasRun = true;
      return JSON.parse((await runSimulation({}, deps)).content).compare;
    };
    expect((await compared("ode")).mode_changed).toEqual({ from: "ode", to: "abm" });
    expect(await compared("abm")).not.toHaveProperty("mode_changed");
    expect(await compared()).not.toHaveProperty("mode_changed");                    // a run stored without its mode
  });

  it("says when the previous run was made on another version of Starsim", async () => {
    const agents = { ...STATS, peak_infections: 800, peak_day: 35, total_infected: 5000, total_deaths: 10, peak_infectious: 700 };
    const earlier = (version?: string) => ({ id: "run-8", effectiveParams: params({ n_agents: 50000 }), stats: { ...agents, ...(version ? { starsim_version: version } : {}) }, statsAgents: agents, popScale: 4260 });
    const compared = async (version?: string) => {
      const deps = makeDeps({ simulate: success({ starsim_version: "4.0.0" }), previousRun: earlier(version) as never });
      await configureSimulation({ n_agents: 50000 } as never, deps);
      deps.scenario.hasRun = true;
      return JSON.parse((await runSimulation({}, deps)).content).compare;
    };
    expect((await compared("4.0.0rc5")).starsim_changed).toEqual({ from: "4.0.0rc5", to: "4.0.0" });
    expect(await compared("4.0.0")).not.toHaveProperty("starsim_changed");
    expect(await compared()).not.toHaveProperty("starsim_changed");                 // a run stored without its version
  });

  it("has no compare before the first run, reads the previous run only after one, and detects the disease from the text", async () => {
    const deps = makeDeps({ simulate: success(), previousRun: null, contextText: "whooping cough in Kenya" });
    await configureSimulation({ n_agents: 50000 } as never, deps);
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.compare).toBeNull();
    expect(body.diagnostics).toEqual([]);
    expect(deps.previousReads).toBe(0);
    expect(deps.simulated[0].disease).toBe("pertussis");
    await runSimulation({}, deps);
    expect(deps.previousReads).toBe(1);
    // a new scenario with no disease named is run with none, whatever the conversation's text says
    await configureSimulation({ start_new_scenario: true, n_agents: 50000 } as never, deps);
    await runSimulation({}, deps);
    expect(deps.simulated[deps.simulated.length - 1].disease).toBeNull();
    expect(JSON.parse((await runSimulation({}, deps)).content).compare).toBeNull(); // the store had no previous run
  });

  it("caps the disease name it sends at the service's 80 characters", async () => {
    const deps = makeDeps({ simulate: success() });
    await configureSimulation({ disease: "a".repeat(100) } as never, deps);
    await runSimulation({}, deps);
    expect(deps.simulated[0].disease).toHaveLength(80);
  });

  it("compares across a change of population scale by rescaling the previous run to today's scale", async () => {
    const agents = { ...STATS, peak_infections: 800, peak_day: 35, total_infected: 5000, total_deaths: 10 };
    const previous = { id: "run-8", effectiveParams: params({ n_agents: 50000 }), stats: agents, statsAgents: agents, popScale: 1, diagnostics: [] };
    const deps = makeDeps({ simulate: success(), previousRun: previous });
    await configureSimulation({ disease: "dengue", model: "sir", n_agents: 50000, solver: "abm" } as never, deps);
    deps.scenario.totalPopulation = 213_000_000; // fetched between the runs: scale 1 → 4260
    deps.scenario.hasRun = true;
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.compare.pop_scale).toEqual({ from: 1, to: 4260 });
    expect(body.compare.stats_delta).toEqual({ peak_infections: 100 * 4260, peak_day: 5, total_infected: 1000 * 4260, total_deaths: 2 * 4260 });
  });

  it("compare holds when n_agents changes", () => {
    // round-1 spec 2: 10,000 agents at 5,000 people each, then 50,000 agents at 1,000 each, for the same 50 million people
    const before = { ...STATS, n_agents: 10_000, total_infected: 8_000 };
    const previous = { id: "run-1", effectiveParams: params({ n_agents: 10_000 }), stats: before, statsAgents: before, popScale: 5_000, diagnostics: [] };
    const now = { ...STATS, n_agents: 50_000, total_infected: 40_500 };
    const result = success({ effective_params: params({ n_agents: 50_000 }), stats_agents: now, stats: { ...now, total_infected: 40_500_000 }, pop_scale: 1_000 });
    expect(compareRuns(previous, result, 1_000).stats_delta.total_infected).toBe(500_000);
  });
});

describe("run_simulation and an ODE run", () => {
  it("gives a run with replicates by their means: in its stats, to the assistant, and in the comparison (owner's test 2026-12-04)", async () => {
    const each = [{ ...STATS, peak_day: 10, peak_infections: 100, total_infected: 1000, total_deaths: 2 }, { ...STATS, peak_day: 20, peak_infections: 300, total_infected: 2000, total_deaths: 4 }, { ...STATS, peak_day: 33, peak_infections: 500, total_infected: 3000, total_deaths: 9 }];
    const replicates = { n: 3, seeds: [1, 2, 3], representative: 2, stats: each, bands: {} };
    const deps = makeDeps({ simulate: success({ stats: each[1], replicates, population: 10_000 }) });
    deps.scenario.params = params({});
    const out = await runSimulation({}, deps);
    const summary = { n: 3, died_out: 0, peak_day: { mean: 21, median: 20, min: 10, max: 33 }, peak_infections: { mean: 300, median: 300, min: 100, max: 500 }, total_infected: { mean: 2000, median: 2000, min: 1000, max: 3000 }, total_deaths: { mean: 5, median: 4, min: 2, max: 9 }, attack_rate_pct: { mean: 20, median: 20, min: 10, max: 30 } };
    expect((out.payload as { stats: { replicate_summary?: unknown; peak_day: number } }).stats).toMatchObject({ replicate_summary: summary, peak_day: 20 });   // the stored stats keep the drawn replicate's own
    const told = JSON.parse(out.content);
    expect(told.stats).toMatchObject({ peak_day: 20, peak_infections: 300, total_infected: 2000, total_deaths: 4, replicate_summary: summary });
    expect(told.attack_rate_pct).toBe(20);
    const result = success({ stats: { ...each[1], replicate_summary: summary }, stats_agents: { ...STATS, n_agents: 10_000 } });
    const previous = { id: "p", effectiveParams: result.effective_params, stats: { ...each[0], replicate_summary: { ...summary, total_infected: { mean: 1400, median: 1500, min: 1000, max: 3000 } } }, statsAgents: { ...each[0], n_agents: 10_000 }, popScale: 1, diagnostics: [] };
    expect(compareRuns(previous, result, 1).stats_delta).toMatchObject({ total_infected: 500, peak_day: 0 });
    // run audit, 2026-12-07: the change in die-outs is carried, and a run summarised by its mean is not this run's kind
    const now = compareRuns(previous, success({ stats: { ...each[1], replicate_summary: { ...summary, n: 10, died_out: 4 } }, stats_agents: { ...STATS, n_agents: 10_000 } }), 1);
    expect(now.died_out).toEqual({ from: "0 of 3", to: "4 of 10" });
    expect(now).not.toHaveProperty("replicates_not_comparable");
    const mean = (s: { mean: number; min: number; max: number }) => ({ mean: s.mean, min: s.min, max: s.max });
    const old = { n: 3, peak_day: mean(summary.peak_day), peak_infections: mean(summary.peak_infections), total_infected: mean(summary.total_infected), total_deaths: mean(summary.total_deaths) };
    const against = compareRuns({ ...previous, stats: { ...each[0], replicate_summary: old as never } }, result, 1);
    expect(against.replicates_not_comparable).toBe(true);
    expect(against).not.toHaveProperty("died_out");
  });

  it("tells the assistant the run's number in the Runs section (audit 2026-12-07)", async () => {
    const deps = makeDeps({ simulate: success(), runId: "run-9" });
    deps.scenario.params = params({});
    expect(JSON.parse((await runSimulation({}, deps)).content)).not.toHaveProperty("run_number");      // no store to ask
    expect((await runSimulation({}, deps)).payload).not.toHaveProperty("run_number");
    deps.runNumber = async () => 5;
    const told = await runSimulation({}, deps);
    expect(JSON.parse(told.content).run_number).toBe(5);
    expect((told.payload as { run_number?: number }).run_number).toBe(5);      // and the Runs section shows the same number
  });

  it("passes the solver and Starsim's R0 through, and has no replicates or notes for a run that ran once", async () => {
    const result = success();
    result.stats = { ...result.stats, solver: "ode", r0_model: 2.5 };
    expect(result).not.toHaveProperty("replicates");
    const deps = makeDeps({ simulate: result, runId: "run-1" });
    deps.scenario.params = params({ disease_type: "sir" });
    const out = await runSimulation({}, deps);
    const body = JSON.parse(out.content);
    expect(body.stats).toMatchObject({ solver: "ode", r0_model: 2.5 });
    expect(body).not.toHaveProperty("replicates");
    expect(body).not.toHaveProperty("applied");
    expect(out.payload).toMatchObject({ kind: "run", stats: { solver: "ode" } });
    expect(out.payload).not.toHaveProperty("replicates");
  });
});

describe("run_simulation and a fitted lever (Part 2, 7.7)", () => {
  it("notes a fitted beta", async () => {
    const result = success();
    result.stats = { ...result.stats, fit: { target: "attack_rate", wanted: 0.3, achieved: 0.31, lever: "disease.beta", value: 9.5, runs: 4 } };
    result.effective_params = { ...result.effective_params, disease: { ...result.effective_params.disease, beta: 9.5 } };
    const deps = makeDeps({ simulate: result, runId: "run-3" });
    deps.scenario.params = params({ disease_type: "sir" });
    const out = await runSimulation({}, deps);
    expect((out.payload as { applied?: Record<string, unknown> }).applied).toEqual({ beta_fitted_to_attack_rate: 9.5 });
  });
});

describe("run_simulation and the levers that keep R0 (follow-up spec 6)", () => {
  const fitted = async (stats: Record<string, unknown>) => {
    const result = success();
    result.stats = { ...result.stats, ...stats } as typeof result.stats;
    const deps = makeDeps({ simulate: result, runId: "run-4" });
    deps.scenario.params = params({ disease_type: "sir" });
    const out = await runSimulation({}, deps);
    return (out.payload as { applied?: Record<string, unknown> }).applied;
  };

  it("notes a fitted variation, a fitted response, and the response's strongest reduction", async () => {
    expect(await fitted({ fit: { target: "attack_rate", wanted: 0.3, achieved: 0.31, lever: "disease.rel_sus_cv", value: 0.92, runs: 5 } })).toEqual({ rel_sus_cv_fitted_to_attack_rate: 0.92 });
    expect(await fitted({ fit: { target: "attack_rate", wanted: 0.3, achieved: 0.31, lever: "behavior_response.scale", value: 0.61, runs: 5 }, behavior: { min_factor: 0.53, min_day: 55 } })).toEqual({ behavior_response_fitted_to_attack_rate: 0.61, behavior_response_min_factor: 0.53 });
    expect(await fitted({ behavior: { min_factor: 0.53, min_day: 55 } })).toEqual({ behavior_response_min_factor: 0.53 });
    expect(await fitted({})).toBeUndefined();
  });
});

describe("run_simulation sends where each value came from (follow-up spec 8.4)", () => {
  it("says the run set what it changed, and keeps the configured sources for the rest", async () => {
    const result = success();
    const configured = params({ schema_version: 2, disease: { model: "sir", dur_inf: { mean_days: 8 } }, run: { n_agents: 5000 } });
    // as a calibration and the service's demographics leave it: beta corrected, births and deaths filled
    result.effective_params = params({ schema_version: 2, disease: { model: "sir", beta: 31.7, dur_inf: { mean_days: 8 } }, demographics: { use_demographics: true, birth_rate: 27.4, death_rate: 5.3 }, run: { n_agents: 5000 } });
    const deps = makeDeps({ simulate: result, runId: "run-5" });
    deps.scenario.params = configured;
    const payload = (await runSimulation({}, deps)).payload as { sources?: Record<string, string>; effective_params: { disease: { beta: number } } };
    expect(payload.effective_params.disease.beta).toBe(31.7);
    expect(payload.sources).toMatchObject({ "disease.beta": "run", "demographics.use_demographics": "run", "demographics.birth_rate": "run", "demographics.death_rate": "run", "run.n_agents": "user" });
    expect(payload.sources!["disease.dur_inf.mean_days"]).toBe("user");
    expect(payload.sources!["run.sim_dur_years"]).toBeUndefined();                            // unchanged and a default
  });
});

describe("run_simulation: counts in people (round-1 spec 3)", () => {
  const seeded = (value: number) => {
    const r = validateParams({ schema_version: 2, disease: { model: "sir", seed: { mode: "count", value, day: 0 } }, run: { n_agents: 10000 } });
    if (!r.ok) throw new Error(r.error);
    return r.params;
  };
  async function setUp(population: number, input: Record<string, unknown>, over: Partial<SimSuccess> = {}) {
    const deps = makeDeps({ simulate: success({ stats_agents: { ...STATS, n_agents: 10000 }, population, ...over }) });
    deps.scenario.totalPopulation = population;
    const configured = await configureSimulation({ n_agents: 10000, ...input } as never, deps);
    expect(configured.isError).toBeFalsy();
    return deps;
  }

  it("seeds are people", async () => {
    const deps = await setUp(2_000_000, { seed_count: 1000, solver: "abm" });
    expect(deps.scenario.params!.disease.seed.value).toBe(1000);
    await runSimulation({}, deps);
    expect((deps.sent[0] as { disease: { seed: { value: number } } }).disease.seed.value).toBe(5);
  });

  it("smallest seed note, and effective params back in people", async () => {
    const deps = await setUp(50_000_000, { seed_count: 20, solver: "abm" }, { effective_params: seeded(1) });
    // owner's test 2026-12-04: fewer cases than one agent is the user's call when the run is as agents; nothing runs until they choose
    const held = await runSimulation({}, deps);
    expect(deps.sent).toHaveLength(0);
    expect(held.isError).toBeFalsy();
    expect(held.payload).toEqual({ kind: "tool_error", message: SMALL_SEED_HELD });      // what the activity log shows; not an error
    expect(seedHold(deps.scenario, {}, 500_000)).not.toBeNull();
    expect(seedHold(deps.scenario, { accept_one_agent_seed: true }, 500_000)).toBeNull();
    expect(JSON.parse(held.content)).toMatchObject({ not_run: true, small_seed: { asked: 20, one_agent_people: 5000, compartmental_exact: true, agents_for_exact: null } });
    const out = await runSimulation({ accept_one_agent_seed: true }, deps);
    expect((deps.sent[0] as { disease: { seed: { value: number } } }).disease.seed.value).toBe(1);
    expect(JSON.parse(out.content).count_notes).toContain("20 initial cases is less than one agent at this run size; the run seeds 1 agent, about 5,000 people. More agents give a smaller seed.");
    expect((out.payload as { effective_params: { disease: { seed: { value: number } } } }).effective_params.disease.seed.value).toBe(20);   // the configured count is kept (final review 3)
  });

  it("a compartmental run is on the whole population: its size, its counts in people, and no scale (the owner's decision, 2026-12-05)", async () => {
    const deps = await setUp(50_000_000, { seed_count: 20, solver: "ode", interventions: [{ type: "treatment", coverage: 1, delay_days: 0, capacity: 300 }] });   // no delay: a delay runs as agents
    const out = await runSimulation({}, deps);
    const sent = deps.sent[0] as { run: { n_agents: number; solver: string }; disease: { seed: { mode: string; value: number } }; interventions: { capacity: number }[] };
    expect(sent.run).toMatchObject({ n_agents: 50_000_000, solver: "ode" });
    expect(sent.disease.seed).toMatchObject({ mode: "count", value: 20 });          // the cases asked, not a share and not agents
    expect(sent.interventions[0].capacity).toBe(300);                               // people a day, not rounded to agents
    expect(deps.simulated[0].popScale).toBe(1);
    const body = JSON.parse(out.content);
    expect(body.count_notes).toEqual([]);
    expect(body.pop_scale).toBe(1);
    expect(body.run_size).toEqual({ compartmental: true, population: 50_000_000 });
    expect(deps.runs[0].popScale).toBe(1);
    expect(deps.scenario.params?.run.n_agents).toBe(10000);                         // the scenario keeps its agents for a run as agents
  });

  it("a compartmental run with the default seeding starts from 10 people, and the scenario keeps the default share (the owner's decision, 2026-12-15)", async () => {
    type Sent = { run: { n_agents: number }; disease: { seed: { mode: string; value: number; day: number } } };
    const deps = await setUp(500_000, { solver: "ode" });
    const configured = JSON.parse((await configureSimulation({ sim_dur_years: 2 } as never, deps)).content);
    expect(configured.default_start).toEqual({ infected_people: 10, default_share_would_be: 250 });   // said before the run
    const out = await runSimulation({}, deps);
    const sent = deps.sent[0] as Sent;
    expect(sent.run.n_agents).toBe(500_000);
    expect(sent.disease.seed).toEqual({ mode: "count", value: 10, day: 0 });
    expect(JSON.parse(out.content).count_notes).toEqual([
      "The run starts with 10 infected people, the default for a compartmental run, in place of the default share (0.05% of the population, 250 people), which is sized for a run as agents. A number or a share of initial cases replaces it.",
    ]);
    expect(deps.runs[0].params.disease.seed).toEqual({ mode: "count", value: 10, day: 0 });           // the run is stored as it ran
    expect(deps.scenario.params?.disease.seed).toEqual({ mode: "fraction", value: 0.0005, day: 0 });  // a later run as agents starts from 0.05%, as before
    // a later day keeps its day
    const late = await setUp(500_000, { solver: "ode", advanced: { "disease.seed.day": 20 } });
    expect(JSON.parse((await runSimulation({}, late)).content).count_notes[0]).toMatch(/^The run has its first 10 infected people on day 20, the default for a compartmental run,/);
    expect((late.sent[0] as Sent).disease.seed).toEqual({ mode: "count", value: 10, day: 20 });
    // as agents: the share, drawn per agent
    const agents = await setUp(500_000, { solver: "abm" });
    expect(JSON.parse((await configureSimulation({ sim_dur_years: 2 } as never, agents)).content).default_start).toBeUndefined();
    const ran = JSON.parse((await runSimulation({}, agents)).content);
    expect((agents.sent[0] as Sent).disease.seed).toEqual({ mode: "fraction", value: 0.0005, day: 0 });
    expect(ran.count_notes).toEqual([]);
    // a seeding the user gave stands, a share too
    const share = await setUp(500_000, { solver: "ode", seed_fraction: 0.002 });
    await runSimulation({}, share);
    expect((share.sent[0] as Sent).disease.seed).toMatchObject({ mode: "fraction", value: 0.002 });
    const count = await setUp(500_000, { solver: "ode", seed_count: 300 });
    await runSimulation({}, count);
    expect((count.sent[0] as Sent).disease.seed).toMatchObject({ mode: "count", value: 300 });
    // a population whose default share is no more than 10 people starts from the share
    const town = await setUp(18_000, { solver: "ode" });
    await runSimulation({}, town);
    expect((town.sent[0] as Sent).disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    // more people than the schema counts: the run is scaled, where 10 people would not be exact, so the share stands
    const world = await setUp(8_200_000_000, { solver: "ode" });
    expect(JSON.parse((await configureSimulation({ sim_dur_years: 2 } as never, world)).content).default_start).toBeUndefined();
    await runSimulation({}, world);
    expect((world.sent[0] as Sent).disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    // a scenario that needs agents runs as agents whatever was chosen
    const needs = await setUp(500_000, { solver: "ode", network_type: "hybrid" });
    await runSimulation({}, needs);
    expect((needs.sent[0] as Sent).disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    // and with no population at all the 10,000 are the people: five of them
    const none = makeDeps({ simulate: success() });
    await configureSimulation({ solver: "ode" } as never, none);
    await runSimulation({}, none);
    expect((none.sent[0] as Sent).disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
  });

  it("says when the run before started differently by the default alone: another mode, or a run made before the rule (review, 2026-12-15)", async () => {
    const TAIL = "Part of the difference between the two runs is the start. A number of initial cases gives both the same start.";
    const scenario = (await setUp(500_000, { solver: "ode" })).scenario.params!;
    const stats = { ...STATS, peak_infectious: 9 };
    const earlier = (seed: { mode: string; value: number; day: number }, solver: string, nAgents: number, popScale: number) => ({
      id: "run-1", effectiveParams: { ...scenario, disease: { ...scenario.disease, seed }, run: { ...scenario.run, n_agents: nAgents, solver } }, stats: { ...stats, solver }, statsAgents: { ...stats, n_agents: nAgents }, popScale,
    });
    const after = async (solver: string, previous: ReturnType<typeof earlier>) => {
      const deps = makeDeps({ simulate: success({ stats_agents: { ...STATS, n_agents: 10000 }, population: 500_000, stats: { ...stats, solver } as never }), previousRun: previous as never });
      deps.scenario.totalPopulation = 500_000;
      await configureSimulation({ n_agents: 10000, solver } as never, deps);
      deps.scenario.hasRun = true;
      return JSON.parse((await runSimulation({}, deps)).content);
    };
    // the baseline again as agents: 0.05% of half a million against the 10 people of the compartmental run
    const agents = await after("abm", earlier({ mode: "count", value: 10, day: 0 }, "ode", 500_000, 1));
    expect(agents.count_notes).toEqual([`This run starts with the default share, 0.05% of the population (about 250 infected people); the previous run, a compartmental one, started with 10. ${TAIL}`]);
    expect(agents.compare.mode_changed).toEqual({ from: "ode", to: "abm" });
    expect(agents.compare.changed.map((c: { path: string }) => c.path)).toEqual(expect.arrayContaining(["disease.seed.mode", "disease.seed.value"]));
    // back to compartmental after a run as agents, and the first compartmental run after one made before the rule
    for (const previous of [earlier({ mode: "fraction", value: 0.0005, day: 0 }, "abm", 10000, 50), earlier({ mode: "fraction", value: 0.0005, day: 0 }, "ode", 500_000, 1)]) {
      const notes = (await after("ode", previous)).count_notes;
      expect(notes).toHaveLength(2);
      expect(notes[0]).toMatch(/^The run starts with 10 infected people/);
      expect(notes[1]).toBe(`The previous run started with the default share, 0.05% of the population (about 250 infected people); this one starts with 10. ${TAIL}`);
    }
    // two runs that started alike, and a seeding the user gave: nothing to say
    expect((await after("ode", earlier({ mode: "count", value: 10, day: 0 }, "ode", 500_000, 1))).count_notes).toHaveLength(1);
    expect((await after("abm", earlier({ mode: "fraction", value: 0.0005, day: 0 }, "abm", 10000, 50))).count_notes).toEqual([]);
    expect((await after("abm", earlier({ mode: "count", value: 300, day: 0 }, "ode", 500_000, 1))).count_notes).toEqual([]);
  });

  it("runs what the run-mode rule calls compartmental, and nothing else, on the whole population (review)", async () => {
    // lasting contacts need agents only on the random network: on the age-structured one this is a compartmental run
    // (the setting is the random network's, left over from before the switch: it is refused on the age-structured one itself)
    const lasting = await setUp(55_000_000, { advanced: { "network.contact_duration_days": 3 } });
    expect((await configureSimulation({ network_type: "age_structured", advanced: { "network.contacts_dist": "poisson" } } as never, lasting)).content).toMatch(/applies to the random network only; this scenario is on the age-structured network/);
    expect((await configureSimulation({ network_type: "age_structured", solver: "ode" } as never, lasting)).isError).toBeFalsy();
    const out = await runSimulation({}, lasting);
    expect(out.isError).toBeFalsy();
    expect((lasting.sent[0] as { run: { n_agents: number } }).run.n_agents).toBe(55_000_000);
    // a later seeding is exact too: not held for a question
    const late = await setUp(55_000_000, { seed_count: 20, advanced: { "disease.seed.day": 30 }, solver: "ode" });
    const ran = JSON.parse((await runSimulation({}, late)).content);
    expect(ran.not_run).toBeUndefined();
    expect((late.sent[0] as { disease: { seed: { mode: string; value: number; day: number } } }).disease.seed).toEqual({ mode: "count", value: 20, day: 30 });
    // more people than the schema counts: scaled, as before
    const world = await setUp(8_100_000_000, { solver: "ode" });
    await runSimulation({}, world);
    expect((world.sent[0] as { run: { n_agents: number } }).run.n_agents).toBe(10000);
    expect(world.simulated[0].popScale).toBe(810_000);
    // the scenario's own agents stay within a run as agents, by either way of setting them
    const deps = makeDeps({ simulate: success() });
    expect((await configureSimulation({ n_agents: 5_000_000, solver: "ode" } as never, deps)).content).toContain("at most 1,000,000");
    expect((await configureSimulation({ solver: "ode", advanced: { "run.n_agents": 5_000_000 } } as never, deps)).content).toContain("run.n_agents is at most 1000000");
  });

  it("does not report the population as a changed setting, in the run or between runs of different modes (review)", async () => {
    const deps = await setUp(55_000_000, { solver: "ode" });
    const first = await runSimulation({}, deps);
    expect((first.payload as { sources: Record<string, string> }).sources["run.n_agents"]).not.toBe("run");
    const agentsRun = { ...deps.scenario.params!, run: { ...deps.scenario.params!.run, solver: "abm" as const } };
    const previous = { id: "run-0", effectiveParams: agentsRun, stats: STATS, statsAgents: { ...STATS, n_agents: 10000 }, popScale: 5500, diagnostics: [] };
    const whole = success({ effective_params: { ...deps.scenario.params!, run: { ...deps.scenario.params!.run, n_agents: 55_000_000 } }, stats_agents: { ...STATS, n_agents: 55_000_000 } });
    const paths = compareRuns(previous as never, whole as never, 1).changed.map((c) => c.path);
    expect(paths).toContain("run.solver");
    expect(paths).not.toContain("run.n_agents");
  });

  it("a scenario that needs agents, or has no population, runs at its agents as before", async () => {
    const hybrid = await setUp(50_000_000, { network_type: "hybrid", solver: "ode" });
    await runSimulation({}, hybrid);
    expect((hybrid.sent[0] as { run: { n_agents: number } }).run.n_agents).toBe(10000);
    expect(hybrid.simulated[0].popScale).toBe(5000);
    const bare = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 10000, solver: "ode" } as never, bare);
    await runSimulation({}, bare);
    expect((bare.sent[0] as { run: { n_agents: number } }).run.n_agents).toBe(10000);
    expect(bare.simulated[0].popScale).toBe(1);
  });

  it("choosing a compartmental model does not change the run-mode advice (review 2026-12-04)", async () => {
    const reasons = async (solver?: "ode") => {
      const deps = makeDeps({ simulate: success() });
      deps.scenario.totalPopulation = 50_000_000;
      return JSON.parse((await configureSimulation({ n_agents: 10000, seed_count: 15_000, ...(solver ? { solver } : {}) } as never, deps)).content).solver.reasons;
    };
    expect(await reasons("ode")).toEqual(await reasons());
  });

  it("configure_simulation says when the initial cases are below one agent, and how they could run", async () => {
    const deps = makeDeps({ simulate: success() });
    deps.scenario.totalPopulation = 2_000_000;
    expect(JSON.parse((await configureSimulation({ n_agents: 10000, seed_count: 20 } as never, deps)).content).small_seed).toBeUndefined();   // 2026-12-05: nothing chosen runs as a compartmental model, exactly
    const small = JSON.parse((await configureSimulation({ solver: "abm" } as never, deps)).content).small_seed;
    expect(small).toEqual({ asked: 20, one_agent_people: 200, compartmental_exact: true, agents_for_exact: 100_000 });
    expect(JSON.parse((await configureSimulation({ seed_count: 1000 } as never, deps)).content).small_seed).toBeUndefined();
    expect(JSON.parse((await configureSimulation({ seed_count: 20, solver: "ode" } as never, deps)).content).small_seed).toBeUndefined();
  });

  it("a seed that rounding moves far gets a note too (final review, re-graded)", async () => {
    const far = await setUp(50_000_000, { seed_count: 7000, solver: "abm" });            // 1.4 agents at 5,000 people each: 1 agent, about 5,000
    expect(JSON.parse((await runSimulation({}, far)).content).count_notes).toContain("7,000 initial cases runs as 1 agent, about 5,000 people at this run size. More agents give a closer count.");
    const exact = await setUp(50_000_000, { seed_count: 10_000 });        // 2 agents, exactly
    expect(JSON.parse((await runSimulation({}, exact)).content).count_notes).toEqual([]);
  });

  it("capacity is people a day", async () => {
    const deps = await setUp(2_000_000, { treatment_capacity: 300, solver: "abm" });
    const out = await runSimulation({}, deps);
    expect((deps.sent[0] as { interventions: { type: string; capacity: number }[] }).interventions.find((i) => i.type === "treatment")!.capacity).toBe(1);
    expect(JSON.parse(out.content).count_notes).toContain("Treatment capacity 300 people a day runs as 1 agent a day, about 200 people a day.");
  });

  it("capacity below one agent", async () => {
    const deps = await setUp(50_000_000, { treatment_capacity: 300, solver: "abm" });
    const out = await runSimulation({}, deps);
    expect(JSON.parse(out.content).count_notes).toContain("Treatment capacity 300 people a day is below one agent a day at this run size; it runs as 1 agent a day, about 5,000 people a day.");
  });

  it("peak fit stored in people", async () => {
    const deps = await setUp(2_000_000, { fit: { target: "peak_infections", value: 20000 }, solver: "abm" });
    expect(deps.scenario.params!.run.fit?.value).toBe(20000);
    await runSimulation({}, deps);
    expect((deps.sent[0] as { run: { fit: { value: number } } }).run.fit.value).toBe(100);
  });

  it("a peak fit's wanted and achieved come back in people (final review 1)", async () => {
    const fit = { target: "peak_infections", wanted: 4, achieved: 5, lever: "disease.beta", value: 9.5, runs: 4 };
    const deps = await setUp(55_000_000, { fit: { target: "peak_infections", value: 20000 }, solver: "abm" }, { stats: { ...STATS, fit }, stats_agents: { ...STATS, n_agents: 10000, fit } });
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.stats.fit).toMatchObject({ wanted: 20000, achieved: 27500 });
  });

  it("run_size", async () => {
    const deps = await setUp(2_000_000, { solver: "abm" });
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.run_size).toEqual({ agents: 10000, people_per_agent: 200, population: 2_000_000 });
    expect(body.count_notes).toEqual([]);
  });

  it("diagnostic levers come back in people", async () => {
    const diagnostics = [{ id: "early_dieout", severity: "warning" as const, title: "t", evidence: {},
      levers: [{ patch: { "disease.seed.mode": "count", "disease.seed.value": 5 }, current: { "disease.seed.mode": "count", "disease.seed.value": 1 }, direction: "increase" as const, rationale: "r", basis: "rule" as const }] }];
    const deps = await setUp(2_000_000, { solver: "abm" }, { diagnostics });
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.diagnostics[0].levers[0].patch).toEqual({ "disease.seed.mode": "count", "disease.seed.value": 1000 });
    expect(body.diagnostics[0].levers[0].current).toEqual({ "disease.seed.mode": "count", "disease.seed.value": 200 });
  });
});

describe("run_simulation: the ranges of a fitted compartmental run (2026-12-09)", () => {
  it("tells the assistant the range of each headline number and that a band is shown, and stores the band's series", async () => {
    const base = success();
    const posterior = { n: 100, level: 95, of: ["r0"], peak_day: [38, 43], peak_infections: [3_000_000, 4_500_000], total_infected: [23_000_000, 28_000_000], total_deaths: [40_000, 60_000] };
    const series = { ...base.series, n_infected_low95: [400, 500], n_infected_high95: [600, 700] };
    const timing = { fit: 61.2, runs: 0.4, rt: 0.2, band: 14.9, total: 76.7 };
    const deps = makeDeps({ simulate: success({ series, stats: { ...base.stats, posterior, timing, rand_seed: 4, model_code: "0123abcd4567" } as never }) });
    await configureSimulation({ n_agents: 50000 } as never, deps);
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.band_shown).toBe(true);
    expect(body.stats.timing).toBeUndefined();                                             // the seconds of each stage: kept with the run, not told
    expect(body.stats.rand_seed).toBeUndefined();                                          // nor the seed of the replicate shown, which the run's Starsim script reads
    expect(body.stats.model_code).toBeUndefined();                                         // nor the mark of the code that built the model
    expect(deps.runs[0].result.ok && deps.runs[0].result.stats.rand_seed).toBe(4);
    expect(deps.runs[0].result.ok && deps.runs[0].result.stats.model_code).toBe("0123abcd4567");
    expect(deps.runs[0].result.ok && deps.runs[0].result.stats.timing).toEqual(timing);
    expect(body.posterior).toMatchObject({ n: 100, level: 95, of: ["r0"], peak_day: [38, 43], peak_infections: [3_000_000, 4_500_000], total_deaths: [40_000, 60_000] });
    // the attack rate at each end, over the run's people (213 million)
    expect(body.posterior.attack_rate_pct).toEqual([10.8, 13.1]);
    expect(body.posterior.infections_per_person).toBeUndefined();
    expect(body.stats.posterior).toBeUndefined();                                          // said once, beside the stats
    const stored = deps.runs[0].result;
    expect(stored.ok && stored.series.n_infected_low95).toEqual([400, 500]);
    expect(stored.ok && stored.stats.posterior).toEqual(posterior);                         // the tiles read it from the stored run
  });

  it("gives the ends as infections per person where people can be infected again, and passes on what the ranges leave out", async () => {
    const base = success();
    const posterior = { n: 60, level: 95, of: ["r0", "seed"], approximate: true, held: ["start_day"], peak_day: [38, 43], peak_infections: [3_000_000, 4_500_000], total_infected: [213_000_000, 319_500_000], total_deaths: [40_000, 60_000] };
    const deps = makeDeps({ simulate: success({ stats: { ...base.stats, repeat_infections: true, posterior } as never }) });
    await configureSimulation({ n_agents: 50000 } as never, deps);
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.posterior.infections_per_person).toEqual([1, 1.5]);
    expect(body.posterior.attack_rate_pct).toBeUndefined();
    expect(body.posterior).toMatchObject({ n: 60, approximate: true, held: ["start_day"], of: ["r0", "seed"] });
  });
});

describe("run_simulation: the views the Dashboard draws for the run (manual testing, 2026-12-09)", () => {
  it("names the views the run has, and no other", async () => {
    const plain = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 50000 } as never, plain);
    expect(JSON.parse((await runSimulation({}, plain)).content).chart_views).toEqual(["Currently infected", "Compartments", "Incidence", "Cumulative", "Disease deaths"]);
    const series = { day: [0, 1], n_infected: [500, 600], rt: [2, 1.5], new_infections_age0: [1, 2], new_infections_age1: [3, 4], n_infected_rep0: [1, 2], n_infected_rep1: [2, 3], n_hospital: [0, 1] };
    const rich = makeDeps({ simulate: success({ series, stats: { ...success().stats, diagram: { nodes: [], flows: [] } } as never }) });
    await configureSimulation({ n_agents: 50000 } as never, rich);
    expect(JSON.parse((await runSimulation({}, rich)).content).chart_views).toEqual(
      ["Currently infected", "Compartments", "Incidence", "Cumulative", "Disease deaths", "Hospital", "Rt", "By age", "Replicates", "Model diagram"]);
  });
});

describe("run_simulation: the replicate band (round-1 spec 5)", () => {
  it("run with replicates stores bands and says so", async () => {
    const replicates = { n: 3, seeds: [1, 2, 3], representative: 2, stats: [STATS, STATS, STATS], bands: { n_infectious: { p10: [400, 500], p90: [600, 700] } } };
    const deps = makeDeps({ simulate: success({ replicates }) });
    await configureSimulation({ n_agents: 50000 } as never, deps);
    const body = JSON.parse((await runSimulation({}, deps)).content);
    expect(body.band_shown).toBe(true);
    const stored = deps.runs[0].result;
    expect(stored.ok && stored.series.n_infectious_p10).toEqual([400, 500]);
    const single = makeDeps({ simulate: success() });
    await configureSimulation({ n_agents: 50000 } as never, single);
    expect(JSON.parse((await runSimulation({}, single)).content).band_shown).toBe(false);
  });
});
