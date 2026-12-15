/**
 * How a scenario runs: as agents or as a compartmental model (docs/superpowers/specs/2026-11-20-run-mode-choice-design.md).
 * The exact mirror of epichat/params/solver.py, texts included: the parity fixture compares the two on every case.
 */
import { approxR0, LATENT_MODELS, neverInfected, r0Reduced, rStart as rAtStart, simDays, WANING_MODELS, type SimParams } from "./params";
import { pyRound } from "./pyformat";

export const REQUIRED_CODES = ["hybrid_network", "lasting_contacts", "poisson_contacts", "treatment_delay", "isolation_delay"] as const;
export const AGENT_CODES = ["waning", "births", "temporary_measure", "early_dieout", "replicates"] as const;
/** The reasons that make agents the recommendation (2026-12-05); for the others a compartmental model stays recommended and agents are offered. */
export const RECOMMEND_AGENTS_CODES: readonly string[] = ["early_dieout", "replicates"];
const EARLY_DIEOUT_CHANCE = 0.05;
const BIRTHS_FACTOR = 3.0;
const WANING_FACTOR = 2.5;

export type SolverReason = { code: string; text: string };
export type SolverAdvice = { recommended: "abm" | "ode"; required: boolean; reasons: SolverReason[] };

const TEXTS: Record<string, string> = {
  hybrid_network: "The hybrid network puts people in households, schools and workplaces, which only agents can represent.",
  lasting_contacts: "Contacts last for days, so who meets whom has to be followed person by person.",
  poisson_contacts: "The number of contacts varies from person to person, which only agents can represent.",
  treatment_delay: "The treatment starts some days after each person becomes infectious, which needs each person's own clock.",
  isolation_delay: "The isolation starts some days after each person becomes infectious, which needs each person's own clock.",
  waning: "Immunity wanes within the run, so infections fall low between waves: agents can die out there, while a compartmental model always comes back.",
  births: "Births bring back enough susceptible people within the run for infections to return: agents can die out first, while a compartmental model always comes back.",
  temporary_measure: "A temporary measure holds R below 1 for a while: agents can end the outbreak, while a compartmental model always rebounds when the measure ends.",
  replicates: "Several replicates are asked for, and only agents vary from run to run.",
  dated_measure: "A measure starts or ends on a set day. At their one-day step agents run behind a compartmental model (several days without a latent period, about a day with one), so the measure meets a different stage of the epidemic in each mode and the two can differ, by several points without a latent period: compare scenarios within one mode.",
  case_measure: "A treatment or an isolation reaches people while they are infectious. With a latent period, agents at their one-day step are first offered it a day later than in a compartmental model, so the two modes can differ by a few points of people infected, more when the measure brings the spread close to the point where it stops: compare scenarios within one mode.",
  same_answer: "Nothing here depends on chance, so both give the same final size (at their one-day step agents peak several days later without a latent period, about a day later with one): a compartmental model gives the epidemic as its exact average curve, agents as individual people.",
};

function requiredCodes(p: SimParams): string[] {
  const n = p.network;
  const fired: Record<string, boolean> = {
    hybrid_network: n.network_type === "hybrid",
    lasting_contacts: n.network_type === "random" && n.contact_duration_days > 0,
    poisson_contacts: n.network_type === "random" && n.contacts_dist === "poisson",
    treatment_delay: p.interventions.some((i) => i.type === "treatment" && i.delay_days > 0),
    isolation_delay: p.interventions.some((i) => i.type === "isolation" && i.delay_days > 0),
  };
  return REQUIRED_CODES.filter((code) => fired[code]);
}

/** The scenario needs agents: the service runs it as agents whatever mode is chosen. */
export function agentsRequired(p: SimParams): boolean {
  return requiredCodes(p).length > 0;
}

/** The root below 1 of s = exp(-R0 (1 - s)), 1 when R0 <= 1; with an infectious period that varies, of s = E[exp(-R0 (1 - s) T / mean)]: the same loop as the Python. */
export function escapeRoot(r0: number, period: SimParams["disease"]["dur_inf"] | null = null): number {
  if (r0 <= 1) return 1.0;
  let s = 0.0;
  for (let k = 0; k < 10_000; k++) {
    const next = period === null ? Math.exp(-r0 * (1.0 - s)) : neverInfected(period, (r0 * (1.0 - s)) / period.mean_days);
    if (Math.abs(next - s) < 1e-12) return next;
    s = next;
  }
  return s;
}

/** solver.py varying_period: the infectious period when it varies; null for a constant one and for a library disease. */
function varyingPeriod(p: SimParams): SimParams["disease"]["dur_inf"] | null {
  const dur = p.disease.dur_inf;
  return p.disease.library !== null || dur.dist === "constant" || !dur.sd_days ? null : dur;
}

const DATED_TYPES = ["contact_reduction", "transmission_reduction", "vaccine", "testing", "treatment", "isolation", "behavior_response"];
/** A measure that starts after day 0 or ends on a day within the run (not protection given on day 0 alone). */
function dated(i: SimParams["interventions"][number], runDays: number): boolean {
  if (!DATED_TYPES.includes(i.type)) return false;
  const start = i.start_day ?? 0;
  const end = i.end_day ?? null;
  return start > 0 || (end !== null && start < end && end < runDays);
}

/** solver.py reaches_cases_late: a treatment or an isolation in a model with a latent period, where agents are first offered it a day later than the compartmental run. */
function reachesCasesLate(p: SimParams): boolean {
  return p.disease.library === null && LATENT_MODELS.includes(p.disease.model) && p.interventions.some((i) => i.type === "treatment" || i.type === "isolation");
}

/** solver.py DIEOUT_CODES: the reasons that are about the infection dying out. */
const DIEOUT_CODES = ["waning", "births", "temporary_measure", "early_dieout"];

/** The chance that every seed's chain dies out: s ** n for a count, exp(-n (1 - s)) for a fraction drawn per agent. */
function dieoutChance(p: SimParams, rStart: number, seeds: number): number {
  const s = escapeRoot(rStart, varyingPeriod(p));
  return p.disease.seed.mode === "count" ? s ** seeds : Math.exp(-seeds * (1.0 - s));
}

function agentReasons(p: SimParams): SolverReason[] {
  const R0 = approxR0(p);
  const d = p.disease;
  const runDays = simDays(p.run.sim_dur_years);
  const rStart = rAtStart(p);
  const out: string[] = [];
  const own = d.library === null;          // a library disease has its own states and durations: the model and dur_* here are not its
  if (own && R0 > 1 && WANING_MODELS.includes(d.model) && d.dur_immune !== null && runDays > WANING_FACTOR * d.dur_immune.mean_days) out.push("waning");
  const g = p.demographics;
  if (R0 > 1 && g.use_demographics && p.run.sim_dur_years > 1 && p.run.sim_dur_years > (BIRTHS_FACTOR * (1 / R0 - escapeRoot(R0))) / (g.birth_rate / 1000)) out.push("births");
  if (own && p.interventions.some((i) => (i.type === "contact_reduction" || i.type === "transmission_reduction") && i.layer === "all" && i.end_day !== null && i.end_day < runDays
    && i.end_day - i.start_day >= d.dur_inf.mean_days && rStart > 1 && (r0Reduced(p, i.scale) * rStart) / R0 < 1)) out.push("temporary_measure");
  const seeds = d.seed.mode === "count" ? d.seed.value : d.seed.value * p.run.n_agents;
  const chance = dieoutChance(p, rStart, seeds);
  // not asked of a calibration that fits the start day (solver.py agent_reasons): the counts are of an outbreak that took off,
  // and the fitted day places them on the compartmental curve from the seed
  if (rStart > 1 && chance >= EARLY_DIEOUT_CHANCE && p.run.calibration?.fit_start !== true) out.push("early_dieout");
  // with cases from outside every day an infection that dies out is brought back, as agents too (solver.py DIEOUT_CODES)
  if (d.imports_per_day > 0) for (const code of DIEOUT_CODES) if (out.includes(code)) out.splice(out.indexOf(code), 1);
  if (p.run.n_replicates > 1) out.push("replicates");
  const texts: Record<string, string> = { ...TEXTS, early_dieout: `With ${pyRound(seeds)} initial infections, about ${pyRound(100 * chance)} in 100 outbreaks die out early by chance, which only agents show.` };
  return out.map((code) => ({ code, text: texts[code] }));
}

/**
 * {recommended, required, reasons}: a compartmental model is recommended (the owner's decision, 2026-12-05, replacing agents for
 * every scenario); agents are required where only they can represent the scenario, and recommended for RECOMMEND_AGENTS_CODES.
 */
export function recommendSolver(p: SimParams): SolverAdvice {
  const required = requiredCodes(p);
  if (required.length > 0) return { recommended: "abm", required: true, reasons: required.map((code) => ({ code, text: TEXTS[code] })) };
  const reasons = agentReasons(p);
  // not reasons for either mode: with a dated measure, or one that reaches cases in a model with a latent period, the two differ, so "the same final size" would be untrue
  const note = p.interventions.some((i) => dated(i, simDays(p.run.sim_dur_years))) ? [{ code: "dated_measure", text: TEXTS.dated_measure }] : [];
  if (reachesCasesLate(p)) note.push({ code: "case_measure", text: TEXTS.case_measure });
  if (reasons.length === 0) return { recommended: "ode", required: false, reasons: note.length > 0 ? note : [{ code: "same_answer", text: TEXTS.same_answer }] };
  return { recommended: reasons.some((r) => RECOMMEND_AGENTS_CODES.includes(r.code)) ? "abm" : "ode", required: false, reasons: [...reasons, ...note] };
}

/** Agents when the scenario needs them, when they were chosen, or, with nothing chosen, when the rule recommends them (epichat/params/solver.py runs_as_agents). Reads the scenario in agent units. */
export function runsAsAgents(p: SimParams): boolean {
  return agentsRequired(p) || p.run.solver === "abm" || (p.run.solver === null && recommendSolver(p).recommended === "abm");
}
