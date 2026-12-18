import type { HeadlineId } from "../../../sim/headline";
import { commaInt, fmtValue } from "../../../sim/pyformat";
import { plural } from "../../plural";

// A run's numbers (lib/sim/headline.ts): the tiles on its card in the conversation and in the Runs section, the notes
// under them, and the chart of a fit to reported counts (components/FitChart.tsx, lib/sim/calibration.ts). The report and
// what the assistant reads take the same builders with this English catalogue. "Runs" means three things here: a
// numbered run; the replicates inside one (the glossary's word for a replicate); and the simulations behind a fit's band
// ("95% of 200 runs"), which the other languages write with their word for a simulation, never a replicate.
export const results = {
  /** The name of a run's card in the conversation, for a screen reader. */
  label: "Simulation results",
  /** Before the buttons under the latest run (suggestions.options). */
  tryNext: "Try next",
  /** Each tile's label, and the same for a run that ended before the epidemic did (soFar). */
  tiles: {
    peak_day: { label: "Peak day", soFar: "Peak day so far" },
    peak_infected: { label: "Peak infected", soFar: "Peak infected so far" },
    attack_rate: { label: "Attack rate", soFar: "Attack rate so far" },
    infections_per_person: { label: "Infections per person", soFar: "Infections per person so far" },
    deaths: { label: "Disease deaths", soFar: "Disease deaths so far" },
    peak_hospital: { label: "Peak in hospital", soFar: "Peak in hospital so far" },
    peak_icu: { label: "Peak in intensive care", soFar: "Peak in intensive care so far" },
  } satisfies Record<HeadlineId, { label: string; soFar: string }>,
  /** Under a tile's number: its lowest and highest, each already written (a day, a count, 72.8%). */
  range: (low: string, high: string) => `${low} to ${high}`,
  /** Under a tile of a run as agents with a count of under 20 agents: the people each agent stands for. */
  steps: (people: number) => `in steps of ${fmtValue(people)}`,
  /** Under the tile of the peak in hospital or in intensive care: the day of that peak, bare. */
  onDay: (day: number) => `day ${day}`,
  /** Under the tiles of a run as agents where one agent stands for more than one person. */
  scale: (people: number) => `1 agent = ${fmtValue(people)} people, so counts move in steps of ${fmtValue(people)}.`,
  /** Under the tiles of a run that ended before the epidemic did. */
  unfinished: "The run ended before the epidemic did: these are the numbers so far, not the final ones.",
  /** Under the tiles of a run of several replicates: what its numbers are. */
  replicates: {
    /** A run stored before 7 December 2026, summarised by the mean. */
    mean: (replicates: number) => `Mean of ${commaInt(replicates)} replicates, with the lowest and highest. The chart draws the middle replicate.`,
    median: (replicates: number) => `Median of ${commaInt(replicates)} replicates, with the lowest and highest. The chart draws the middle replicate.`,
    allDiedOut: (replicates: number) => `All ${commaInt(replicates)} replicates died out early: the numbers are their median, with the lowest and highest.`,
    oneTookOff: (died: number, replicates: number) => `${commaInt(died)} of ${commaInt(replicates)} replicates died out early. The numbers and the chart are of the one that took off.`,
    someDiedOut: (died: number, replicates: number, tookOff: number) =>
      `${commaInt(died)} of ${commaInt(replicates)} replicates died out early. The numbers are the median of the ${commaInt(tookOff)} that took off, with the lowest and highest, and the chart draws the middle one of them.`,
  },
  /** A compartmental run fitted to counts: what the ranges of its tiles and its band hold. `level` is 95; `runs` are the simulations behind the band. */
  posterior: {
    /** What the fit varied. */
    of: { r0: "R0", r0AndSeed: "R0 and the initial infections" },
    /** The fitted values every simulation of the band keeps as found. */
    held: {
      start_day: "the fitted start day too",
      death_delay: "the fitted delay of the reported deaths too",
      both: "the fitted start day and delay of the reported deaths too",
    },
    /** Under the tiles. `of` is one of of; `held` one of held; approximate: the fit's sampler had not settled. */
    note: {
      plain: (level: number, runs: number, of: string) =>
        `The ranges and the chart's band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit allows. Every other value is held fixed, so the real uncertainty is wider.`,
      approximate: (level: number, runs: number, of: string) =>
        `The ranges and the chart's band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit allows (approximate: the fit's sampler had not settled). Every other value is held fixed, so the real uncertainty is wider.`,
      held: (level: number, runs: number, of: string, held: string) =>
        `The ranges and the chart's band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit allows. Every other value is held fixed, ${held}, so the real uncertainty is wider.`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `The ranges and the chart's band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit allows (approximate: the fit's sampler had not settled). Every other value is held fixed, ${held}, so the real uncertainty is wider.`,
    },
    /** The report's note on such a run, after "Run 3: ", the same four ways. */
    brackets: {
      plain: (level: number, runs: number, of: string) =>
        `the brackets and the shaded band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit to the counts allows, every other value held fixed, so the real uncertainty is wider`,
      approximate: (level: number, runs: number, of: string) =>
        `the brackets and the shaded band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit to the counts allows (approximate: the fit's sampler had not settled), every other value held fixed, so the real uncertainty is wider`,
      held: (level: number, runs: number, of: string, held: string) =>
        `the brackets and the shaded band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit to the counts allows, every other value held fixed (${held}), so the real uncertainty is wider`,
      approximateHeld: (level: number, runs: number, of: string, held: string) =>
        `the brackets and the shaded band hold ${commaInt(level)}% of ${commaInt(runs)} runs at values of ${of} the fit to the counts allows (approximate: the fit's sampler had not settled), every other value held fixed (${held}), so the real uncertainty is wider`,
    },
  },
  /** The chart of a fit to reported counts and what was fitted. */
  fit: {
    series: { cases: "Reported cases", deaths: "Reported deaths" },
    /** The legend beside the dots: a series (series) per period (parameters.periods, the singular). */
    perPeriod: (series: string, period: string) => `${series} per ${period}`,
    /** The chart's name, for a screen reader. */
    figure: (series: string, period: string) => `${series} per ${period} and the fitted model`,
    model: "Fitted model",
    band: "95% range of the fitted curve (single counts scatter more widely)",
    /** What was fitted (text or textAlso) as a sentence of its own under the chart. */
    sentence: (summary: string) => `${summary}.`,
    r0: (r0: number) => `R₀ ${fmtValue(r0)}`,
    r0Interval: (r0: number, low: number, high: number) => `R₀ ${fmtValue(r0)} (95% interval ${fmtValue(low)} to ${fmtValue(high)})`,
    /** `r0` is r0 or r0Interval; `period` the counts' period (parameters.periods, after a number); `series` one of parameters.calibration.series. */
    text: (r0: string, counts: number, period: string, series: string) => `${r0} fitted to ${commaInt(counts)} ${period} of ${series}`,
    /** The same with the other values fitted, each one of also, joined by the language's "and". */
    textAlso: (r0: string, counts: number, period: string, series: string, also: string[]) => `${r0} fitted to ${commaInt(counts)} ${period} of ${series}, with ${also.join(" and ")} fitted too`,
    also: {
      /** `share` is a percentage, already written (quantities.units.percentage). */
      reportingRate: (share: string) => `reporting rate ${share}`,
      seed: (share: string) => `${share} infected on day 0`,
      start: (day: number) => `counts starting on day ${day}`,
      deathDelay: (days: number) => `a death reported on average ${fmtValue(days)} ${plural("en", days, { one: "day", other: "days" })} after the infectious period`,
    },
  },
};
