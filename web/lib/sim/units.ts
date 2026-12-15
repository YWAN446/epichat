/**
 * Round-1 spec 1 and 3: the web app holds its counts in people (the seed count, the imported cases a day, a treatment's capacity
 * a day and a peak-size fit target) and the simulation service takes agents. These functions pick the population every count is scaled to and convert
 * at the boundary: toAgentUnits on the way to the service and the solver rule, toPeopleUnits and leverToPeople on the way back.
 */
import { MAX_PEOPLE, validateParams, type SimParams } from "@/lib/sim/params";
import { defaultOf } from "@/lib/sim/registry";
import { agentsRequired, runsAsAgents } from "@/lib/sim/solver";
import type { Scenario } from "@/lib/tools/types";

/** The area's population when an area is set, otherwise the country's total, otherwise none. */
export function scalingPopulation(s: Pick<Scenario, "area" | "totalPopulation">): number | null {
  return s.area?.population ?? s.totalPopulation ?? null;
}

/** People per agent; 1 when there is no population to scale to. */
export function popScaleFor(population: number | null, nAgents: number): number {
  return population && population > 0 && nAgents > 0 ? population / nAgents : 1;
}

/**
 * The owner's decision of 2026-12-15 (manual testing: tuberculosis in a city of half a million started from 250 infectious
 * people): a compartmental run with the default seeding starts from this many people when the default share of its population
 * is more. The share, 0.05%, was chosen for runs as agents, where it is five of the default 10,000 agents; of a real population
 * it is hundreds or thousands of people, an epidemic already under way.
 */
export const COMPARTMENTAL_START_PEOPLE = 10;

/**
 * The people a compartmental run of `people` starts with in place of the default share, or null when it starts as configured:
 * a seeding other than the untouched default (a share of exactly the default cannot be told from it, as in configure_simulation),
 * a population the default share of which is no more than COMPARTMENTAL_START_PEOPLE, or a fit to reported counts, which has
 * its own rules for the seed (configure_simulation, calibrate.py). The scenario keeps the default share, as it keeps its agents
 * (runSimulation.ts): a later run as agents starts from 0.05% as before, and nothing has to remember who set the 10.
 */
export function compartmentalStart(p: SimParams, people: number): number | null {
  if (!isDefaultShare(p) || p.run.calibration) return null;
  return defaultSharePeople(people) > COMPARTMENTAL_START_PEOPLE ? COMPARTMENTAL_START_PEOPLE : null;
}

/** Whether the seeding is the untouched default: the default share (a share of exactly that cannot be told from it). */
export function isDefaultShare(p: SimParams): boolean {
  return p.disease.seed.mode === "fraction" && p.disease.seed.value === defaultOf<number>("disease.seed.value");
}

/** The default share of this many people, in whole people. */
export function defaultSharePeople(people: number): number {
  return Math.round(defaultOf<number>("disease.seed.value") * people);
}

/**
 * The people the scenario's next run starts with in place of the default share, or null when it starts as configured: the one
 * rule for configure_simulation, fetch_demographics and run_simulation (review, 2026-12-15: each had its own conditions, and
 * the data step said nothing). A compartmental run only, and only where the people are exact: a run of the population itself
 * or, with no population, of the agents as people; not one scaled because the people are more than the schema counts, and
 * not one with more agents than people.
 */
export function compartmentalDefaultStart(p: SimParams, population: number | null): number | null {
  const people = population ?? p.run.n_agents;
  const popScale = popScaleFor(population, p.run.n_agents);
  if (popScale < 1 || people > MAX_PEOPLE || willRunAsAgents(p, popScale)) return null;
  return compartmentalStart(p, people);
}

/**
 * What a result says, before the run, of a compartmental run that will start from the default number of infected people in
 * place of the default share (compartmentalDefaultStart): for configure_simulation and fetch_demographics, since a
 * population set by the data step is what makes the share too many people.
 */
export function defaultStartView(params: SimParams, population: number | null): { default_start?: { infected_people: number; default_share_would_be: number } } {
  const start = compartmentalDefaultStart(params, population);
  return start === null ? {} : { default_start: { infected_people: start, default_share_would_be: defaultSharePeople(population ?? params.run.n_agents) } };
}

/**
 * Whether two runs' starts differ by the default alone: one from the default share, the other from the people a compartmental
 * run starts with in its place. Such runs differ by their start as well as by whatever else changed between them (review,
 * 2026-12-15: the same baseline as agents starts from 25 times the people in a population of half a million).
 */
export function startsDifferByDefault(a: SimParams, b: SimParams): boolean {
  const few = (p: SimParams) => p.disease.seed.mode === "count" && p.disease.seed.value === COMPARTMENTAL_START_PEOPLE;
  return (isDefaultShare(a) && few(b)) || (few(a) && isDefaultShare(b));
}

/** A count of people as agents: rounded, at least one, at most the run's agents. */
export function seedAgents(people: number, popScale: number, nAgents: number): number {
  return Math.min(nAgents, Math.max(1, Math.round(people / popScale)));
}

/**
 * Owner's test 2026-12-04: a compartmental run can start with a fraction of an agent, so a day-0 count of people that is not a
 * whole number of agents is passed as its exact share of the population; null when the count runs as agents or is exact already.
 * The run-mode rule reads the scenario without its mode (see configure_simulation), so choosing a mode never changes its advice.
 */
export function odeSeedShare(p: SimParams, popScale: number): number | null {
  const seed = p.disease.seed;
  // a scenario that needs agents runs as agents even when a compartmental model was chosen (review, 2026-12-04)
  if (p.run.solver !== "ode" || agentsRequired(p) || seed.mode !== "count" || seed.day !== 0) return null;
  if (Math.round(seedAgents(seed.value, popScale, p.run.n_agents) * popScale) === seed.value) return null;
  const share = seed.value / (p.run.n_agents * popScale);
  return share > 0 && share < 1 ? share : null;
}

/**
 * What a count of initial cases ran as, when that is not the people asked: fewer than one agent, or a rounding to whole agents
 * that moves it by more than a tenth. Null for a share, a compartmental run's exact count, and a count that ran as asked.
 */
export function seedRanAs(p: SimParams, popScale: number): { agents: number; people: number } | null {
  const seed = p.disease.seed;
  if (seed.mode !== "count" || odeSeedShare(p, popScale) !== null) return null;
  const agents = seedAgents(seed.value, popScale, p.run.n_agents);
  const people = Math.round(agents * popScale);
  return seed.value < popScale || Math.abs(people - seed.value) > 0.1 * seed.value ? { agents, people } : null;
}

/** The most agents in a run as agents (params.ts MAX_AGENTS). */
const MAX_AGENTS = 1_000_000;

/** Initial cases that are fewer than one agent stands for, and the ways to run them (owner's test 2026-12-04). */
export type SmallSeed = {
  asked: number;
  /** The people one agent stands for: what the run would start with as agents. */
  one_agent_people: number;
  /** A compartmental model can start with exactly the people asked (the scenario does not need agents). */
  compartmental_exact: boolean;
  /** The agents at which one agent is the people asked, when that fits the schema and the compute cap; otherwise null. */
  agents_for_exact: number | null;
};

/** Null unless the scenario's initial cases are a count below one agent that would run as agents. */
export function smallSeed(p: SimParams, popScale: number, agentsRequired: boolean, maxAgentYears: number): SmallSeed | null {
  const seed = p.disease.seed;
  if (seed.mode !== "count" || seed.value >= popScale) return null;
  // 2026-12-05: a compartmental run is on the whole population, so it starts with exactly the people asked, on any day; and with
  // no mode chosen, a scenario the rule recommends a compartmental model for runs as one
  if (!willRunAsAgents(p, popScale)) return null;
  const needed = Math.ceil((p.run.n_agents * popScale) / seed.value);
  const fits = needed <= MAX_AGENTS && needed * p.run.sim_dur_years * runCount(p) <= maxAgentYears;
  return { asked: seed.value, one_agent_people: Math.round(popScale), compartmental_exact: !agentsRequired, agents_for_exact: fits ? needed : null };
}

/** People treated a day as agents a day: floored so the run treats at most the people asked, and at least one (the schema's capacity is a whole number of at least 1). */
export function capacityAgents(peoplePerDay: number, popScale: number): number {
  return Math.max(1, Math.floor(peoplePerDay / popScale));
}

/** The agent-years a run costs the simulation service (sim/service.py agent_years). */
export function agentYears(p: SimParams): number {
  return p.run.n_agents * p.run.sim_dur_years * runCount(p);
}

/** fit.py MAX_RUNS: the most runs a fit makes before the replicates. */
export const FIT_RUNS = 8;
/** The runs a scenario makes as agents: its replicates, and a fit's searches before them. */
export const runCount = (p: SimParams): number => p.run.n_replicates + (p.run.fit ? FIT_RUNS : 0);

/**
 * The scenario as the run-mode rule reads it (2026-12-05): without its chosen mode, and with its initial infections counted in
 * people. The rule asks whether the outbreak has a real chance of dying out early, which is a question about the cases there
 * are, not about how many agents stand for them: 20 cases among 50 million are 20 chains of infection, though as agents they
 * would be one. (Until now the rule read the run's scale; with a compartmental model as the recommendation that would send a
 * scenario to agents because agents are coarse.) The rule reads n_agents only to turn a seeded share into a count.
 */
export function ruleView(p: SimParams, popScale: number): SimParams {
  return { ...p, run: { ...p.run, solver: null, n_agents: Math.max(1, Math.round(p.run.n_agents * popScale)) } };
}

/** Whether the scenario runs as agents: required, chosen, or, with nothing chosen, recommended. */
export function willRunAsAgents(p: SimParams, popScale: number): boolean {
  return runsAsAgents({ ...ruleView(p, popScale), run: { ...ruleView(p, popScale).run, solver: p.run.solver } });
}

/** What a run costs against the cap: its agent-years as agents, nothing as a compartmental model, which runs once whatever the population (2026-12-05). */
export function runCost(p: SimParams, popScale: number): number {
  return willRunAsAgents(p, popScale) ? agentYears(p) : 0;
}

function revalidated(body: SimParams): SimParams {
  const r = validateParams(body);
  if (!r.ok) throw new Error(`unit conversion produced invalid params: ${r.error}`);
  return r.params;
}

/** The parameters with the three counts in agents, for the simulation service and the solver rule. */
export function toAgentUnits(p: SimParams, popScale: number): SimParams {
  const n = p.run.n_agents;
  const body = structuredClone(p);
  const share = odeSeedShare(p, popScale);
  if (share !== null) body.disease.seed = { ...body.disease.seed, mode: "fraction", value: share };
  else if (body.disease.seed.mode === "count") body.disease.seed.value = seedAgents(body.disease.seed.value, popScale, n);
  // imported cases a day: a rate, so a fraction of an agent a day is an agent every so many days (not rounded)
  body.disease.imports_per_day = p.disease.imports_per_day / popScale;
  body.interventions = body.interventions.map((i) => (i.type === "treatment" && i.capacity !== null ? { ...i, capacity: capacityAgents(i.capacity, popScale) } : i));
  if (body.run.fit && body.run.fit.target === "peak_infections") body.run.fit = { ...body.run.fit, value: seedAgents(body.run.fit.value, popScale, n) };
  // a calibration's counts stay in people: the service fits them on the people they are of (epichat/sim/calibrate.py)
  // and so does a seed count beside them, which the run's own (above) rounds to agents
  if (body.run.calibration) {
    body.run.calibration = { ...body.run.calibration, population: Math.max(1, Math.round(n * popScale)), seed_people: p.disease.seed.mode === "count" ? p.disease.seed.value : null };
  }
  return revalidated(body);
}

/**
 * The service's effective parameters with the three counts back in people. With the configured parameters, a count that converts
 * to the same agents the run used keeps the people the user gave (final review 2-3), so a run does not restate "20 cases" as the
 * thousands one agent stands for, and a later comparison or fit sees the value it was given; a count the service changed comes
 * back as its agents' people.
 */
export function toPeopleUnits(p: SimParams, popScale: number, configured?: SimParams): SimParams {
  const people = (agents: number) => Math.max(1, Math.round(agents * popScale));
  const n = p.run.n_agents;
  const body = structuredClone(p);
  const seed = configured?.disease.seed;
  const fittedSeed = body.run.calibration?.fit_seed === true;      // the run's own share, not the one configured
  if (body.run.calibration) body.run.calibration = { ...body.run.calibration, population: configured?.run.calibration?.population ?? null, seed_people: configured?.run.calibration?.seed_people ?? null };
  // a compartmental run's count went as a share (odeSeedShare): the run started with the people the user gave
  if (configured && seed && !fittedSeed && body.disease.seed.mode === "fraction" && odeSeedShare(configured, popScale) !== null) body.disease.seed = { ...body.disease.seed, mode: "count", value: seed.value };
  else if (body.disease.seed.mode === "count") {
    const agents = body.disease.seed.value;
    body.disease.seed.value = seed?.mode === "count" && seedAgents(seed.value, popScale, n) === agents ? seed.value : people(agents);
  }
  // the imported cases a day are not rounded on the way in, and the service does not change them: the people the user gave
  body.disease.imports_per_day = configured?.disease.imports_per_day ?? body.disease.imports_per_day * popScale;
  body.interventions = body.interventions.map((i, k) => {
    if (i.type !== "treatment" || i.capacity === null) return i;
    const given = configured?.interventions[k];
    const kept = given?.type === "treatment" && given.capacity !== null && capacityAgents(given.capacity, popScale) === i.capacity ? given.capacity : null;
    return { ...i, capacity: kept ?? people(i.capacity) };
  });
  const fit = configured?.run.fit;
  if (body.run.fit && body.run.fit.target === "peak_infections") {
    const agents = body.run.fit.value;
    body.run.fit = { ...body.run.fit, value: fit?.target === "peak_infections" && seedAgents(fit.value, popScale, n) === agents ? fit.value : people(agents) };
  }
  return revalidated(body);
}

/**
 * A diagnostic lever's patch with its seed count, capacities and peak-fit value in people. A seed value is a count only when the
 * patch's own seed mode, or the run's (`seedMode`) when the patch has none, is "count"; a share stays a share.
 */
export function leverToPeople(patch: Record<string, unknown>, popScale: number, seedMode: "fraction" | "count" = "count"): Record<string, unknown> {
  const isCount = (path: string): boolean => {
    if (path.endsWith("seed.value")) return (patch[path.replace(/value$/, "mode")] ?? seedMode) === "count";
    return path.endsWith(".capacity") || path === "run.fit.value";
  };
  return Object.fromEntries(Object.entries(patch).map(([path, value]) => [path, isCount(path) && typeof value === "number" ? Math.round(value * popScale) : value]));
}
