import { commaInt } from "../../../sim/pyformat";
import { plural } from "../../plural";

// The report a person downloads (lib/report/compose.ts), in the language of the page it was asked from. So far its results
// section ("Key results"): its tables, notes and figures; the rest is still English. A run is named as the Runs
// section names it (common.run), and a list of runs is joined by list, whole names only; an entry that names several runs
// takes them as a list, so that its verb can agree with how many. Numbers are written one way in every language: a change
// signed with + or −, a share with one decimal as the report has always written it, already written by the caller.

/** "Run 3", "Run 3 and Run 5", "Run 1, Run 3 and Run 5": whole items, the last joined by "and". */
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const days = (n: number) => plural("en", n, { one: "day", other: "days" });

/** The checks of epichat/sim/diagnostics.py of severity "warning" that a report names in a note of their own (warningOn). */
export type WarningCheckId = "early_fadeout" | "instant_peak" | "sub_person_rebound" | "cfr_out_of_range";

export const report = {
  list,
  /** The results section ("Key results"). */
  results: {
    /** The table of each run's numbers. */
    caption: "Results by run",
    columns: {
      run: "Run",
      peakDay: "Peak day",
      peakInfected: "Peak infected",
      attackRate: "Attack rate",
      /** When every run counts people infected more than once. */
      perPerson: "Infections per person",
      /** When some runs do and some do not. */
      someAgain: "Attack rate (infections per person where people can be infected again)",
      deaths: "Disease deaths",
      hospital: "Peak in hospital",
      icu: "Peak in intensive care",
      /** What the measures gave, summed over a run's measures of that kind. */
      delivered: {
        vaccine: "Doses",
        treatment: "Treatments given",
        testing: "Tests",
        cured_testing: "Cured after a positive test",
        isolation: "People isolated",
      },
    },
    /** A cell's number with its lowest and highest (results.range), each already written. */
    withRange: (value: string, range: string) => `${value} (${range})`,
    /** A cell of a run that ended before the epidemic did, whose number is not final. */
    soFar: (value: string) => `${value} so far`,
    /** The table of each run against the baseline. A change is already written, signed: +1,200, −151. */
    difference: {
      caption: (run: string) => `Difference from ${run}`,
      /** The baseline is a run without interventions. */
      captionBare: (run: string) => `Difference from ${run} (no interventions)`,
      columns: { run: "Run", peakDay: "Peak day", peakInfected: "Peak infected", infections: "Infections", deaths: "Disease deaths" },
      sameDay: "same day",
      /** The peak came these days later, or earlier. */
      later: (shift: number) => `+${commaInt(shift)} ${days(shift)}`,
      earlier: (shift: number) => `−${commaInt(shift)} ${days(shift)}`,
      noChange: "no change",
      /** A change of the peak with the share of the baseline's peak it is, signed, with one decimal. */
      share: (change: string, share: string) => `${change} (${share}%)`,
      /** A change of the infections with the attack rate's change in percentage points, signed, with one decimal. */
      points: (change: string, points: string) => `${change} (${points} points of attack rate)`,
    },
    /** A check that fired on a run: `check` is one of report.checks. */
    warningOn: (run: string, check: string) => `Warning on ${run}: ${check}.`,
    endedEarly: (runs: string[]) => `${list(runs)} ended before the epidemic did: the numbers marked "so far" are not final.`,
    /** Runs stored before the date (7 December 2026, written as the language writes a date) beside later ones. */
    olderRuns: (runs: string[], date: string) => `${list(runs)}: the peak and the curve count the infectious only (runs before ${date}); the other runs count everyone infected, the exposed included.`,
    /** A compartmental run fitted to counts: `brackets` is results.posterior.brackets. */
    posterior: (run: string, brackets: string) => `${run}: ${brackets}.`,
    medians: (runs: string[]) => `${list(runs)}: each number is the median over the run's replicates that took off, with the lowest and highest in brackets. The figure draws the middle replicate.`,
    /** The same, with the runs (means) stored before the date, whose numbers are the mean over all their replicates. */
    mediansAndMeans: (runs: string[], means: string[], date: string) =>
      `${list(runs)}: each number is the median over the run's replicates that took off (the mean over all of them for ${list(means)}, stored before ${date}), with the lowest and highest in brackets. The figure draws the middle replicate.`,
    diedOut: (run: string, died: number, replicates: number) => `${run}: ${commaInt(died)} of ${commaInt(replicates)} replicates died out early and are left out of its numbers and its curve.`,
    /** Every replicate of the run died out: the count is written twice, "5 of 5". */
    allDiedOut: (run: string, replicates: number) => `${run}: ${commaInt(replicates)} of ${commaInt(replicates)} replicates died out early.`,
    noCurve: (run: string) => `${run}'s curve is not available.`,
    /** The horizontal axis of every figure. */
    day: "Day",
    /** The figure of people infected, every run: its caption alone; the same as the first of several sentences; before the measures shaded alone (shaded). */
    infected: {
      alone: "People infected over time, every run",
      first: "People infected over time, every run.",
      withShaded: (shaded: string) => `People infected over time, every run ${shaded}`,
      axis: "People infected",
    },
    /** The sentences on the figure's shaded bands, after its caption. */
    band: {
      /** Every banded run's band is of its replicates; `whose` are ofRun, ofRunTookOff or ofRunUncounted. */
      replicates: (whose: string[]) => `The shaded band is the 10th to 90th percentile of ${list(whose)}.`,
      /** The same, beside runs fitted to counts: the runs whose band is of their replicates. */
      replicatesOf: (runs: string[], whose: string[]) => `The shaded band of ${list(runs)} is the 10th to 90th percentile of ${list(whose)}.`,
      ofRun: (run: string, replicates: number) => `${run}'s ${commaInt(replicates)} replicates`,
      ofRunTookOff: (run: string, replicates: number) => `${run}'s ${commaInt(replicates)} replicates that took off`,
      ofRunUncounted: (run: string) => `${run}'s replicates`,
      /** A compartmental run fitted to counts: its band is what the fit leaves open, over `runs` simulations. */
      fit: (run: string, runs: number) => `The shaded band of ${run} holds 95% of the curves at values the fit to the counts allows (${commaInt(runs)} runs), every other value held fixed.`,
      fitUncounted: (run: string) => `The shaded band of ${run} holds 95% of the curves at values the fit to the counts allows, every other value held fixed.`,
      fits: (runs: string[]) => `The shaded band of ${list(runs)} holds 95% of each run's curves at values the fit to the counts allows, every other value held fixed.`,
    },
    cumulative: {
      caption: "Cumulative infections by run. Between two runs of the same population and model, the gap between their lines on a day is the infections averted by then.",
      axis: "Cumulative infections",
    },
    rt: {
      caption: "The effective reproduction number over time (Starsim's Rt): how many people one case infects on that day, given the measures in place and the share still susceptible. Infections rise while it is above 1 and fall below it.",
      /** After the caption, when some runs have no Rt. */
      missing: "Not available for every run: not for a run on contacts that only agents can run (households, schools and workplaces among them), with treatment, testing or isolation, a long run of a model split into many groups, or a run made before this figure was added.",
      axis: "Reproduction number (Rt)",
      /** The dashed level of the figure. */
      level: "Rt = 1",
    },
    /** The measures in place, shaded behind the curves: each is charts.compare.measureOfRun. */
    shaded: (spans: string[]) => `Shaded: ${spans.join("; ")}.`,
    /**
     * The figures of a fit to reported counts, one per series; `series` is parameters.calibration.series. Their axis is
     * results.fit.perPeriod, their lines results.fit.model and the series; the first adds results.fit.sentence.
     */
    calibration: {
      caption: (run: string, series: string) => `${run}: the ${series} and the fitted model.`,
      captionBand: (run: string, series: string) => `${run}: the ${series} and the fitted model, with the 95% range of the fitted curve shaded (single counts scatter more widely).`,
    },
    /** The table and the figure of a model split by age. */
    byAge: {
      caption: (run: string) => `${run} by age group.`,
      figure: (run: string) => `${run}: new infections a day in each age group.`,
      axis: "New infections per day",
    },
  },
  /**
   * The middle of results.warningOn for each check, as the simulation service titles it (epichat/sim/diagnostics.py): its
   * title with a small first letter. A check whose words here are not the service's title keeps its English note.
   */
  checks: {
    /** The seeding reached no one, or the outbreak it started died out. */
    early_fadeout: { nobody: "the seeding infected nobody", diedOut: "the outbreak died out early" },
    instant_peak: "the peak is the seeding itself",
    sub_person_rebound: "infections fell below one person and came back",
    cfr_out_of_range: "the case fatality ratio is outside the literature range",
  } satisfies Record<WarningCheckId, string | { nobody: string; diedOut: string }>,
};
