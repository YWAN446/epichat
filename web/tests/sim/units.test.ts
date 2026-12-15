import { describe, expect, it } from "vitest";
import { validateParams, withR0, type SimParams } from "@/lib/sim/params";
import { COMPARTMENTAL_START_PEOPLE, capacityAgents, compartmentalDefaultStart, compartmentalStart, defaultStartView, leverToPeople, startsDifferByDefault, odeSeedShare, popScaleFor, scalingPopulation, seedAgents, seedRanAs, smallSeed, toAgentUnits, toPeopleUnits } from "@/lib/sim/units";
import { IMPORTS_SHARE_NOTED, countNotes } from "@/lib/tools/runSimulation";
import type { Area } from "@/lib/tools/types";

function v2(body: Record<string, unknown>): SimParams {
  const r = validateParams({ schema_version: 2, ...body });
  if (!r.ok) throw new Error(r.error);
  return r.params;
}

const AREA: Area = { name: "Example County", population: 2_000_000, countryIso3: "KEN", source: { kind: "user" } };

describe("scalingPopulation", () => {
  it("prefers the area", () => {
    expect(scalingPopulation({ area: AREA, totalPopulation: 55_000_000 })).toBe(2_000_000);
    expect(scalingPopulation({ area: null, totalPopulation: 55_000_000 })).toBe(55_000_000);
    expect(scalingPopulation({ area: null, totalPopulation: null })).toBeNull();
  });
});

describe("popScaleFor", () => {
  it("is people per agent, or 1 without a population", () => {
    expect(popScaleFor(2_000_000, 10_000)).toBe(200);
    expect(popScaleFor(null, 10_000)).toBe(1);
  });
});

describe("seedAgents", () => {
  it("rounds and never drops below one", () => {
    expect(seedAgents(20, 200, 10_000)).toBe(1);
    expect(seedAgents(1_000, 200, 10_000)).toBe(5);
    expect(seedAgents(5_000_000, 200, 10_000)).toBe(10_000);
  });
});

describe("toAgentUnits", () => {
  it("converts only the three counts", () => {
    const p = v2({
      disease: { model: "sir", seed: { mode: "count", value: 1000, day: 0 } },
      interventions: [{ type: "treatment", capacity: 300 }],
      run: { n_agents: 10_000, fit: { target: "peak_infections", value: 20_000 } },
    });
    const a = toAgentUnits(p, 200);
    expect(a.disease.seed.value).toBe(5);
    expect(a.interventions[0].capacity).toBe(1);                       // floored: the run treats at most what was asked
    expect(a.run.fit?.value).toBe(100);
    expect(a.run.n_agents).toBe(10_000);
    expect(p.disease.seed.value).toBe(1000); // a new object; the input is untouched

    const other = v2({ disease: { model: "sir", seed: { mode: "fraction", value: 0.001, day: 0 } }, run: { n_agents: 10_000, fit: { target: "attack_rate", value: 0.4 } } });
    const b = toAgentUnits(other, 200);
    expect(b.disease.seed).toEqual(other.disease.seed);
    expect(b.run.fit).toEqual(other.run.fit);
  });
});

describe("compartmentalStart (the owner's decision, 2026-12-15)", () => {
  it("is 10 people in place of the untouched default share, when that share is more people", () => {
    const base = v2({ disease: { model: "sir" } });
    expect(COMPARTMENTAL_START_PEOPLE).toBe(10);
    expect(compartmentalStart(base, 500_000)).toBe(10);
    expect(compartmentalStart(base, 21_000)).toBe(10);                // 0.05% is 10.5 people, 11 when rounded
    expect(compartmentalStart(base, 20_999)).toBeNull();              // 10 people when rounded: the share stands, and no note says "10 in place of 10"
    expect(compartmentalStart(base, 20_000)).toBeNull();
    expect(compartmentalStart(base, 10_000)).toBeNull();
    expect(compartmentalStart(v2({ disease: { model: "sir", seed: { mode: "fraction", value: 0.001 } } }), 500_000)).toBeNull();
    expect(compartmentalStart(v2({ disease: { model: "sir", seed: { mode: "count", value: 250 } } }), 500_000)).toBeNull();
    // a fit to reported counts has its own rules for the seed
    const fitted = v2({ disease: { model: "sir" }, run: { calibration: { cases: [1, 3, 9, 20], period: "week" } } });
    expect(compartmentalStart(fitted, 500_000)).toBeNull();
  });

  it("is one rule for configure, the data step and the run: a compartmental run of the people themselves (review, 2026-12-15)", () => {
    const base = v2({ disease: { model: "sir" }, run: { n_agents: 10_000, solver: "ode" } });
    expect(compartmentalDefaultStart(base, 500_000)).toBe(10);
    expect(defaultStartView(base, 500_000)).toEqual({ default_start: { infected_people: 10, default_share_would_be: 250 } });
    expect(compartmentalDefaultStart(base, null)).toBeNull();                                         // no population: the 10,000 are the people, five of them
    expect(defaultStartView(base, null)).toEqual({});
    expect(compartmentalDefaultStart(v2({ disease: { model: "sir" }, run: { n_agents: 50_000, solver: "ode" } }), null)).toBe(10);
    expect(compartmentalDefaultStart(v2({ disease: { model: "sir" }, run: { n_agents: 100_000, solver: "ode" } }), 60_000)).toBeNull();   // more agents than people: the run is scaled down
    expect(compartmentalDefaultStart(base, 8_200_000_000)).toBeNull();                                // more people than the schema counts: scaled
    expect(compartmentalDefaultStart(v2({ disease: { model: "sir" }, run: { n_agents: 10_000, solver: "abm" } }), 500_000)).toBeNull();
    expect(compartmentalDefaultStart(v2({ disease: { model: "sir" }, network: { network_type: "hybrid" }, run: { n_agents: 10_000, solver: "ode" } }), 500_000)).toBeNull();
    // no mode chosen: the rule's advice at the population, not at the 10,000 agents (five starting cases at R0 1.2 would say agents)
    const slow = withR0(v2({ disease: { model: "sir" }, run: { n_agents: 10_000 } }), 1.2);
    expect(compartmentalDefaultStart(slow, 500_000)).toBe(10);
  });

  it("knows two starts that differ by the default alone", () => {
    const share = v2({ disease: { model: "sir" } });
    const few = v2({ disease: { model: "sir", seed: { mode: "count", value: 10 } } });
    expect(startsDifferByDefault(share, few)).toBe(true);
    expect(startsDifferByDefault(few, share)).toBe(true);
    expect(startsDifferByDefault(share, share)).toBe(false);
    expect(startsDifferByDefault(few, few)).toBe(false);
    expect(startsDifferByDefault(share, v2({ disease: { model: "sir", seed: { mode: "count", value: 300 } } }))).toBe(false);
    expect(startsDifferByDefault(few, v2({ disease: { model: "sir", seed: { mode: "fraction", value: 0.001 } } }))).toBe(false);
  });
});

describe("imported cases a day (manual testing, 2026-12-15)", () => {
  it("go to the service as agents a day, not rounded, and come back as the people given", () => {
    const p = v2({ disease: { model: "sir", imports_per_day: 3 }, run: { n_agents: 10_000 } });
    const sent = toAgentUnits(p, 200);
    expect(sent.disease.imports_per_day).toBeCloseTo(0.015, 12);        // 3 people a day at 200 people an agent: an agent every 67 days
    expect(p.disease.imports_per_day).toBe(3);
    expect(toAgentUnits(p, 1).disease.imports_per_day).toBe(3);         // a compartmental run of the population itself
    expect(toPeopleUnits(sent, 200, p).disease.imports_per_day).toBe(3);
    expect(toPeopleUnits(sent, 200).disease.imports_per_day).toBeCloseTo(3, 9);
    expect(toAgentUnits(v2({ disease: { model: "sir" } }), 200).disease.imports_per_day).toBe(0);
  });

  it("are said with a run when an agent stands for more than a day of them, and when they are a visible share of the people", () => {
    const agents = v2({ disease: { model: "sir", imports_per_day: 1 }, network: { network_type: "hybrid" }, run: { n_agents: 10_000, sim_dur_years: 1 } });
    expect(countNotes(agents, 200)).toEqual(["1 imported case a day is less than one agent a day at this run size; the run brings in 1 agent, about 200 people, every 200 days."]);
    expect(countNotes(v2({ disease: { model: "sir", imports_per_day: 1 }, run: { n_agents: 2_000_000, sim_dur_years: 1, solver: "ode" } }), 1)).toEqual([]);   // a compartmental run of the people themselves
    const many = countNotes(v2({ disease: { model: "sir", imports_per_day: 3 }, run: { n_agents: 10_000, sim_dur_years: 1, solver: "ode" } }), 1);
    expect(many).toEqual(["The imported cases add up to about 1,095 people over the run, 10.9% of the population. Each one is a susceptible person of the population turned infectious, so at this number they are a visible part of the people infected."]);
    expect(countNotes(v2({ disease: { model: "sir" }, run: { n_agents: 10_000 } }), 200)).toEqual([]);
    expect(IMPORTS_SHARE_NOTED).toBe(0.01);
  });

  it("are a number from 0 up, none by default", () => {
    expect(v2({}).disease.imports_per_day).toBe(0);
    expect(validateParams({ schema_version: 2, disease: { imports_per_day: -1 } }).ok).toBe(false);
    expect(validateParams({ schema_version: 2, disease: { imports_per_day: 0.1 } }).ok).toBe(true);
    expect(validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 2.5, imports_per_day: 2 } }).ok).toBe(true);
  });
});

describe("toPeopleUnits", () => {
  it("inverts toAgentUnits for exact multiples", () => {
    const agents = v2({ disease: { model: "sir", seed: { mode: "count", value: 5, day: 0 } }, run: { n_agents: 10_000 } });
    expect(toPeopleUnits(agents, 200).disease.seed.value).toBe(1000);
  });
});

describe("capacityAgents (final review 3)", () => {
  it("floors, so the run treats at most the people asked, and never drops below one agent", () => {
    expect(capacityAgents(300, 200)).toBe(1);
    expect(capacityAgents(450, 200)).toBe(2);
    expect(capacityAgents(300, 5000)).toBe(1);
  });
});

describe("toPeopleUnits keeps the configured people (final review 2-3)", () => {
  it("returns the configured count when it maps to the same agents, the agents' people otherwise", () => {
    const configured = v2({ disease: { model: "sir", seed: { mode: "count", value: 20_000, day: 0 } }, interventions: [{ type: "treatment", capacity: 300 }], run: { n_agents: 10_000, fit: { target: "peak_infections", value: 20_000 } } });
    const ran = toAgentUnits(configured, 5_500);                          // a scale that is not a whole multiple
    expect([ran.disease.seed.value, ran.interventions[0].capacity, ran.run.fit?.value]).toEqual([4, 1, 4]);
    const back = toPeopleUnits(ran, 5_500, configured);
    expect([back.disease.seed.value, back.interventions[0].capacity, back.run.fit?.value]).toEqual([20_000, 300, 20_000]);
    expect(toPeopleUnits(ran, 5_500).disease.seed.value).toBe(22_000);
    const repaired = { ...ran, disease: { ...ran.disease, seed: { ...ran.disease.seed, value: 9 } } };   // the service changed it
    expect(toPeopleUnits(repaired, 5_500, configured).disease.seed.value).toBe(49_500);
  });
});

describe("leverToPeople", () => {
  it("scales seed, capacity and peak-fit values only", () => {
    expect(leverToPeople({ "disease.seed.value": 5, "run.sim_dur_years": 2 }, 200)).toEqual({ "disease.seed.value": 1000, "run.sim_dur_years": 2 });
  });

  it("leaves a seed given as a share alone", () => {
    const share = { "disease.seed.mode": "fraction", "disease.seed.value": 0.0005 };
    expect(leverToPeople(share, 200)).toEqual(share);
    expect(leverToPeople({ "disease.seed.value": 0.0005 }, 200, "fraction")).toEqual({ "disease.seed.value": 0.0005 });
    expect(leverToPeople({ "disease.seed.mode": "count", "disease.seed.value": 25 }, 200, "fraction")).toEqual({ "disease.seed.mode": "count", "disease.seed.value": 5000 });
  });
});

describe("initial cases below one agent (owner's test 2026-12-04)", () => {
  const seeded = (value: number, run: Record<string, unknown> = {}, day = 0) => v2({ disease: { model: "sir", seed: { mode: "count", value, day } }, run: { n_agents: 47_000, ...run } });
  const SCALE = 55_000_000 / 47_000;                              // about 1,170 people an agent

  it("a compartmental run takes a day-0 count as its exact share of the population, and gives the count back", () => {
    const ode = seeded(20, { solver: "ode" });
    expect(odeSeedShare(ode, SCALE)).toBeCloseTo(20 / 55_000_000, 15);
    const sent = toAgentUnits(ode, SCALE);
    expect(sent.disease.seed).toMatchObject({ mode: "fraction", day: 0 });
    expect(sent.disease.seed.value * 47_000 * SCALE).toBeCloseTo(20, 6);
    expect(toPeopleUnits(sent, SCALE, ode).disease.seed).toMatchObject({ mode: "count", value: 20 });
    expect(odeSeedShare(seeded(20), SCALE)).toBeNull();                                  // agents, or no mode yet
    expect(odeSeedShare(seeded(20, { solver: "abm" }), SCALE)).toBeNull();
    expect(odeSeedShare(seeded(20, { solver: "ode" }, 30), SCALE)).toBeNull();
    // a scenario that needs agents runs as agents whatever was chosen (review): it is asked about, and shown as one agent
    const hybrid = v2({ disease: { model: "sir", seed: { mode: "count", value: 20, day: 0 } }, network: { network_type: "hybrid" }, run: { n_agents: 47_000, solver: "ode" } });
    expect(odeSeedShare(hybrid, SCALE)).toBeNull();
    expect(smallSeed(hybrid, SCALE, true, 500_000)).toMatchObject({ asked: 20, compartmental_exact: false });
    expect(seedRanAs(hybrid, SCALE)).toEqual({ agents: 1, people: 1170 });           // a later seeding is delivered in whole agents
    expect(odeSeedShare(seeded(400, { solver: "ode", n_agents: 10_000 }), 200)).toBeNull();   // two whole agents: exact as it is
    expect(toAgentUnits(seeded(400, { solver: "ode", n_agents: 10_000 }), 200).disease.seed).toMatchObject({ mode: "count", value: 2 });
  });

  it("names the ways to run a count below one agent, or null when there is nothing to ask", () => {
    const cap = 500_000;
    // 2026-12-05: with no mode chosen the scenario runs as a compartmental model, with exactly the 20 people, so there is nothing to ask
    expect(smallSeed(seeded(20), SCALE, false, cap)).toBeNull();
    const abm = { solver: "abm" as const };
    expect(smallSeed(seeded(20, abm), SCALE, false, cap)).toEqual({ asked: 20, one_agent_people: 1170, compartmental_exact: true, agents_for_exact: null });   // 2.75 million agents would be needed
    expect(smallSeed(seeded(20, { ...abm, n_agents: 10_000 }), 200, false, cap)).toEqual({ asked: 20, one_agent_people: 200, compartmental_exact: true, agents_for_exact: 100_000 });
    expect(smallSeed(seeded(20, { ...abm, n_agents: 10_000, n_replicates: 5, sim_dur_years: 2 }), 200, false, cap)?.agents_for_exact).toBeNull();   // 100,000 × 2 × 5 is over the cap
    expect(smallSeed(seeded(20, abm), SCALE, true, cap)?.compartmental_exact).toBe(false);    // the scenario needs agents
    // 2026-12-05: a compartmental run is on the whole population, so a later seeding is exact too and there is nothing to ask (review)
    expect(smallSeed(seeded(20, {}, 30), SCALE, false, cap)).toBeNull();
    expect(smallSeed(seeded(20, { solver: "ode" }, 30), SCALE, false, cap)).toBeNull();
    expect(smallSeed(seeded(20, abm, 30), SCALE, false, cap)?.compartmental_exact).toBe(true);
    expect(smallSeed(seeded(20, { solver: "ode" }), SCALE, false, cap)).toBeNull();
    expect(smallSeed(seeded(1170 * 3), SCALE, false, cap)).toBeNull();
    expect(smallSeed(v2({ disease: { model: "sir" }, run: { n_agents: 47_000 } }), SCALE, false, cap)).toBeNull();   // a share
  });

  it("says what a count ran as when that is not the people asked", () => {
    expect(seedRanAs(seeded(20), SCALE)).toEqual({ agents: 1, people: 1170 });
    expect(seedRanAs(seeded(7000, { n_agents: 10_000 }), 5000)).toEqual({ agents: 1, people: 5000 });
    expect(seedRanAs(seeded(1000, { n_agents: 10_000 }), 200)).toBeNull();
    expect(seedRanAs(seeded(20, { solver: "ode" }), SCALE)).toBeNull();
  });
});

describe("a fit's runs count against the cap (run audit, 2026-12-07)", () => {
  it("adds the fit's eight runs to the replicates, as the service does", async () => {
    const { agentYears, runCount, FIT_RUNS } = await import("@/lib/sim/units");
    const { validateParams } = await import("@/lib/sim/params");
    const { readFileSync } = await import("node:fs");
    const at = (run: Record<string, unknown>) => { const r = validateParams({ schema_version: 2, run: { n_agents: 1000, sim_dur_years: 1, n_replicates: 2, ...run } }); if (!r.ok) throw new Error(r.error); return r.params; };
    expect(runCount(at({}))).toBe(2);
    expect(agentYears(at({ fit: { target: "attack_rate", value: 0.3 } }))).toBe(10000);
    expect(readFileSync("../epichat/sim/fit.py", "utf8")).toMatch(new RegExp(`^MAX_RUNS = ${FIT_RUNS}$`, "m"));
    expect(readFileSync("../sim/service.py", "utf8")).toMatch(new RegExp(`^FIT_RUNS = ${FIT_RUNS} `, "m"));
  });
});
