import { describe, expect, it } from "vitest";

import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { parameterTable } from "@/lib/client/parameters";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { approxR0, getVaccine, type SimParams } from "@/lib/sim/params";
import { NO_DISEASE_NOTE, configureSimulation } from "@/lib/tools/configureSimulation";
import { paramWarnings, scenarioDisease } from "@/lib/tools/shared";
import type { PreviousRun } from "@/lib/db/runs";
import { emptyScenario, isUntouched, type Scenario } from "@/lib/tools/types";
import { makeDeps, params } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);

describe("imported cases (manual testing, 2026-12-15)", () => {
  it("are set through the advanced patch, in people a day, and shown in the Parameters section", async () => {
    const deps = makeDeps();
    const out = await run(deps, { n_agents: 10000, advanced: { "disease.imports_per_day": 0.5 } });
    expect(out.content).not.toContain("ERROR");
    expect(deps.scenario.params!.disease.imports_per_day).toBe(0.5);
    expect(parameterTable(en, [deps.scenario.params!]).find((row) => row.label === "Imported cases")?.values).toEqual(["1 every 2 days, from outside"]);
    const refused = await run(deps, { advanced: { "disease.imports_per_day": -2 } });
    expect(refused.content).toContain("ERROR");
    expect(deps.scenario.params!.disease.imports_per_day).toBe(0.5);
    expect(SYSTEM_PROMPT).toContain("- Imported cases: disease.imports_per_day (advanced patch), people a day who bring the infection in from outside for the whole run");
    expect(SYSTEM_PROMPT).toContain("stats.imported is how many of total_infected came from outside");
  });
});

describe("configure_simulation", () => {
  it("refuses a run above the compute cap and names the largest that fits", async () => {
    const deps = makeDeps();
    await run(deps, { n_agents: 10000, solver: "abm" });
    const before = deps.scenario.params;
    const out = await run(deps, { n_agents: 1_000_000, sim_dur_years: 6 });
    expect(out.isError).toBe(true);
    expect(out.content).toContain("5,000,000 agent-years");
    expect(out.content).toContain("833,333 agents");
    expect(deps.scenario.params).toEqual(before);
    // 2026-12-05: a compartmental run is not counted, whether chosen or, with nothing chosen, recommended; choosing agents is checked then
    const ode = makeDeps();
    await run(ode, { n_agents: 10000 });
    expect((await run(ode, { n_agents: 1_000_000, sim_dur_years: 6 })).isError).toBeFalsy();
    const refused = await run(ode, { solver: "abm" });
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain("5,000,000 agent-years");
    expect((await run(ode, { solver: "ode" })).isError).toBeFalsy();
  });

  it("refuses more initial cases than the population (round-1 spec 3)", async () => {
    const deps = makeDeps();
    deps.scenario.totalPopulation = 2_000_000;
    const out = await run(deps, { n_agents: 10000, seed_count: 3_000_000 });
    expect(out.isError).toBe(true);
    expect(out.content).toBe("CONFIG ERROR: 3,000,000 initial cases is more than the population (2,000,000).");
    // in people, a seed above n_agents is fine when the population holds it
    expect((await run(deps, { n_agents: 10000, seed_count: 50_000 })).isError).toBeFalsy();
  });

  it("a seed in people may exceed a million at a large country's scale (final review, re-graded)", async () => {
    const deps = makeDeps();
    deps.scenario.totalPopulation = 1_400_000_000;                       // about 140,000 people per agent: the fade-out lever's 10 agents
    const out = await run(deps, { n_agents: 10000, advanced: { "disease.seed.mode": "count", "disease.seed.value": 1_400_000 } });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.params!.disease.seed.value).toBe(1_400_000);
  });

  it("solver advice counts the initial infections in people, not in agents (2026-12-05)", async () => {
    const codes = (out: { solver: { reasons: { code: string }[] } }) => out.solver.reasons.map((r) => r.code);
    const deps = makeDeps();
    deps.scenario.totalPopulation = 50_000_000; // 5,000 people per agent: 20 cases would be 1 agent, but they are 20 chains of infection
    const many = JSON.parse((await run(deps, { n_agents: 10000, r0: 1.5, seed_count: 20 })).content);
    expect(codes(many)).not.toContain("early_dieout");
    expect(many.solver.recommended).toBe("ode");
    expect(many.small_seed).toBeUndefined();                              // a compartmental run starts with exactly the 20 people
    const few = JSON.parse((await run(deps, { seed_count: 2 })).content);   // two cases at R0 1.5 often die out
    expect(codes(few)).toContain("early_dieout");
    expect(few.solver.recommended).toBe("abm");
    expect(few.solver.reasons.find((r: { code: string }) => r.code === "early_dieout").text).toContain("With 2 initial infections");
    // a seeded share is a share of the people: 0.05% of 50 million is 25,000 cases, not 5
    const share = makeDeps();
    share.scenario.totalPopulation = 50_000_000;
    expect(codes(JSON.parse((await run(share, { n_agents: 10000, r0: 1.5 })).content))).toEqual(["same_answer"]);
  });

  it("says when a change makes agents required after a compartmental run, so the baseline is run again as agents (test run, 2026-12-11)", async () => {
    const delayed = { interventions: [{ type: "treatment", coverage: 0.6, delay_days: 2 }] };
    const counts = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 };
    const ran = (solver: string) => ({ id: "run-1", effectiveParams: params({}), stats: { ...counts, solver }, statsAgents: counts, popScale: 1, diagnostics: [] }) as unknown as PreviousRun;
    const deps = makeDeps({ previousRun: ran("ode") });
    await run(deps, { n_agents: 10000, solver: "ode" });
    deps.scenario.hasRun = true;
    const out = JSON.parse((await run(deps, delayed)).content);
    expect(out.solver).toMatchObject({ chosen: "ode", required: true, baseline_was_compartmental: true });
    // it stays while the scenario needs agents and that run has not been made, so a question in between does not lose it
    expect(JSON.parse((await run(deps, { sim_dur_years: 2 })).content).solver.baseline_was_compartmental).toBe(true);
    // the recipe's first step, the change taken out with agents chosen, carries none
    expect(JSON.parse((await run(deps, { remove_interventions: ["treatment"], solver: "abm" })).content).solver).not.toHaveProperty("baseline_was_compartmental");
    // not before any run
    const fresh = makeDeps({ previousRun: ran("ode") });
    await run(fresh, { n_agents: 10000, solver: "ode" });
    expect(JSON.parse((await run(fresh, delayed)).content).solver).not.toHaveProperty("baseline_was_compartmental");
    // not when the last run was made as agents, whatever mode is chosen now (a repair, or a mode changed without a run: review)
    const asAgents = makeDeps({ previousRun: ran("abm") });
    await run(asAgents, { n_agents: 10000, solver: "ode" });
    asAgents.scenario.hasRun = true;
    expect(JSON.parse((await run(asAgents, delayed)).content).solver).not.toHaveProperty("baseline_was_compartmental");
    // and not for a change that leaves the mode free
    const free = makeDeps({ previousRun: ran("ode") });
    await run(free, { n_agents: 10000, solver: "ode" });
    free.scenario.hasRun = true;
    expect(JSON.parse((await run(free, { interventions: [{ type: "treatment", coverage: 0.6, delay_days: 0 }] })).content).solver).not.toHaveProperty("baseline_was_compartmental");
  });

  it("reports the run mode advice and sets the chosen mode", async () => {
    const deps = makeDeps();
    const codes = (out: { solver: { reasons: { code: string }[] } }) => out.solver.reasons.map((r) => r.code);
    const first = JSON.parse((await run(deps, { n_agents: 10000 })).content);
    expect(first.solver).toMatchObject({ chosen: null, recommended: "ode", required: false, new_reasons: [] });   // the owner's decision, 2026-12-05
    expect(codes(first)).toEqual(["same_answer"]);
    const chosen = JSON.parse((await run(deps, { solver: "ode" })).content);
    expect(chosen.solver.chosen).toBe("ode");
    expect(chosen.applied.solver).toBe("ode");
    expect(deps.scenario.params?.run.solver).toBe("ode");
    const waning = JSON.parse((await run(deps, { disease_type: "sirs", dur_immune_days: 180, sim_dur_years: 3 })).content);
    expect(waning.solver.new_reasons).toEqual(["waning"]);
    expect(waning.solver.recommended).toBe("ode");
    // review 2026-12-05: replicates asked for on a compartmental scenario move it to agents, unless the same call says otherwise
    const kept = JSON.parse((await run(deps, { advanced: { "run.n_replicates": 10 }, solver: "ode" })).content);
    expect(kept.solver.chosen).toBe("ode");
    const asked = JSON.parse((await run(deps, { advanced: { "run.n_replicates": 20 } })).content);
    expect(asked.solver.chosen).toBe("abm");
    expect(asked.applied.solver_changed_for_replicates).toBe(true);
    await run(deps, { advanced: { "run.n_replicates": 1 }, solver: "ode" });                     // chance matters, and a compartmental model stays the recommendation
    expect(codes(waning)).toEqual(["waning"]);
    const unrelated = JSON.parse((await run(deps, { n_agents: 20000 })).content);
    expect(unrelated.solver.new_reasons).toEqual([]);
    const hybrid = JSON.parse((await run(deps, { network_type: "hybrid" })).content);
    expect(hybrid.solver).toMatchObject({ chosen: "ode", required: true });
    expect(codes(hybrid)).toEqual(["hybrid_network"]);
  });

  it("creates params from scratch", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "dengue", country_iso3: "BRA", disease_type: "sir", n_agents: 50000 })).content);
    expect(deps.scenario.params?.run.n_agents).toBe(50000);
    expect(deps.scenario.params?.demographics.country).toBe("BRA");
    expect(deps.scenario.params?.disease.beta).toBe(22.8125);
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 10, dist: "gamma", sd_days: 2 }); // dengue infectious 1–7 days gives 1.5: at least 0.2 × mean
    expect(out.applied.n_agents).toBe(50000);
    expect(out.applied.disease).toBe("dengue");
    expect(deps.scenario.disease).toBe("dengue");
    expect(deps.scenario.countryIso3).toBe("BRA");
  });

  it("merges without losing prior fields", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "dengue", model: "sir", country_iso3: "BRA", n_agents: 50000 });
    await run(deps, { n_agents: 100000 });
    expect(deps.scenario.params?.run.n_agents).toBe(100000);
    expect(deps.scenario.params?.demographics.country).toBe("BRA");
  });

  it("returns a CONFIG ERROR and preserves state on an invalid value", async () => {
    const deps = makeDeps();
    await run(deps, { n_agents: 50000 });
    const before = deps.scenario.params;
    const out = await run(deps, { n_agents: -5 });
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/^CONFIG ERROR: 1 validation error for SimParams\nrun\.n_agents\n/);
    expect(out.payload).toMatchObject({ kind: "tool_error" });
    expect(deps.scenario.params).toBe(before);
  });

  it("calibrates beta to r0", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "measles", disease_type: "sir", r0: 15, dur_inf_days: 8 })).content);
    expect(out.approx_r0).toBe(15);
    // the linear relation on an 8-day infectious period: R0 = 4 contacts × beta / 365 × 8 days
    expect(deps.scenario.params?.disease.beta).toBeCloseTo((365 * 15) / (4 * 8), 5);
    expect(out.applied.r0).toBe(15);
  });

  it("produces literature warnings for out-of-range values", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "measles", model: "sir", r0: 25, dur_inf_days: 8 })).content); // 25 is outside 12–18 and within reach (max 30)
    expect(out.warnings.some((w: string) => w.includes("literature"))).toBe(true);
  });

  it("falls back to the conversation text for the disease the warnings use", async () => {
    const deps = makeDeps({ contextText: "please model whooping cough in Kenya" });
    const out = JSON.parse((await run(deps, { r0: 25, dur_inf_days: 8 })).content);
    expect(out.warnings[0]).toContain("for pertussis");
  });

  it("reads the conversation in the page's language: \"gripe\" is influenza on a Spanish page, and no disease on an English one", async () => {
    const said = (locale: "en" | "es") => ({ contextText: "modela una ola de gripe en Kenia", texts: catalogueFor(locale) });
    expect(scenarioDisease(emptyScenario(), said("es"))).toBe("influenza");
    expect(scenarioDisease(emptyScenario(), said("en"))).toBeNull();
    const far = { ...emptyScenario(), params: params({ r0: 25, dur_inf_days: 8 }) };
    expect(paramWarnings(en, far, far.params!, said("es")).join(" ")).toContain("for influenza");
    expect(paramWarnings(en, far, far.params!, said("en"))).toEqual([]);
    // and through the tool, with the page's catalogue in its deps
    const spanish = makeDeps(said("es"));
    spanish.texts = catalogueFor("es");
    const out = JSON.parse((await run(spanish, { r0: 25, dur_inf_days: 8 })).content);
    expect(out.warnings[0]).toContain("for influenza");
    expect(out.disease_note).toBeUndefined();
    expect(JSON.parse((await run(makeDeps(said("en")), { r0: 25, dur_inf_days: 8 })).content).disease_note).toBe(NO_DISEASE_NOTE);
  });

  it("takes the disease named in the call in the page's language: \"rubeola\" is rubella on a Spanish page, measles on an English one", async () => {
    const spanish = makeDeps({ texts: catalogueFor("es") });
    await run(spanish, { disease: "rubeola", model: "sir" });
    expect(spanish.scenario.disease).toBe("rubella");
    const english = makeDeps();
    await run(english, { disease: "rubeola", model: "sir" });
    expect(english.scenario.disease).toBe("measles");
  });

  it("a new scenario with no disease named is not read against the earlier scenario's disease", async () => {
    // found in testing, 2026-12-11: the conversation's text still names the first scenario's disease
    const deps = makeDeps({ contextText: "please model whooping cough in Kenya. Now a new scenario for an unnamed infection" });
    const first = await run(deps, { r0: 25, dur_inf_days: 8 });
    expect(JSON.parse(first.content).warnings[0]).toContain("for pertussis");
    // pertussis' own infectious period, which the earlier disease would tag as the database's value
    const next = await run(deps, { start_new_scenario: true, r0: 25, dur_inf_days: 21 });
    expect(next.isError).toBeFalsy();
    expect([deps.scenario.seq, deps.scenario.disease]).toEqual([2, null]);
    expect(JSON.parse(next.content).warnings.join(" ")).not.toContain("pertussis");
    expect(Object.values((next.payload as { sources: Record<string, string> }).sources)).not.toContain("database");
    // the assistant is told, and the panel's warnings are not
    expect(JSON.parse(next.content).disease_note).toBe(NO_DISEASE_NOTE);
    expect(JSON.stringify(next.payload)).not.toContain("No disease is set");
    expect(JSON.parse(first.content).disease_note).toBeUndefined();
    // a reference value cannot be taken from the earlier disease either
    const reference = await run(deps, { use_reference: { parameter: "infectious_days", index: 0 } });
    expect(reference.isError).toBe(true);
    expect(reference.content).toContain("none is set");
    // and a disease named for the new scenario is the one it is read against
    const named = await run(deps, { disease: "measles", r0: 25 });
    expect(JSON.parse(named.content).warnings.join(" ")).toContain("for measles");
  });

  it("asking for a new scenario before anything was set starts none: it is still the conversation's first", async () => {
    const deps = makeDeps({ contextText: "please model whooping cough in Kenya" });
    const out = await run(deps, { start_new_scenario: true, r0: 25, dur_inf_days: 8 });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.seq).toBe(1);
    expect(JSON.parse(out.content).warnings[0]).toContain("for pertussis");
    expect(JSON.parse(out.content).disease_note).toBeUndefined();
    // once something is set, a new scenario is the next one
    await run(deps, { start_new_scenario: true, r0: 3 });
    expect(deps.scenario.seq).toBe(2);
    // a scenario with only its country, its disease or fetched data is not untouched
    expect(isUntouched(emptyScenario())).toBe(true);
    expect(isUntouched({ ...emptyScenario(), id: "saved-empty", seq: 1 })).toBe(true);
    for (const some of [{ countryIso3: "KEN" }, { disease: "measles" }, { hasRun: true }, { area: { name: "Example County", population: 2_000_000 } }, { webSources: [{ url: "https://example.org", title: "A page" }] }]) {
      expect(isUntouched({ ...emptyScenario(), ...some } as Scenario)).toBe(false);
    }
  });

  it("a scenario with no disease anywhere says so to the assistant", async () => {
    const deps = makeDeps();
    expect(JSON.parse((await run(deps, { r0: 3, dur_inf_days: 5 })).content).disease_note).toBe(NO_DISEASE_NOTE);
    expect(JSON.parse((await run(deps, { disease: "measles" })).content).disease_note).toBeUndefined();
  });

  it("a scenario carried over to another place keeps the disease the conversation named", async () => {
    const deps = makeDeps({ contextText: "please model whooping cough in Kenya" });
    await run(deps, { r0: 25, dur_inf_days: 8, country_iso3: "KEN", n_agents: 10000 });
    expect(deps.scenario.disease).toBeNull();
    deps.scenario.totalPopulation = 55_000_000;
    deps.scenario.hasRun = true;
    const out = await run(deps, { area: { name: "Example County", population: 2_000_000 } });
    expect(out.payload).toMatchObject({ carried_over: true });
    expect([deps.scenario.seq, deps.scenario.disease]).toEqual([2, "pertussis"]);
    expect(JSON.parse(out.content).warnings[0]).toContain("for pertussis");
    // carried a second time, it is still that disease; and a disease named in the same call wins
    deps.scenario.hasRun = true;
    await run(deps, { clear_area: true });
    expect([deps.scenario.seq, deps.scenario.disease]).toEqual([3, "pertussis"]);
    deps.scenario.hasRun = true;
    await run(deps, { disease: "measles", area: { name: "Another County", population: 1_000_000 } });
    expect([deps.scenario.seq, deps.scenario.disease]).toEqual([4, "measles"]);
  });

  it("handles vaccine coverage and start day like the agent", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", vaccine_coverage: 0.8 });
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.8); // day 0 is pre-existing immunity
    expect(getVaccine(deps.scenario.params!)).toBeNull();
    await run(deps, { vaccine_start_day: 60 });
    expect(getVaccine(deps.scenario.params!)).toMatchObject({ coverage: 0.8, start_day: 60 });
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0);
    const fresh = makeDeps();
    await run(fresh, { disease: "measles", model: "sir", n_agents: 5000 });
    const rejected = await run(fresh, { vaccine_start_day: 30 });
    expect(rejected.content).toBe("CONFIG ERROR: a vaccination campaign needs a coverage level — pass vaccine_coverage alongside vaccine_start_day.");
    expect(rejected.isError).toBe(true);
    expect(getVaccine(fresh.scenario.params!)).toBeNull();
  });

  it("upserts treatment and seasonality and lists intervention types in order", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", vaccine_coverage: 0.5, treatment_capacity: 20, seasonality_scale: 0.3 });
    await run(deps, { treatment_capacity: 40 });
    const out = JSON.parse((await run(deps, { vaccine_coverage: 0.6 })).content);
    expect(out.config.interventions).toEqual(["seasonality", "treatment"]); // the day-0 vaccine is initial immunity, not an intervention
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.6);
    expect(deps.scenario.params!.interventions.find((i) => i.type === "treatment")).toMatchObject({ coverage: 1, capacity: 40 });
    expect(deps.scenario.params!.interventions.find((i) => i.type === "seasonality")).toMatchObject({ scale: 0.3, shift: 0 });
  });

  it("carries the full parameters for the Parameters section, not for the model", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, vaccine_coverage: 0.8 });
    expect(out.payload).toMatchObject({ kind: "config", params: deps.scenario.params });
    expect(JSON.parse(out.content).params).toBeUndefined();
  });

  it("starts a new scenario when asked", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", n_agents: 5000, country_iso3: "KEN" });
    deps.scenario.dataSources.push({ field: "birth_rate", value: 1, citation: "x", description: "", alternatives: [] });
    const out = await run(deps, { disease: "dengue", model: "sir", start_new_scenario: true });
    expect(deps.starts).toBe(1);
    expect(deps.scenario.seq).toBe(2);
    expect(deps.scenario.params?.run.n_agents).toBe(10000);
    expect(deps.scenario.params?.demographics.country).toBeNull();
    expect(deps.scenario.dataSources).toEqual([]);
    expect(out.payload).toMatchObject({ kind: "config", new_scenario: true });
  });

  it("refuses an R0 the contacts and infectious period cannot carry, naming the levers", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "dengue", model: "sir", dur_inf_days: 2, r0: 30 }); // the most 4 contacts × 2 days carry at beta 1000 is 21.92
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/^CONFIG ERROR: R0 30 is not reachable: the most the contacts and infectious period can carry is \d+\.\d\d; raise network\.n_contacts or disease\.dur_inf\.mean_days\./);
    expect(deps.scenario.params).toBeNull();
  });

  it("keeps a constant duration constant when its mean changes, and seeds by fraction", async () => {
    const deps = makeDeps({ scenario: { ...emptyScenario(), params: params({ dur_inf: 10 }) } });
    await run(deps, { dur_inf_days: 12, seed_fraction: 0.02 });
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 12, dist: "constant", sd_days: null });
    expect(deps.scenario.params?.disease.seed).toEqual({ mode: "fraction", value: 0.02, day: 0 });
  });
});

describe("configure_simulation: the spec's field names, advanced and changed", () => {
  it("accepts model and its alias disease_type, and the _days duration fields", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "measles", model: "seir", dur_exp_days: 11, dur_inf_days: 8 })).content);
    expect(deps.scenario.params?.disease.model).toBe("seir");
    expect(deps.scenario.params?.disease.dur_exp).toEqual({ mean_days: 11, dist: "gamma", sd_days: 3.5 }); // measles incubation 7–21: (21 − 7) / 4
    expect(out.applied).toEqual({ disease: "measles", model: "seir", dur_exp_days: 11, dur_inf_days: 8 });
    await run(deps, { disease_type: "sir" });
    expect(deps.scenario.params?.disease.model).toBe("sir");
    const fresh = makeDeps();
    await run(fresh, { disease: "measles", model: "sir" });
    const switched = JSON.parse((await run(fresh, { model: "seir", dur_exp_days: 11 })).content);
    expect(switched.changed).toEqual(expect.arrayContaining([{ path: "disease.model", from: "sir", to: "seir" }, { path: "disease.dur_exp.mean_days", from: null, to: 11 }]));
    expect(switched.changed.some((c: { path: string }) => c.path === "disease.dur_exp")).toBe(false); // the latent period's creation is its leaves, not a null-to-null ghost
  });

  it("seeds by count or by fraction, never both, keeping the seeding day", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", seed_count: 20 });
    expect(deps.scenario.params?.disease.seed).toEqual({ mode: "count", value: 20, day: 0 });
    await run(deps, { advanced: { "disease.seed.day": 5 } });
    await run(deps, { seed_fraction: 0.02 });
    expect(deps.scenario.params?.disease.seed).toEqual({ mode: "fraction", value: 0.02, day: 5 });
    const both = await run(deps, { seed_fraction: 0.02, seed_count: 5 });
    expect(both.content).toBe("CONFIG ERROR: seed_fraction and seed_count are mutually exclusive; pass one of them.");
    expect(both.isError).toBe(true);
  });

  it("takes a seeding day on its own in a scenario's first call: the day of the default seed (found 2026-12-15, it was refused)", async () => {
    const deps = makeDeps();
    const first = await run(deps, { disease: "measles", model: "sir", advanced: { "disease.seed.day": 20 } });
    expect(first.isError).toBeFalsy();
    expect(deps.scenario.params?.disease.seed).toEqual({ mode: "fraction", value: 0.0005, day: 20 });
    expect(JSON.parse(first.content).applied).toMatchObject({ "disease.seed.day": 20 });
    // with a size in the same call, in either form, the size is the one given
    const counted = makeDeps();
    await run(counted, { seed_count: 30, advanced: { "disease.seed.day": 5 } });
    expect(counted.scenario.params?.disease.seed).toEqual({ mode: "count", value: 30, day: 5 });
    const patched = makeDeps();
    await run(patched, { advanced: { "disease.seed.mode": "count", "disease.seed.value": 12, "disease.seed.day": 3 } });
    expect(patched.scenario.params?.disease.seed).toEqual({ mode: "count", value: 12, day: 3 });
    // a count with no number is still refused, and now says why
    const bare = await run(makeDeps(), { advanced: { "disease.seed.mode": "count" } });
    expect(bare.isError).toBe(true);
    expect(bare.content).toContain("value must be an integer count of at least 1 when mode is 'count'");
  });

  it("applies a multi-path advanced patch with the core fields, validates once, and reports changed", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", n_agents: 50000 });
    const out = JSON.parse((await run(deps, { n_agents: 100000, advanced: { "disease.dur_inf.dist": "lognormal", "disease.dur_inf.sd_days": 2, "run.n_replicates": 3 } })).content);
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 10, dist: "lognormal", sd_days: 2 });
    expect(deps.scenario.params?.run.n_replicates).toBe(3);
    expect(out.applied).toEqual({ n_agents: 100000, "disease.dur_inf.dist": "lognormal", "disease.dur_inf.sd_days": 2, "run.n_replicates": 3 }); // the patch's paths, flat, so the chat line reads them
    expect(out.changed).toEqual(expect.arrayContaining([
      { path: "run.n_agents", from: 50000, to: 100000 },
      { path: "disease.dur_inf.dist", from: "gamma", to: "lognormal" },
      { path: "disease.dur_inf.sd_days", from: 3, to: 2 },
      { path: "run.n_replicates", from: 1, to: 3 },
    ]));
    expect(out.changed).toHaveLength(4);
    await run(deps, { dur_inf_days: 8, advanced: { "disease.dur_inf.sd_days": 1 } }); // the patch wins over the field it overlaps
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 8, dist: "lognormal", sd_days: 1 });
  });

  it("reports no changes on a fresh scenario and carries changed on the payload", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir" });
    expect(JSON.parse(out.content).changed).toEqual([]);
    expect(out.payload).toMatchObject({ kind: "config", changed: [] });
    const next = await run(deps, { sim_dur_years: 2 });
    expect(JSON.parse(next.content).changed).toEqual([{ path: "run.sim_dur_years", from: 1, to: 2 }]);
  });

  it("refuses an advanced patch that names the wrong path, model, kind, bound or partner, and leaves the scenario alone", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir" });
    const before = deps.scenario.params;
    const cases: [Record<string, unknown>, string][] = [
      [{ "disease.nope": 1 }, 'CONFIG ERROR: unknown parameter path "disease.nope"; call describe_parameters for the list'],
      [{ "disease.p_asymp": 0.2 }, "CONFIG ERROR: disease.p_asymp does not apply to the sir model (it applies to seiar)"],
      [{ "run.n_replicates": 2.5 }, "CONFIG ERROR: run.n_replicates must be a whole number"],
      [{ "run.n_replicates": "5" }, "CONFIG ERROR: run.n_replicates must be a whole number"],
      [{ "run.n_replicates": 101 }, "CONFIG ERROR: run.n_replicates must be between 1 and 100"],
      [{ "disease.dur_inf.mean_days": 5000 }, "CONFIG ERROR: disease.dur_inf.mean_days must be between 0.5 and 365 days"],
      [{ "disease.dur_inf.dist": "normal" }, "CONFIG ERROR: disease.dur_inf.dist must be one of constant, lognormal, gamma"],
      [{ "demographics.use_demographics": "yes" }, "CONFIG ERROR: demographics.use_demographics must be true or false"],
      [{ "interventions[].coverage": 0.5 }, "CONFIG ERROR: interventions[].coverage is set through configure_simulation's interventions field, not through advanced"],
      [{ "disease.dur_inf.mean_days": null }, "CONFIG ERROR: disease.dur_inf.mean_days cannot be unset"],
      // round-1 spec 3: a count seed is people, checked against the population (the agents, without one)
      [{ "run.n_agents": 20000, "disease.seed.mode": "count", "disease.seed.value": 50000 }, "CONFIG ERROR: 50,000 initial cases is more than the population (20,000)."],
      [{ "run.sim_dur_years": 0.5, "disease.seed.day": 400 }, "schema"],
    ];
    for (const [advanced, message] of cases) {
      const out = await run(deps, { advanced });
      expect(out.isError).toBe(true);
      if (message === "schema") expect(out.content).toMatch(/^CONFIG ERROR: 1 validation error for SimParams\n[\s\S]*disease\.seed\.day \(400\) must be within the simulation \(182 days\)/);
      else expect(out.content).toBe(message);
    }
    expect(deps.scenario.params).toBe(before);
  });

  it("needs the requires partner in the same call unless it is already set", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir" });
    await run(deps, { advanced: { "disease.dur_inf.dist": "constant", "disease.dur_inf.sd_days": null } });
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 10, dist: "constant", sd_days: null });
    const missing = await run(deps, { advanced: { "disease.dur_inf.dist": "gamma" } });
    expect(missing.content).toBe("CONFIG ERROR: disease.dur_inf.dist needs disease.dur_inf.sd_days in the same call");
    const together = await run(deps, { advanced: { "disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": 2 } });
    expect(together.isError).toBeUndefined();
    const kept = await run(deps, { advanced: { "disease.dur_inf.dist": "lognormal" } }); // the sd is already set
    expect(kept.isError).toBeUndefined();
    expect(deps.scenario.params?.disease.dur_inf).toEqual({ mean_days: 10, dist: "lognormal", sd_days: 2 });
  });

  it("reaches every R0 up to the one at the largest beta", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "dengue", model: "sir", dur_inf_days: 2, r0: 21.9 })).content); // 4 contacts × 2 days carry 21.92 at beta 1000
    expect(deps.scenario.params?.disease.beta).toBeCloseTo((365 * 21.9) / 8, 5);
    expect(out.approx_r0).toBe(21.9);
  });
});

describe("configure_simulation records a taken option", () => {
  const lever = { patch: { "disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": 2.4 }, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const };
  const previous = () => ({
    id: "run-3", effectiveParams: params({}), stats: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 },
    statsAgents: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 }, popScale: 1,
    diagnostics: [
      { id: "sharp_curve", severity: "info" as const, title: "t", evidence: {}, levers: [lever] },
      { id: "unfinished", severity: "warning" as const, title: "u", evidence: {}, levers: [{ ...lever, patch: { "run.sim_dur_years": 2 } }] },
    ],
  });

  it("matches a lever on every path of its patch, once per diagnostic", async () => {
    const deps = makeDeps({ previousRun: previous() });
    await run(deps, { disease: "measles", model: "sir", advanced: { "disease.dur_inf.dist": "constant", "disease.dur_inf.sd_days": null } });
    deps.scenario.hasRun = true;
    await run(deps, { advanced: { "disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": 2.4 }, sim_dur_years: 2 });
    expect(deps.options).toEqual([
      { runId: "run-3", diagnosticId: "sharp_curve", patch: lever.patch },
      { runId: "run-3", diagnosticId: "unfinished", patch: { "run.sim_dur_years": 2 } },
    ]);
    expect(deps.previousReads).toBe(1);
  });

  it("records nothing for a partial match, a failed patch, an unchanged call, or before any run", async () => {
    const deps = makeDeps({ previousRun: previous() });
    await run(deps, { disease: "measles", model: "sir", advanced: { "disease.dur_inf.dist": "constant", "disease.dur_inf.sd_days": null } });
    await run(deps, { advanced: { "disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": 2.4 } }); // no run yet
    expect(deps.previousReads).toBe(0);
    deps.scenario.hasRun = true;
    await run(deps, { advanced: { "disease.dur_inf.dist": "lognormal", "disease.dur_inf.sd_days": 3 } }); // a different value
    const failed = await run(deps, { advanced: { "run.sim_dur_years": 2, "run.n_replicates": 101 } }); // out of bounds: nothing applied
    expect(failed.isError).toBe(true);
    await run(deps, { n_agents: 10000 }); // unchanged: nothing to match
    expect(deps.options).toEqual([]);
    expect(deps.previousReads).toBe(1);
  });

  it("matches a lever whose path already holds the suggested value, as long as one of its paths was applied now", async () => {
    const seiar = { patch: { "disease.model": "seiar", "disease.p_asymp": 0.3, "disease.dur_exp.mean_days": 2 }, current: {}, direction: "change" as const, rationale: "r", basis: "disease_db" as const };
    const seeds = { patch: { "disease.seed.mode": "count", "disease.seed.value": 10 }, current: {}, direction: "decrease" as const, rationale: "r", basis: "rule" as const };
    const prev = { ...previous(), diagnostics: [{ id: "fatality_on_all_infections", severity: "info" as const, title: "f", evidence: {}, levers: [seiar] }, { id: "instant_peak", severity: "warning" as const, title: "i", evidence: {}, levers: [seeds] }] };
    const deps = makeDeps({ previousRun: prev });
    await run(deps, { disease: "influenza", model: "sir", p_death: 0.001, seed_count: 300 }); // p_asymp is already the default 0.3; the seed is already a count
    deps.scenario.hasRun = true;
    await run(deps, { advanced: { "disease.model": "seiar", "disease.p_asymp": 0.3, "disease.dur_exp.mean_days": 2 } });
    await run(deps, { seed_count: 10 });
    expect(deps.options.map((o) => o.diagnosticId)).toEqual(["fatality_on_all_infections", "instant_peak"]);
    await run(deps, { n_agents: 20000 }); // every lever path already holds its value, but none was applied by this call
    expect(deps.options).toHaveLength(2);
  });
});

describe("configure_simulation and the fatality by age", () => {
  it("checks the fatality ratio against the literature as the population-weighted value", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, p_death: 0.001 })).content);
    // the same 0.1% in every group is below the 0.5–6% range
    expect(out.warnings.some((w: string) => w.startsWith("Fatality rate 0.1%"))).toBe(true);
    const withElderly = JSON.parse((await run(deps, { advanced: { "disease.p_death_age.elderly": 0.5 } })).content);
    expect(withElderly.warnings.some((w: string) => w.startsWith("Fatality rate"))).toBe(false); // the default ages: 0.9 × 0.1% + 0.1 × 50% = 5.09%
  });
});

describe("configure_simulation network fields (Part 2, 5.9)", () => {
  it("sets the network type and household size as fields and holds the confirmed R0 across the switch", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3 });
    const before = deps.scenario.params!;
    const out = JSON.parse((await run(deps, { network_type: "hybrid", household_size: 4 })).content);
    const p = deps.scenario.params!;
    expect(p.network.network_type).toBe("hybrid");
    expect(p.network.household_size).toBe(4);
    expect(out.applied.network_type).toBe("hybrid");
    expect(out.applied.beta_recalibrated_to_hold_r0).toBe(3);
    expect(approxR0(p)).toBeCloseTo(3, 6);
    expect(p.disease.beta).not.toBe(before.disease.beta);
    const bad = await run(deps, { network_type: "cluster" });
    expect(bad.isError).toBe(true);
    expect(bad.content).toContain("network_type");
  });

  it("marks the ages as user shares when the advanced patch edits a share", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", advanced: { "demographics.age_source": "un_wpp", "demographics.age_pct_under18": 40, "demographics.age_pct_18_64": 50, "demographics.age_pct_over65": 10 } });
    expect(deps.scenario.params!.demographics.age_source).toBe("un_wpp");
    await run(deps, { advanced: { "demographics.age_pct_over65": 12, "demographics.age_pct_18_64": 48 } });
    expect(deps.scenario.params!.demographics.age_source).toBe("shares");
  });
});

describe("edited matrix cells and contact counts (review of 2B)", () => {
  it("marks an edited matrix as the user's and holds the R0, but a contact-count edit keeps beta", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3, network_type: "age_structured" });
    const beta = deps.scenario.params!.disease.beta;
    const out = JSON.parse((await run(deps, { advanced: { "network.contacts.adults_adults": 12 } })).content);
    let p = deps.scenario.params!;
    expect(p.network.contacts_source).toBe("user");
    expect(p.network.contacts.adults_adults).toBe(12);
    expect(approxR0(p)).toBeCloseTo(3, 6);
    expect(out.applied.beta_recalibrated_to_hold_r0).toBe(3);
    expect(p.disease.beta).not.toBe(beta);
    await run(deps, { advanced: { "network.contacts.children_children": 8, "network.contacts_source": "prem_2021:KEN" } });
    expect(deps.scenario.params!.network.contacts_source).toBe("prem_2021:KEN");                    // an explicit source wins
    const random = makeDeps();
    await run(random, { disease: "measles", model: "sir", r0: 3 });
    const before = random.scenario.params!;
    const more = JSON.parse((await run(random, { advanced: { "network.n_contacts": 8 } })).content);
    p = random.scenario.params!;
    expect(p.disease.beta).toBe(before.disease.beta);                                                // twice the contacts: twice the R0, as in Part 1
    expect(approxR0(p)).toBeCloseTo(6, 6);
    expect(more.applied.beta_recalibrated_to_hold_r0).toBeUndefined();
  });
});

describe("configure_simulation interventions and fit (Part 2, 7.4, 7.7)", () => {
  it("upserts structured entries by type and layer, removes by type, and keeps the shortcut fields", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", network_type: "hybrid", interventions: [
      { type: "contact_reduction", layer: "school", scale: 0, start_day: 30, end_day: 72 }, { type: "transmission_reduction", scale: 0.3, start_day: 0, end_day: 90 },
      { type: "vaccine", kind: "campaign", coverage: 0.7, start_day: 10, end_day: 40, efficacy: 0.8 }] });
    let p = deps.scenario.params!;
    expect(p.interventions.map((i) => `${i.type}:${i.layer}`)).toEqual(["contact_reduction:school", "transmission_reduction:all", "vaccine:all"]);
    await run(deps, { interventions: [{ type: "contact_reduction", layer: "community", scale: 0.5 }, { type: "vaccine", kind: "campaign", coverage: 0.9, start_day: 10, end_day: 40, efficacy: 0.8 }] });
    p = deps.scenario.params!;
    expect(p.interventions.filter((i) => i.type === "contact_reduction").map((i) => i.layer)).toEqual(["school", "community"]);
    expect(p.interventions.find((i) => i.type === "vaccine")).toMatchObject({ coverage: 0.9, efficacy: 0.8, kind: "campaign" });
    const out = JSON.parse((await run(deps, { remove_interventions: ["transmission_reduction", "contact_reduction:school"], seasonality_scale: 0.2 })).content);
    p = deps.scenario.params!;
    expect(p.interventions.map((i) => `${i.type}:${i.layer}`)).toEqual(["contact_reduction:community", "vaccine:all", "seasonality:all"]);
    expect(out.applied.remove_interventions).toEqual(["transmission_reduction", "contact_reduction:school"]);
    expect(out.config.interventions).toEqual(["contact_reduction", "vaccine", "seasonality"]);
    const bad = await run(deps, { interventions: [{ type: "contact_reduction", layer: "roads", scale: 0.5 }] });
    expect(bad.isError).toBe(true);
    const random = makeDeps();
    const refused = await run(random, { disease: "measles", model: "sir", interventions: [{ type: "contact_reduction", layer: "school", scale: 0 }] });
    expect(refused.content).toContain("layer school needs contacts by setting");
  });

  it("sets and clears the fit, keeping a peak size in people (round-1 spec 3: converted when a run starts)", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", n_agents: 10000, fit: { target: "attack_rate", value: 0.3 } });
    expect(deps.scenario.params!.run.fit).toEqual({ target: "attack_rate", value: 0.3, lever: "disease.beta" });
    deps.scenario.totalPopulation = 1_000_000;
    const out = JSON.parse((await run(deps, { fit: { target: "peak_infections", value: 50000 } })).content);
    expect(deps.scenario.params!.run.fit).toEqual({ target: "peak_infections", value: 50000, lever: "disease.beta" });
    expect(out.applied.fit).toEqual({ target: "peak_infections", value: 50000 });
    await run(deps, { fit: null });
    expect(deps.scenario.params!.run.fit).toBeNull();
    const bad = await run(deps, { fit: { target: "attack_rate", value: 3 } });
    expect(bad.isError).toBe(true);
  });
});

describe("the vaccine shortcut fields and a rich vaccine entry (2C review, I6)", () => {
  it("keeps the entry's efficacy and window when the shortcuts change its coverage or start", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.88, start_day: 0, end_day: 0, efficacy: 0.93 }] });
    const out = JSON.parse((await run(deps, { vaccine_coverage: 0.95 })).content);
    let p = deps.scenario.params!;
    expect(p.disease.initial_immune_frac).toBe(0);
    expect(getVaccine(p)).toMatchObject({ kind: "campaign", coverage: 0.95, start_day: 0, end_day: 0, efficacy: 0.93 });
    expect(out.applied).toMatchObject({ vaccine_coverage: 0.95, vaccine_start_day: 0 });
    await run(deps, { vaccine_start_day: 60 });
    p = deps.scenario.params!;
    expect(getVaccine(p)).toMatchObject({ kind: "campaign", coverage: 0.95, start_day: 60, end_day: 60, efficacy: 0.93 });
    expect(p.disease.initial_immune_frac).toBe(0);
  });
});

describe("configure_simulation and the limits on spread (follow-up spec 4.5, 5.5, 6)", () => {
  it("sets and removes the behaviour response, and sets the variation without moving R0", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3, interventions: [{ type: "behaviour_response", scale: 0.5 }] });
    expect(deps.scenario.params!.interventions).toMatchObject([{ type: "behavior_response", scale: 0.5, half_prevalence: 0.01, memory_days: 7 }]);
    await run(deps, { interventions: [{ type: "behavior_response", scale: 0.7, half_prevalence: 0.02 }] });
    expect(deps.scenario.params!.interventions).toHaveLength(1);
    expect(deps.scenario.params!.interventions[0]).toMatchObject({ scale: 0.7, half_prevalence: 0.02 });
    const before = approxR0(deps.scenario.params!);
    const out = JSON.parse((await run(deps, { advanced: { "disease.rel_sus_cv": 1 } })).content);
    expect(deps.scenario.params!.disease.rel_sus_cv).toBe(1);
    expect(approxR0(deps.scenario.params!)).toBeCloseTo(before, 9);
    expect(out.config.interventions).toEqual(["behavior_response"]);
    await run(deps, { remove_interventions: ["behavior_response"] });
    expect(deps.scenario.params!.interventions).toEqual([]);
  });

  it("refuses a fit on the response without the entry, and a peak day on a lever that keeps R0", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3 });
    const missing = await run(deps, { fit: { target: "attack_rate", value: 0.3, lever: "behavior_response.scale" } });
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain("needs a behavior_response entry");
    const day = await run(deps, { fit: { target: "peak_day", value: 40, lever: "disease.rel_sus_cv" } });
    expect(day.isError).toBe(true);
    expect(day.content).toContain("peak_day can be fitted with disease.beta or network.network_beta");
    await run(deps, { fit: { target: "attack_rate", value: 0.3, lever: "disease.rel_sus_cv" } });
    expect(deps.scenario.params!.run.fit).toEqual({ target: "attack_rate", value: 0.3, lever: "disease.rel_sus_cv" });
  });
});

describe("configure_simulation and a lever that carries entries (follow-up spec 7.5)", () => {
  const closure = { type: "contact_reduction", layer: "school", scale: 1, start_day: 20, end_day: 62 };
  const whatIf = { id: "what_if", severity: "info" as const, title: "Interventions to try", evidence: {}, levers: [
    { patch: {}, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const, interventions: [closure], label: "Close schools from day 20 for six weeks and rerun" },
    { patch: {}, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const, interventions: [{ type: "transmission_reduction", scale: 0.2, start_day: 20, end_day: 110 }], label: "Add masks" },
  ] };
  const previous = (diagnostics: unknown[]) => ({
    id: "run-7", effectiveParams: params({}), stats: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 },
    statsAgents: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 }, popScale: 1, diagnostics,
  }) as unknown as PreviousRun;

  it("records the lever when its entries were applied, and not when something else was", async () => {
    const deps = makeDeps({ previousRun: previous([whatIf]) });
    await run(deps, { disease: "measles", model: "sir", r0: 3, network_type: "hybrid" });
    deps.scenario.hasRun = true;
    await run(deps, { interventions: [closure] });
    expect(deps.options).toEqual([{ runId: "run-7", diagnosticId: "what_if", patch: {}, interventions: [closure] }]);
    deps.options.length = 0;
    await run(deps, { interventions: [{ ...closure, scale: 0.5 }] });                      // a different size is the user's own change
    await run(deps, { interventions: [{ type: "contact_reduction", layer: "community", scale: 1, start_day: 20, end_day: 62 }] });   // another layer
    expect(deps.options).toEqual([]);
    await run(deps, { interventions: [closure] });                                         // back to the lever's entry: taken again
    expect(deps.options).toEqual([{ runId: "run-7", diagnosticId: "what_if", patch: {}, interventions: [closure] }]);
    deps.options.length = 0;
    await run(deps, { n_agents: 5000 });                                                   // the entry is there, but this call did not touch the interventions
    expect(deps.options).toEqual([]);
  });

  it("needs the patch and the entries of a lever that has both", async () => {
    const both = { id: "x", severity: "info" as const, title: "t", evidence: {}, levers: [
      { patch: { "network.network_type": "hybrid" }, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const, interventions: [closure] }] };
    const deps = makeDeps({ previousRun: previous([both]) });
    await run(deps, { disease: "measles", model: "sir", r0: 3 });
    deps.scenario.hasRun = true;
    await run(deps, { network_type: "hybrid" });                                           // the patch alone
    expect(deps.options).toEqual([]);
    await run(deps, { network_type: "random" });
    await run(deps, { network_type: "hybrid", interventions: [closure] });
    expect(deps.options).toEqual([{ runId: "run-7", diagnosticId: "x", patch: { "network.network_type": "hybrid" }, interventions: [closure] }]);
  });

  it("still matches a stored lever without the new fields, and never a lever with nothing in it", async () => {
    const stored = { id: "early_fadeout", severity: "warning" as const, title: "t", evidence: {}, levers: [
      { patch: {}, current: {}, direction: "change" as const, rationale: "keep it", basis: "rule" as const },
      { patch: { "run.n_replicates": 5 }, current: { "run.n_replicates": 1 }, direction: "increase" as const, rationale: "r", basis: "rule" as const }] };
    const deps = makeDeps({ previousRun: previous([stored]) });
    await run(deps, { disease: "measles", model: "sir", r0: 3 });
    deps.scenario.hasRun = true;
    await run(deps, { advanced: { "run.n_replicates": 5 } });
    expect(deps.options).toEqual([{ runId: "run-7", diagnosticId: "early_fadeout", patch: { "run.n_replicates": 5 } }]);
  });
});

describe("configure_simulation and two changes to the interventions after one run (review of phase B)", () => {
  const masks = { type: "transmission_reduction", scale: 0.2, start_day: 20, end_day: 110 };
  const distancing = { type: "contact_reduction", layer: "all", scale: 0.3, start_day: 20, end_day: 76 };
  const lever = (entry: Record<string, unknown>) => ({ patch: {}, current: {}, direction: "change" as const, rationale: "r", basis: "rule" as const, interventions: [entry], label: "l" });
  const previous = () => ({
    id: "run-7", effectiveParams: params({}), stats: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 },
    statsAgents: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366 }, popScale: 1,
    diagnostics: [{ id: "what_if", severity: "info" as const, title: "Interventions to try", evidence: {}, levers: [lever(distancing), lever(masks)] }],
  }) as unknown as PreviousRun;
  const start = async () => {
    const deps = makeDeps({ previousRun: previous() });
    await run(deps, { disease: "measles", model: "sir", r0: 3 });
    deps.scenario.hasRun = true;
    return deps;
  };

  it("does not record a lever again for an entry that was already there", async () => {
    const deps = await start();
    await run(deps, { interventions: [masks] });
    await run(deps, { interventions: [{ type: "seasonality", scale: 0.2 }] });             // the masks are still there, but this call did not add them
    await run(deps, { interventions: [{ ...distancing, scale: 0.5, end_day: 40 }] });      // the user's own distancing
    expect(deps.options.map((o) => o.interventions)).toEqual([[masks]]);
  });

  it("records every lever whose entries one call added, and each lever once across calls", async () => {
    const both = await start();
    await run(both, { interventions: [distancing, masks] });
    expect(both.options.map((o) => o.interventions)).toEqual([[distancing], [masks]]);
    const twice = await start();
    await run(twice, { interventions: [distancing] });
    await run(twice, { interventions: [masks] });
    expect(twice.options.map((o) => o.interventions)).toEqual([[distancing], [masks]]);
  });
});

describe("configure_simulation on a fitted scenario (review of phase B)", () => {
  const masks = { type: "transmission_reduction", scale: 0.2, start_day: 20, end_day: 110 };
  const stats = { peak_infections: 1, peak_day: 1, total_infected: 4500, total_deaths: 0, n_agents: 10000, sim_days: 366 };
  const fittedRun = (effective: SimParams, fit: { target: string; lever: string; value: number; wanted: number }): PreviousRun => ({
    id: "run-9", effectiveParams: effective, stats: { ...stats, fit: { target: fit.target, wanted: fit.wanted, achieved: fit.wanted, lever: fit.lever, value: fit.value, runs: 4 } },
    statsAgents: stats, popScale: 1, diagnostics: [],
  }) as unknown as PreviousRun;
  const fitted = async (fit: Record<string, unknown>, value: number, extra: Record<string, unknown> = {}) => {
    const first = makeDeps();
    await run(first, { disease: "measles", model: "sir", r0: 3, ...extra, fit });
    const spec = first.scenario.params!.run.fit!;
    const deps = makeDeps({ scenario: first.scenario, previousRun: fittedRun(first.scenario.params!, { target: spec.target, lever: spec.lever, value, wanted: spec.value }) });
    deps.scenario.hasRun = true;
    return deps;
  };

  it("ends the fit and keeps the fitted beta when an intervention is added, so the next run does not fit it away", async () => {
    const deps = await fitted({ target: "attack_rate", value: 0.45 }, 13.56, { network_type: "hybrid" });
    const out = JSON.parse((await run(deps, { interventions: [masks] })).content);
    const p = deps.scenario.params!;
    expect(p.run.fit).toBeNull();
    expect(p.disease.beta).toBe(13.56);
    expect(p.run).not.toHaveProperty("calibrate_r0");
    expect(p.interventions).toHaveLength(1);
    expect(out.warnings.join(" ")).toContain("ended the fit");
    expect(out.warnings.join(" ")).toContain("13.56");
    expect(out.changed.map((c: { path: string }) => c.path)).toEqual(expect.arrayContaining(["interventions", "disease.beta", "run.fit.target"]));
  });

  it("keeps a fitted variation and a fitted response the same way", async () => {
    const cv = await fitted({ target: "attack_rate", value: 0.6, lever: "disease.rel_sus_cv" }, 0.875);
    await run(cv, { interventions: [masks] });
    expect(cv.scenario.params!.run.fit).toBeNull();
    expect(cv.scenario.params!.disease.rel_sus_cv).toBe(0.875);
    const response = await fitted({ target: "attack_rate", value: 0.7, lever: "behavior_response.scale" }, 0.3, { interventions: [{ type: "behavior_response", scale: 0.2 }] });
    await run(response, { interventions: [masks] });
    expect(response.scenario.params!.run.fit).toBeNull();
    expect(response.scenario.params!.interventions.find((i) => i.type === "behavior_response")?.scale).toBe(0.3);
  });

  it("fits again when the call asks for a fit, and leaves the fit alone before a fitted run or for another change", async () => {
    const again = await fitted({ target: "attack_rate", value: 0.45 }, 13.56);
    await run(again, { interventions: [masks], fit: { target: "attack_rate", value: 0.45 } });
    expect(again.scenario.params!.run.fit).toMatchObject({ target: "attack_rate", value: 0.45 });
    const other = await fitted({ target: "attack_rate", value: 0.45 }, 13.56);
    const before = other.scenario.params!.disease.beta;
    await run(other, { n_agents: 5000 });                                                   // not an intervention: the fit goes on, as in Part 2
    expect(other.scenario.params!.run.fit).not.toBeNull();
    expect(other.scenario.params!.disease.beta).toBe(before);
    const unrun = makeDeps();
    await run(unrun, { disease: "measles", model: "sir", r0: 3, fit: { target: "attack_rate", value: 0.45 } });
    await run(unrun, { interventions: [masks] });                                           // no fitted run yet: the first run fits with the masks in place
    expect(unrun.scenario.params!.run.fit).not.toBeNull();
    const moved = await fitted({ target: "attack_rate", value: 0.45 }, 13.56);
    await run(moved, { fit: { target: "attack_rate", value: 0.3 } });                       // a new target since the fitted run
    await run(moved, { interventions: [masks] });
    expect(moved.scenario.params!.run.fit).toMatchObject({ value: 0.3 });
  });
});

describe("configure_simulation with routine immunity and a campaign on top of it (review of phase B)", () => {
  const campaign = { type: "vaccine", kind: "campaign", coverage: 0.7, efficacy: 0.9, start_day: 20, end_day: 50 };

  it("reads vaccine_coverage as the routine coverage and keeps the campaign", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3, vaccine_coverage: 0.85 });
    await run(deps, { interventions: [campaign] });
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.85);
    await run(deps, { vaccine_coverage: 0.9 });
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.9);
    expect(deps.scenario.params!.interventions).toMatchObject([{ type: "vaccine", kind: "campaign", coverage: 0.7, start_day: 20, end_day: 50 }]);
  });

  it("refuses a start day there, naming both", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 3, vaccine_coverage: 0.85 });
    await run(deps, { interventions: [campaign] });
    const out = await run(deps, { vaccine_coverage: 0.9, vaccine_start_day: 30 });
    expect(out.isError).toBe(true);
    expect(out.content).toContain("routine immunity");
    expect(out.content).toContain("campaign");
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.85);                  // nothing was written
  });
});

describe("configure_simulation sends where each value came from (follow-up spec 8.4)", () => {
  it("carries sources beside the parameters", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", dur_inf_days: 8, n_agents: 5000, advanced: { "disease.rel_sus_cv": 1 } });   // 8 days is the database's typical value
    const payload = out.payload as { sources?: Record<string, string>; params?: unknown };
    expect(payload.params).toBeDefined();
    expect(payload.sources).toMatchObject({ "run.n_agents": "user", "disease.dur_inf.mean_days": "database", "disease.rel_sus_cv": "illustrative" });
    expect(payload.sources!["run.sim_dur_years"]).toBeUndefined();                             // a default is not sent: its absence says so
    const typed = await run(deps, { advanced: { "disease.rel_sus_cv": 0.7 } });
    expect((typed.payload as { sources: Record<string, string> }).sources["disease.rel_sus_cv"]).toBe("user");   // not the offered value: the user's own
    const none = await run(deps, { advanced: { "disease.rel_sus_cv": 0 } });
    expect((none.payload as { sources: Record<string, string> }).sources["disease.rel_sus_cv"]).toBeUndefined();
  });
});

describe("a peak fit after a run (final review 2)", () => {
  it("ends when the interventions change, at a scale that is not a whole multiple", async () => {
    const { runSimulation } = await import("@/lib/tools/runSimulation");
    const deps = makeDeps();
    deps.scenario.totalPopulation = 55_000_000;                          // 5,500 people per agent
    await run(deps, { disease: "measles", model: "sir", n_agents: 10000, solver: "abm", fit: { target: "peak_infections", value: 20000 } });
    const fitted = { target: "peak_infections", wanted: 4, achieved: 4, lever: "disease.beta", value: 9.5, runs: 4 };
    const sent = deps.scenario.params!;
    const effective = { ...sent, run: { ...sent.run, fit: { ...sent.run.fit!, value: 4 } } };   // what the service echoes, in agents
    const ok = { ok: true as const, effective_params: effective, population: 55_000_000, stats: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366, fit: fitted },
      stats_agents: { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 366, fit: fitted }, series: { day: [0] }, pop_scale: 5500, repairs: [], attempts: 1, duration_ms: 1, cold_start: false, starsim_version: "4" };
    deps.sim.simulate = async () => ok;
    await runSimulation({}, deps);
    const stored = deps.runs[0].result;
    if (!stored.ok) throw new Error("run");
    const previous = { id: "run-1", effectiveParams: stored.effective_params, stats: stored.stats, statsAgents: stored.stats_agents, popScale: 5500, diagnostics: [] };
    deps.previousRun = async () => previous;
    const out = JSON.parse((await run(deps, { interventions: [{ type: "contact_reduction", scale: 0.3, start_day: 10 }] })).content);
    expect(deps.scenario.params!.run.fit).toBeNull();
    expect(out.warnings.join(" ")).toContain("ended the fit");
  });
});

describe("the area (round-1 spec 1)", () => {
  const COUNTY = { name: "Example County", population: 2_000_000 };
  async function kenya(ran: boolean) {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", country_iso3: "KEN", n_agents: 10000, treatment_capacity: 300 });
    deps.scenario.totalPopulation = 55_000_000;
    deps.scenario.dataSources = [{ field: "total_population", value: 55_000_000, citation: "UN WPP 2024", description: "", alternatives: [] }];
    deps.scenario.hasRun = ran;
    return deps;
  }

  it("area with a number after a run starts a carried-over scenario", async () => {
    const deps = await kenya(true);
    const before = deps.scenario.params;
    const out = await run(deps, { area: COUNTY });
    expect(out.isError).toBeFalsy();
    const s = deps.scenario;
    expect([s.seq, s.id, s.hasRun]).toEqual([2, null, false]);
    expect(s.params).toEqual(before);
    expect(s.disease).toBe("measles");
    expect(s.dataSources).toHaveLength(1);
    expect(s.area).toEqual({ name: "Example County", population: 2_000_000, countryIso3: "KEN", source: { kind: "user" } });
    expect(deps.starts).toBe(1);
    expect(out.payload).toMatchObject({ kind: "config", new_scenario: true, carried_over: true, population: { value: 2_000_000, national: false } });
    expect(out.content).toContain("A new scenario started for Example County with the same settings; earlier runs stay under the previous scenario.");
  });

  it("area before any run stays in the scenario", async () => {
    const deps = await kenya(false);
    await run(deps, { area: COUNTY });
    expect(deps.scenario.seq).toBe(1);
    expect(deps.starts).toBe(0);
    expect(deps.scenario.area?.population).toBe(2_000_000);
  });

  it("area from the web keeps its source", async () => {
    const deps = await kenya(false);
    await run(deps, { area: { ...COUNTY, source_title: "Census 2019", source_url: "https://example.org/census" } });
    expect(deps.scenario.area?.source).toEqual({ kind: "web", title: "Census 2019", url: "https://example.org/census" });
  });

  it("area without a number is refused", async () => {
    const deps = await kenya(true);
    const out = await run(deps, { area: { name: "Example County" } });
    expect(out.isError).toBe(true);
    expect(out.content).toContain("needs its population");
    expect(deps.scenario.area).toBeNull();
    expect(deps.scenario.seq).toBe(1);
  });

  it("area larger than the country is refused", async () => {
    const deps = await kenya(true);
    const out = await run(deps, { area: { name: "Example County", population: 60_000_000 } });
    expect(out.content).toBe("CONFIG ERROR: Example County's population (60,000,000) is larger than Kenya's (55,000,000).");
  });

  it("n_agents never exceeds the area", async () => {
    const deps = await kenya(false);
    const out = JSON.parse((await run(deps, { area: { name: "Small Town", population: 3000 } })).content);
    expect(deps.scenario.params!.run.n_agents).toBe(3000);
    expect(out.applied.n_agents_lowered_to_population).toBe(3000);
    await run(deps, { n_agents: 20000 });
    expect(deps.scenario.params!.run.n_agents).toBe(3000);
  });

  it("clear_area after a run starts a carried-over scenario", async () => {
    const deps = await kenya(false);
    await run(deps, { area: COUNTY });
    deps.scenario.hasRun = true;
    const out = await run(deps, { clear_area: true });
    expect(deps.scenario.area).toBeNull();
    expect(deps.scenario.seq).toBe(2);
    expect(out.payload).toMatchObject({ carried_over: true, population: { value: 55_000_000, national: true } });
  });

  it("a change of country clears the area", async () => {
    const deps = await kenya(false);
    await run(deps, { area: COUNTY });
    const out = JSON.parse((await run(deps, { country_iso3: "UGA" })).content);
    expect(deps.scenario.area).toBeNull();
    expect(out.applied.area_cleared).toBe(true);
  });
});
