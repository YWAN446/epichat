import type { ScriptAbout, SimStats } from "./client";
import { coerceParams, type SimParams } from "./params";
import { toAgentUnits } from "./units";

const HEADLINE = ["peak_infections", "peak_day", "total_infected", "total_deaths"] as const;

/** The columns of a stored run the header is written from. */
export type ScriptRow = { created_at: string; stats: SimStats | null; pop_scale: number | string | null };

/** What the script's header says of the run: its number, its date, its scale, the version that ran it and the numbers shown for it. */
export function aboutRun(row: ScriptRow, runNumber: number | null): ScriptAbout {
  const about: ScriptAbout = {};
  if (runNumber !== null) about.run = runNumber;
  const made = String(row.created_at ?? "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(made)) about.made = made;
  const scale = Number(row.pop_scale ?? 1);
  if (Number.isFinite(scale) && scale >= 1) about.pop_scale = scale;
  const stats = row.stats;
  if (stats) {
    if (typeof stats.starsim_version === "string" && /^[0-9A-Za-z.+-]{1,40}$/.test(stats.starsim_version)) about.starsim_version = stats.starsim_version;
    if (typeof stats.rand_seed === "number" && Number.isInteger(stats.rand_seed) && stats.rand_seed >= 0) about.seed = stats.rand_seed;
    if (typeof stats.model_code === "string" && /^[0-9a-f]{6,40}$/.test(stats.model_code)) about.code = stats.model_code;
    // the stored numbers are of the run shown (of a run with replicates, the one whose curve is drawn), in people
    if (HEADLINE.every((key) => typeof stats[key] === "number" && Number.isFinite(stats[key]) && stats[key] >= 0)) {
      about.shown = { peak_infections: stats.peak_infections, peak_day: stats.peak_day, total_infected: stats.total_infected, total_deaths: stats.total_deaths };
    }
  }
  return about;
}

/**
 * A stored run's parameters as the simulation service ran them, for its Starsim script; null when they can no longer be read.
 * A run is stored with its seed count and its treatment's capacity in people (lib/tools/runSimulation.ts inPeople), while the
 * service, and so the script, counts in simulated people: written from the stored values, 1,000 initial cases among 2,000,000
 * people on 10,000 agents became 1,000 infected agents, a tenth of them, where the run had 5 (review, 2026-12-14).
 * toAgentUnits is the conversion the run itself went through. A run stored before its mode was (run.solver null) ran in the
 * mode its stats name.
 */
export function scriptParams(stored: unknown, popScale: number, solver?: "ode" | "abm"): SimParams | null {
  const params = coerceParams(stored);
  if (!params) return null;
  const pinned = params.run.solver === null && solver ? { ...params, run: { ...params.run, solver } } : params;
  try {
    return toAgentUnits(pinned, Number.isFinite(popScale) && popScale > 0 ? popScale : 1);
  } catch {
    return null;
  }
}
