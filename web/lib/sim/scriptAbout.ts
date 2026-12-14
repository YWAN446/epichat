import type { ScriptAbout, SimStats } from "./client";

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
    // the stored numbers are of the run shown (of a run with replicates, the one whose curve is drawn), in people
    if (HEADLINE.every((key) => typeof stats[key] === "number" && Number.isFinite(stats[key]))) {
      about.shown = { peak_infections: stats.peak_infections, peak_day: stats.peak_day, total_infected: stats.total_infected, total_deaths: stats.total_deaths };
    }
  }
  return about;
}
