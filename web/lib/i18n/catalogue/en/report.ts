import type { SectionId } from "../../../report/document";
import { commaInt } from "../../../sim/pyformat";
import { plural } from "../../plural";

// The report a person downloads (lib/report/compose.ts, lib/report/markdown.ts, lib/report/html.ts), in the language of the
// page it was asked from: every word but the assistant's own, the citations, the names of data sources, Starsim's statement of
// a rate or duration, a repair's error and its field names. A run is named as the Runs section names it (common.run), and a
// list of runs is joined by list, whole names only; an entry that names several runs takes them as a list, so that its verb
// can agree with how many. Numbers are written one way in every language: a change signed with + or −, a share with one
// decimal as the report has always written it, already written by the caller.

/** "Run 3", "Run 3 and Run 5", "Run 1, Run 3 and Run 5": whole items, the last joined by "and". */
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const days = (n: number) => plural("en", n, { one: "day", other: "days" });

/** The checks of epichat/sim/diagnostics.py of severity "warning" that a report names in a note of their own (warningOn). */
export type WarningCheckId = "early_fadeout" | "instant_peak" | "sub_person_rebound" | "cfr_out_of_range";

export const report = {
  list,
  /** The headings of the report's sections, in the order a reader meets them. */
  sections: {
    summary: "Summary",
    results: "Key results",
    meaning: "What the results mean",
    modelled: "What was modelled",
    decisions: "Decisions made",
    limitations: "Limitations and assumptions",
    next_steps: "Suggested next steps",
    appendix: "Appendix",
  } satisfies Record<SectionId, string>,
  /**
   * The report's title when the assistant gives none, made from the scenario: the disease (names.diseases), where (a country,
   * or an area and its country, quantities.population.areaIn), and, once the scenario is set, its kind of model (SIR, SEIR…,
   * as it is) and how long a run lasts (quantities.units). With neither a place nor settings, the title is the disease alone.
   */
  title: {
    in: (disease: string, place: string) => `${disease} in ${place}`,
    model: (disease: string, model: string, duration: string) => `${disease}, ${model} model, ${duration}`,
    modelIn: (disease: string, place: string, model: string, duration: string) => `${disease} in ${place}, ${model} model, ${duration}`,
    /** A model of Starsim's own library (COVID-19). */
    library: (disease: string, duration: string) => `${disease}, Starsim library model, ${duration}`,
    libraryIn: (disease: string, place: string, duration: string) => `${disease} in ${place}, Starsim library model, ${duration}`,
    /** The disease when the conversation named none. */
    unnamed: "Epidemic",
  },
  /** Under the title: the report's version, a number that stays as it is, and the day it was written (a date as the language writes it). */
  subtitle: (version: number, date: string) => `EpiChat report · version ${version} · ${date}`,
  /** "What was modelled": the scenario's rows (parameters.scenario names them), the data behind it, and whether any was fetched. */
  modelled: {
    /** The Disease row when the conversation named none. */
    notNamed: "not named",
    /** The Country row when the scenario has none. */
    notSet: "not set",
    /** The row of the basic reproduction number: its value with approx when it is approximate. */
    r0: "R₀",
    approx: (value: string) => `${value} (approx.)`,
    /** The source of an area's population the user gave (quantities.population.inBrackets). English keeps the panel's words; a report addresses nobody. */
    userSet: "you set it",
    /** A row whose value differs between runs: each run's, joined by parameters.values.parts. */
    ofRun: (run: string, value: string) => `${run}: ${value}`,
    /**
     * The Fitted to row: the target (quantities.fit), what the search reached, and in how many simulations (one to eight).
     * English writes "runs" for one too, as it always has.
     */
    fitted: (target: string, reached: string, runs: number) => `${target} (reached ${reached} in ${commaInt(runs)} runs)`,
    /** The Calibrated to row: what the fit found (results.fit.text) and the run it is of. */
    calibrated: (fit: string, run: string) => `${fit} (${run})`,
    /** The table of the values the conversation took from data and the literature. */
    sources: {
      caption: "Data sources",
      columns: { source: "Source", field: "Field", value: "Value", citation: "Citation" },
      /** In the Source column: a value from a study of the literature, or from the web, that the user chose. */
      literature: "Literature",
      web: "Web",
    },
    /** Under the table, or in its place, when no value came from a data source. */
    noData: "No real data was fetched; every value is one the user set, a literature value or an assumption.",
    noDataWeb: "No real data was fetched; every value is one the user set, a web-sourced value the user confirmed, a literature value or an assumption.",
  },
  /** The model's states and transitions, as Starsim's own diagram gives them (the latest run's): its drawing and its table. */
  structure: {
    /** The drawing's caption; diagramBirths when the model has births and deaths from other causes, which are not drawn. */
    diagram: (run: string) =>
      `Model diagram (${run}): the states a person passes through, from Starsim's own diagram of the model. Dashed: transmission. Measures such as vaccination and treatment act on these arrows and are not drawn.`,
    diagramBirths: (run: string) =>
      `Model diagram (${run}): the states a person passes through, from Starsim's own diagram of the model. Dashed: transmission. Measures such as vaccination and treatment act on these arrows and are not drawn; nor are births and deaths from other causes, which every state has.`,
    table: (run: string) =>
      `Model structure (${run}): each transition between states, with its rate or duration as Starsim states it. Measures such as vaccination and treatment act on these and are listed above.`,
    /** The table's columns; the last holds Starsim's own words, which stay English. */
    columns: { transition: "Transition", from: "From", to: "To", rate: "Rate or duration" },
  },
  /** The appendix: every parameter each run ran with, its repairs, the literature's values, and what wrote the report. */
  appendix: {
    parameters: { caption: "Effective parameters", parameter: "Parameter" },
    /** Initial cases that ran as something else: the people asked (quantities.units.people), the agents they ran as, and the people those stand for. English writes "people" for one too, as it always has. */
    seedRanAs: (asked: string, agents: number, people: number) =>
      `${asked} asked; ran as ${commaInt(agents)} ${plural("en", agents, { one: "agent", other: "agents" })}, about ${commaInt(people)} people`,
    /** The fixes made to a run's settings before it ran; the error and the settings' names stay as the service wrote them. */
    repairs: { caption: "Repairs", columns: { run: "Run", attempt: "Attempt", error: "Error", changes: "Changes" } },
    /** The database's values for the disease; the columns Parameter, Typical and Range are data.literature.columns. */
    literature: {
      caption: "Literature parameters",
      status: "Status",
      source: "Consensus source",
      /** The Status of a value the database has adopted; the others are data.literature.status. */
      ok: "ok",
    },
    /** The Starsim version that ran each run: the version, with the runs it ran when the versions differ (quantities.names). */
    version: (version: string, runs: string) => `${version} (${runs})`,
    /** A run stored before its Starsim version was kept. */
    notRecorded: "not recorded",
    /** The row of the report's own format, a number. */
    format: "Report format",
  },
  /** "Decisions made" when the conversation listed none. */
  decisions: { none: "The conversation recorded no decisions." },
  /** The words the downloads add themselves. */
  renderers: {
    /** The two columns of a table of settings, in Markdown. */
    setting: "Setting",
    value: "Value",
    /** In Markdown, in place of a figure and of the model's diagram: the caption, and where the drawing is. */
    figure: (caption: string) => `Figure: ${caption}. The chart is in the HTML and PDF versions of this report.`,
    diagram: (caption: string) => `Diagram: ${caption} The drawing is in the HTML, Word and PDF versions of this report.`,
  },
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
