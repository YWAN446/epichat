import { z } from "zod";
import type { PreviousRun } from "@/lib/db/runs";
import { runViews } from "@/lib/client/chart";
import { CHART_VIEWS } from "@/lib/enums";
import { en } from "@/lib/i18n/catalogue/en";
import type { SimResult, SimSuccess } from "@/lib/sim/client";
import { MAX_PEOPLE, simDays, type SimParams } from "@/lib/sim/params";
import { changedPaths } from "@/lib/sim/paths";
import { defaultOf } from "@/lib/sim/registry";
import { pyRound } from "@/lib/sim/pyformat";
import { agentsRequired, recommendSolver } from "@/lib/sim/solver";
import { COMPARTMENTAL_START_PEOPLE, capacityAgents, compartmentalDefaultStart, defaultSharePeople, isDefaultShare, leverToPeople, startsDifferByDefault, odeSeedShare, popScaleFor, ruleView, scalingPopulation, seedAgents, smallSeed, toAgentUnits, toPeopleUnits, willRunAsAgents, type SmallSeed } from "@/lib/sim/units";
import { calibrationTold } from "@/lib/sim/calibration";
import { headlineStats, middle, summarizeReplicates } from "@/lib/sim/headline";
import { commaInt, fmtValue } from "@/lib/sim/pyformat";
import { mergeBands } from "@/lib/sim/bands";
import { calibrationWarnings, errorOutcome, inBoth, notesLanguage, paramWarnings, runNotes, scenarioDisease } from "./shared";
import { scenarioReferences, scenarioSources } from "./sources";
import type { RunCompare, RunPayload, ToolDeps, ToolOutcome } from "./types";

const REPLICATE_STATS_SHOWN = 10;

export const RunSimulationInput = z.strictObject({
  /** The user chose to keep agents although the initial cases are fewer than one agent stands for. */
  accept_one_agent_seed: z.boolean().nullish(),
});

/** What run_simulation answers instead of running, until the user has chosen how to run initial cases below one agent. */
export const SMALL_SEED_ASK =
  "Not run. The initial cases are fewer than one agent stands for, so a run as agents would start with one agent (one_agent_people people), not the cases asked. Ask the user which they want, offering as suggested replies only the ways small_seed allows: a compartmental model that starts with exactly the cases asked (compartmental_exact), more agents so that one agent is the cases asked (agents_for_exact, when not null), or keeping agents and starting with one agent. Run only after they choose: for the last, call run_simulation with accept_one_agent_seed true.";
/** What the activity log shows for it, in English (t.notes.heldForChoice in the page's language). */
export const SMALL_SEED_HELD = en.notes.heldForChoice;

/** The small seed that holds a run_simulation call back until the user has chosen, or null when the call runs. */
export function seedHold(scenario: ToolDeps["scenario"], input: unknown, maxAgentYears: number): SmallSeed | null {
  if (!scenario.params || (input as RunSimulationArgs | null)?.accept_one_agent_seed === true) return null;
  if (scenario.params.run.calibration?.fit_seed) return null;      // the calibration is about to replace the seed
  const popScale = popScaleFor(scalingPopulation(scenario), scenario.params.run.n_agents);
  return smallSeed(scenario.params, popScale, agentsRequired(scenario.params), maxAgentYears);
}
export type RunSimulationArgs = z.infer<typeof RunSimulationInput>;

type Obj = Record<string, unknown>;
/** sim/main.py caps the request's disease name; a longer one would fail every run. */
const DISEASE_NAME_MAX = 80;

/**
 * Spec 11: what changed since the previous run, by path, and the difference in the headline numbers at today's population.
 * Round-1 spec 2: the previous run's counts are taken as shares of its own agents and multiplied by today's population, so
 * neither a change of n_agents nor a population fetched between the runs shows up as millions of extra infections.
 */
/** A compartmental run, whose run.n_agents is the population it ran on (2026-12-05). */
const wholeRun = (p: SimParams): boolean => p.run.solver === "ode" && !agentsRequired(p);

export function compareRuns(previous: PreviousRun, result: SimSuccess, popScale: number): RunCompare {
  const prevN = previous.statsAgents.n_agents || previous.effectiveParams.run.n_agents;
  const curN = result.stats_agents.n_agents || result.effective_params.run.n_agents;
  // owner's test 2026-12-04: a run with replicates is compared by its means; a stored summary is in people at that run's scale
  const then = previous.stats?.replicate_summary;
  const prevAgents = (key: keyof RunCompare["stats_delta"]) => (then ? (key === "peak_day" ? middle(then.peak_day) : middle(then[key]) / (previous.popScale || 1)) : previous.statsAgents[key]);
  const before = (key: keyof RunCompare["stats_delta"]) => (key === "peak_day" ? prevAgents(key) : Math.round((prevAgents(key) * popScale * curN) / prevN));
  const now = headlineStats(result.stats);
  const delta = (key: keyof RunCompare["stats_delta"]) => now[key] - before(key);
  return {
    previous_run_id: previous.id,
    // a compartmental run's size is the population, not a setting: not a change between runs of different modes
    changed: changedPaths(previous.effectiveParams as unknown as Obj, result.effective_params as unknown as Obj).filter((c) => c.path !== "run.n_agents" || (!wholeRun(previous.effectiveParams) && !wholeRun(result.effective_params))),
    stats_delta: { peak_infections: delta("peak_infections"), peak_day: delta("peak_day"), total_infected: delta("total_infected"), total_deaths: delta("total_deaths") },
    pop_scale: { from: pyRound(previous.popScale, 2), to: pyRound(popScale, 2) },
    // a run stored before 2026-12-07 counted the infectious only at its peak: its peak and peak day are not this run's kind
    ...(previous.stats?.peak_infectious === undefined ? { peak_not_comparable: true as const } : {}),
    // an earlier run with replicates gave their mean over all of them; this one gives the median of those that took off
    ...(then && then.peak_day.median === undefined && result.stats.replicate_summary ? { replicates_not_comparable: true as const } : {}),
    ...(previous.stats?.starsim_version && result.starsim_version && previous.stats.starsim_version !== result.starsim_version
      ? { starsim_changed: { from: previous.stats.starsim_version, to: result.starsim_version } } : {}),
    // test run of 2026-12-11: a treatment with a delay ran as agents against a compartmental baseline, so the difference mixed
    // the measure with the mode
    ...(previous.stats?.solver && result.stats.solver && previous.stats.solver !== result.stats.solver
      ? { mode_changed: { from: previous.stats.solver, to: result.stats.solver } } : {}),
    ...(then?.died_out !== undefined && result.stats.replicate_summary?.died_out !== undefined
      ? { died_out: { from: `${then.died_out} of ${then.n}`, to: `${result.stats.replicate_summary.died_out} of ${result.stats.replicate_summary.n}` } } : {}),
  };
}

/** Round-1 spec 3: the service answers in agents; its effective parameters and its levers' seeds, capacities and peak fits come back in people. */
function inPeople(result: SimResult, popScale: number, configured: SimParams): SimResult {
  if (!result.ok) return result;
  let effective = result.effective_params;
  try {
    effective = toPeopleUnits(result.effective_params, popScale, configured);
  } catch (error) {
    console.error("effective params kept in agents", error);
  }
  const mode = result.effective_params.disease.seed.mode;
  const diagnostics = result.diagnostics?.map((d) => ({ ...d, levers: d.levers.map((l) => ({ ...l, patch: leverToPeople(l.patch, popScale, mode), current: leverToPeople(l.current, popScale, mode) })) }));
  // round-1 spec 5: the replicate bands are stored with the series the chart reads
  const series = mergeBands(result.series, result.replicates?.bands);
  // final review 1: a peak-size fit reports the people asked for and the people reached, not agents
  const fit = result.stats.fit;
  const fitted = fit && fit.target === "peak_infections"
    ? { ...result.stats, fit: { ...fit, wanted: configured.run.fit?.value ?? Math.round(fit.wanted * popScale), achieved: Math.round(fit.achieved * popScale) } }
    : result.stats;
  // owner's test 2026-12-04: the headline numbers of a run with replicates are their means, kept with the stats
  const summary = summarizeReplicates(result.replicates?.stats, result.population);
  // review 2026-12-04: a compartmental run's exact seed is a fraction of an agent, which the service counts as 0 seeds
  const exact = odeSeedShare(configured, popScale) !== null ? { seeds_day0: configured.disease.seed.value, seeds: configured.disease.seed.value } : {};
  const stats = { ...fitted, ...exact, ...(summary ? { replicate_summary: summary } : {}) };
  return { ...result, stats, series, effective_params: effective, ...(diagnostics ? { diagnostics } : {}) };
}

/** Said with a compartmental run that started from the default number of people in place of the default share. */
export function defaultStartNote(people: number, population: number, day = 0): string {
  const first = day > 0 ? `has its first ${commaInt(people)} infected people on day ${day}` : `starts with ${commaInt(people)} infected people`;
  return `The run ${first}, the default for a compartmental run, in place of the default share (${DEFAULT_SHARE_PCT}% of the population, ${commaInt(defaultSharePeople(population))} people), which is sized for a run as agents. A number or a share of initial cases replaces it.`;
}

const DEFAULT_SHARE_PCT = pyRound(defaultOf<number>("disease.seed.value") * 100, 4);

/**
 * Said with a run whose start differs from the previous run's by the default alone (units.ts startsDifferByDefault): `ran` is
 * what this run ran with, `people` the people it stands for. Null when the two started alike or the user set the seeding.
 */
export function startChangedNote(previous: PreviousRun | null, ran: SimParams, people: number): string | null {
  if (!previous || !startsDifferByDefault(previous.effectiveParams, ran)) return null;
  const tail = "Part of the difference between the two runs is the start. A number of initial cases gives both the same start.";
  if (isDefaultShare(ran)) {
    return `This run starts with the default share, ${DEFAULT_SHARE_PCT}% of the population (about ${commaInt(defaultSharePeople(people))} infected people); the previous run, a compartmental one, started with ${COMPARTMENTAL_START_PEOPLE}. ${tail}`;
  }
  const before = defaultSharePeople(previous.effectiveParams.run.n_agents * (previous.popScale || 1));
  return `The previous run started with the default share, ${DEFAULT_SHARE_PCT}% of the population (about ${commaInt(before)} infected people); this one starts with ${COMPARTMENTAL_START_PEOPLE}. ${tail}`;
}

/** Imported cases over the run above this share of the population are said with the run. */
export const IMPORTS_SHARE_NOTED = 0.01;

/** What a count in people became at this run's scale, when that is not what was asked (round-1 spec 3). */
export function countNotes(params: SimParams, popScale: number): string[] {
  const notes: string[] = [];
  const seed = params.disease.seed;
  if (odeSeedShare(params, popScale) !== null) {
    // a compartmental run starts with exactly the people asked
  } else if (seed.mode === "count" && seed.value < popScale) {
    notes.push(`${commaInt(seed.value)} initial cases is less than one agent at this run size; the run seeds 1 agent, about ${commaInt(Math.round(popScale))} people. More agents give a smaller seed.`);
  } else if (seed.mode === "count") {
    // final review: a count that rounding moves by more than a tenth is said too
    const agents = seedAgents(seed.value, popScale, params.run.n_agents);
    const people = Math.round(agents * popScale);
    if (Math.abs(people - seed.value) > 0.1 * seed.value) {
      notes.push(`${commaInt(seed.value)} initial cases runs as ${commaInt(agents)} ${agents === 1 ? "agent" : "agents"}, about ${commaInt(people)} people at this run size. More agents give a closer count.`);
    }
  }
  // imported cases (review, 2026-12-15): as agents below one agent a day they arrive an agent at a time; and each is a susceptible
  // person of the population turned infectious, so many of them over the run are a visible part of the people infected
  const imports = params.disease.imports_per_day;
  if (imports > 0) {
    const people = params.run.n_agents * popScale;
    const over = imports * simDays(params.run.sim_dur_years);
    if (popScale > 1 && imports < popScale && willRunAsAgents(params, popScale)) {
      notes.push(`${fmtValue(imports)} imported ${imports === 1 ? "case" : "cases"} a day is less than one agent a day at this run size; the run brings in 1 agent, about ${commaInt(Math.round(popScale))} people, every ${commaInt(Math.round(popScale / imports))} days.`);
    }
    if (over > IMPORTS_SHARE_NOTED * people) {
      notes.push(`The imported cases add up to about ${commaInt(Math.round(Math.min(over, people)))} people over the run, ${fmtValue(pyRound(Math.min(100, (100 * over) / people), 1))}% of the population. Each one is a susceptible person of the population turned infectious, so at this number they are a visible part of the people infected.`);
    }
  }
  for (const i of params.interventions) {
    if (i.type !== "treatment" || i.capacity === null) continue;
    const agents = capacityAgents(i.capacity, popScale);
    const people = commaInt(Math.round(agents * popScale));
    if (i.capacity < popScale) notes.push(`Treatment capacity ${commaInt(i.capacity)} people a day is below one agent a day at this run size; it runs as 1 agent a day, about ${people} people a day.`);
    else if (Math.round(agents * popScale) !== i.capacity) notes.push(`Treatment capacity ${commaInt(i.capacity)} people a day runs as ${commaInt(agents)} ${agents === 1 ? "agent" : "agents"} a day, about ${people} people a day.`);
  }
  return notes;
}

/** Ported from epichat/agent.py run_simulation; the executor is the simulation service, which also answers the diagnostics of spec 10. */
export async function runSimulation(input: RunSimulationArgs, deps: ToolDeps): Promise<ToolOutcome> {
  const scenario = deps.scenario;
  if (!scenario.params) return errorOutcome("Call configure_simulation first to establish the simulation before running.");
  // The first run records its mode (spec 2026-11-20): running with the recommendation on screen accepts it, so a later change never
  // switches the mode silently
  // round-1 spec 3: the people the scenario holds are agents for the service and the solver rule
  const popScale = popScaleFor(scalingPopulation(scenario), scenario.params.run.n_agents);
  // owner's test 2026-12-04: initial cases below one agent are the user's call before anything runs
  const small = seedHold(scenario, input, deps.limits.maxAgentYears);
  if (small) return { content: JSON.stringify({ not_run: true, small_seed: small, instruction: SMALL_SEED_ASK }), payload: { kind: "tool_error", message: deps.texts.notes.heldForChoice, ...notesLanguage(deps) } };
  if (scenario.params.run.solver === null) scenario.params = { ...scenario.params, run: { ...scenario.params.run, solver: recommendSolver(ruleView(scenario.params, popScale)).recommended } };
  // The owner's decision of 2026-12-05: a compartmental run uses the real population itself. It is sent the population as its
  // size and its counts in people, so nothing is rounded to agents and nothing is scaled back; the scenario keeps its agents for
  // a later run as agents. From here on `params` and `scale` are the run's.
  const population = scalingPopulation(scenario);
  const whole = population !== null && popScale > 1 && population <= MAX_PEOPLE && !willRunAsAgents(scenario.params, popScale);
  const sized = whole ? { ...scenario.params, run: { ...scenario.params.run, n_agents: population } } : scenario.params;
  const scale = whole ? 1 : popScale;
  // The owner's decision of 2026-12-15: a compartmental run with the default seeding starts from 10 people, not from 0.05% of a
  // real population (units.ts compartmentalStart). Like the size above it is the run's: the scenario keeps the default share.
  const startPeople = compartmentalDefaultStart(scenario.params, population);
  const params = startPeople === null ? sized : { ...sized, disease: { ...sized.disease, seed: { ...sized.disease.seed, mode: "count" as const, value: startPeople } } };
  const disease = scenarioDisease(scenario, deps)?.slice(0, DISEASE_NAME_MAX) ?? null;
  // Read before this run is inserted, so it is never its own previous run; the first run has none to read.
  const previous = scenario.hasRun ? await deps.previousRun() : null;
  const result = inPeople(await deps.sim.simulate(toAgentUnits(params, scale), scale, deps.contextText, disease), scale, params);
  // what the counts and the calibration's settings call for is said with the run too: the population can be fetched after the
  // last configure call. The assistant reads the warnings in English, and the run is stored with them (the row has no language,
  // and the report and the Researcher view read it in English); the payload, which the run's card reads, has the person's.
  const counted = scenario.params;
  const { told: warnings, shown } = inBoth(deps, (t) => [...paramWarnings(t, scenario, params, deps), ...runNotes(t, params), ...calibrationWarnings(t, counted, population ?? counted.run.n_agents)]);
  const dataSources = [...scenario.dataSources];
  const runId = await deps.onRun({ params, popScale: scale, result, warnings, dataSources });

  if (!result.ok) {
    const detail = result.kind === "timeout" ? `${result.detail} ${whole ? "A shorter duration" : "Fewer agents or a shorter duration"} usually fixes this.` : result.detail;
    let message = `SIMULATION ERROR: ${detail}`;
    if (result.repairs.length > 0) message += `\nRepair log: ${JSON.stringify(result.repairs, null, 1)}`;
    return errorOutcome(message);
  }

  const run_number = runId && deps.runNumber ? await deps.runNumber() : null;
  scenario.hasRun = true;
  scenario.reportCurrent = false; // the report, if any, no longer covers this run
  // Part 2, 7.7: the service moved a lever to the participant's known outcome.
  const notes: Record<string, unknown> = {};
  if (result.stats.fit) {
    // the lever's last segment names the note, except the behaviour response's scale, which is the response (follow-up spec 6)
    const lever = result.stats.fit.lever === "behavior_response.scale" ? "behavior_response" : result.stats.fit.lever.split(".").pop();
    notes[`${lever}_fitted_to_${result.stats.fit.target}`] = result.stats.fit.value;
  }
  if (result.stats.behavior) notes.behavior_response_min_factor = result.stats.behavior.min_factor;          // 5.2: the strongest reduction reached
  const applied = Object.keys(notes).length > 0 ? notes : undefined;
  const agents = result.stats_agents;
  const n = agents.n_agents || params.run.n_agents || 1;
  // Agent counts: the scaled total over the real population is the same ratio.
  const attack_rate_pct = pyRound((agents.total_infected / n) * 100, 1);
  // what the assistant reads: a run with replicates by its means
  const summary = result.stats.replicate_summary;
  const meanAttack = summary ? middle(summary.attack_rate_pct) : attack_rate_pct;
  // where people can be infected again or are born into the run, the total over the starting population is not a share of people
  // a calibration's curves stay in the payload: the assistant reads its numbers and notes
  // (nor does the model's diagram: the assistant chose the model, and the panel draws it; nor the seconds each stage took)
  const { calibration: found, diagram: _diagram, by_age: ages, posterior: spread, timing: _timing, rand_seed: _seed, model_code: _code, ...headline } = headlineStats(result.stats);
  void _diagram; void _timing; void _seed; void _code;      // the seed of the replicate shown and the mark of the model code are for the run's Starsim script; the assistant has replicates.representative
  const told = {
    stats: headline,
    // the age groups are of the one run shown: beside a run of several, whose numbers above are medians, say so
    ...(ages ? (summary ? { by_age_of_the_run_shown: ages } : { by_age: ages }) : {}),
    ...(result.stats.repeat_infections ? { infections_per_person: pyRound(meanAttack / 100, 2) } : { attack_rate_pct: meanAttack }),
    ...(found ? { calibration: calibrationTold(found) } : {}),
    // the range of each headline number over the fit's posterior, with the attack rate of each end over the run's people
    ...(spread ? { posterior: { ...spread, ...(result.population > 0
      ? (result.stats.repeat_infections ? { infections_per_person: spread.total_infected.map((v) => pyRound(v / result.population, 2)) } : { attack_rate_pct: spread.total_infected.map((v) => pyRound((v / result.population) * 100, 1)) })
      : {}) } } : {}),
  };
  const pop_scale = pyRound(scale, 2);
  // (a repair can move a compartmental scenario to agents: the mode that ran decides)
  const run_size = whole && result.stats.solver !== "abm" ? { compartmental: true, population: result.population } : { agents: n, people_per_agent: pop_scale, population: result.population };
  const count_notes = countNotes(params, scale);
  if (startPeople !== null) count_notes.push(defaultStartNote(startPeople, sized.run.n_agents, sized.disease.seed.day));
  // review, 2026-12-15: the run before started differently by the default alone (another mode, or made before the rule)
  const startChanged = startChangedNote(previous, params, params.run.n_agents * scale);
  if (startChanged) count_notes.push(startChanged);
  // no band over a single take-off; a compartmental run fitted to counts has the band of its fit (2026-12-09)
  const band_shown = Object.keys(result.replicates?.bands ?? {}).length > 0 || Boolean(result.stats.posterior);
  // manual testing, 2026-12-09: what the Dashboard draws for this run, so the assistant points to a view the run has
  const chart_views = runViews(en, result.series, result.stats, CHART_VIEWS);
  const sources = dataSources.map((f) => ({ field: f.field, value: f.value, citation: f.citation }));
  // The per-replicate stats travel; the bands went into the series the chart draws (round-1 spec 5). An ODE run has none.
  const replicates = result.replicates ? { n: result.replicates.n, seeds: result.replicates.seeds, representative: result.replicates.representative, stats: result.replicates.stats } : undefined;
  const diagnostics = result.diagnostics ?? [];
  const compare = previous ? compareRuns(previous, result, scale) : null;
  // Follow-up spec 8.4, as reviewed: the panel shows the run's effective values after a run, so a value the run changed from what
  // was configured (a fitted lever, demographics the service filled, a repair) is tagged as the run's, and
  // every other value keeps the source of what was configured.
  const valueTags = scenarioSources(deps.scenario, deps);
  if (deps.scenario.params) {
    for (const change of changedPaths(deps.scenario.params as unknown as Record<string, unknown>, result.effective_params as unknown as Record<string, unknown>)) {
      if (!(whole && change.path === "run.n_agents")) valueTags[change.path] = "run";
    }
  }
  // a chosen reference's note goes with its tag: not for a path the run then changed
  const stillReferenced = Object.entries(scenarioReferences(deps.scenario) ?? {}).filter(([path]) => valueTags[path] === "reference");
  const runReferences = stillReferenced.length > 0 ? Object.fromEntries(stillReferenced) : undefined;
  const payload: RunPayload = {
    kind: "run",
    run_id: runId,
    ...(run_number ? { run_number } : {}),
    stats: result.stats,
    stats_agents: agents,
    attack_rate_pct,
    pop_scale,
    population: result.population,
    effective_params: result.effective_params,
    warnings: shown,
    ...notesLanguage(deps),
    repairs: result.repairs,
    data_sources: dataSources,
    duration_ms: result.duration_ms,
    cold_start: result.cold_start,
    series: result.series,
    diagnostics,
    compare,
    ...(applied ? { applied } : {}),
    ...(replicates ? { replicates } : {}),
    sources: valueTags,
    ...(runReferences ? { references: runReferences } : {}),
  };
  return {
    content: JSON.stringify({
      ...(run_number ? { run_number } : {}), ...told, pop_scale, run_size, count_notes, band_shown, chart_views, effective_params: result.effective_params,
      warnings, repairs: result.repairs, data_sources: sources, diagnostics, compare, ...(applied ? { applied } : {}),
      // above REPLICATE_STATS_SHOWN the assistant reads stats.replicate_summary (means and ranges); each replicate's stats stay in the payload
      ...(replicates ? { replicates: replicates.n > REPLICATE_STATS_SHOWN ? { n: replicates.n, representative: replicates.representative } : replicates } : {}),
    }),
    payload,
  };
}
