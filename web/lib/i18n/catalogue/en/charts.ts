import type { CompareView } from "../../../client/compare";
import type { CHART_VIEWS } from "../../../enums";
import { commaInt, fmtValue } from "../../../sim/pyformat";

// A run's charts (components/Chart.tsx), its views in the Dashboard's Runs section, the comparison of runs, the table by age
// and the model's diagram; and what the Runs section says around them. The report's figures and tables, the downloaded
// script and the list of views the assistant is told (run_simulation's chart_views) take the same builders with this English
// catalogue. A replicate is one repetition inside a run: where the English says "runs" for them, the other languages write
// their word for a replicate, never their word for a numbered run.
export const charts = {
  /** Each chart view of a run, as its button reads; also the list of views under a run in the conversation. */
  views: {
    infected: "Currently infected",
    compartments: "Compartments",
    incidence: "Incidence",
    cumulative: "Cumulative",
    deaths: "Disease deaths",
    hospital: "Hospital",
    rt: "Rt",
    age: "By age",
    replicates: "Replicates",
  } satisfies Record<(typeof CHART_VIEWS)[number], string>,
  /** What a run's card has besides the chart views, under this heading: the model's diagram. */
  modelDiagram: "Model diagram",
  /** Each view of the comparison of runs, as its button reads. */
  compareViews: {
    infected: "Currently infected",
    incidence: "New infections per day",
    cumulative: "Cumulative infections",
    averted: "Infections averted",
    rt: "Reproduction number (Rt)",
  } satisfies Record<CompareView, string>,
  /** Not shown: the name of the row of view buttons, read by a screen reader. */
  viewsLabel: "Chart view",
  stacked: "Stacked",
  logScale: "Log scale",
  /** In place of a chart whose series did not come. */
  unavailable: "Series unavailable.",
  /** Under a chart, the day under the pointer, in place of the axis's name; a day of the run is bare. */
  day: (day: number) => `Day ${day}`,
  /** A line's name in the legend with its value on the day under the pointer, written as the axis writes it (1.2k). */
  readout: (line: string, value: string) => `${line}: ${value}`,
  /** Each line of a chart, by the series it draws; a legend is narrow. */
  lines: {
    n_infected: "Currently infected",
    n_susceptible: "Susceptible",
    n_exposed: "Exposed",
    n_infectious: "Infectious",
    n_recovered: "Recovered",
    new_infections: "New infections per day",
    cum_infections: "Cumulative infections",
    cum_deaths: "Cumulative disease deaths",
    n_hospital: "In hospital",
    n_icu: "In intensive care",
    rt: "Reproduction number (Rt)",
  },
  /** The by-age view: a group's line by its ages ("0-17", "65+"); by its place among the groups when the run did not name them. */
  age: (ages: string) => `Age ${ages}`,
  ageGroup: (group: number) => `Age group ${group}`,
  /** Neighbouring groups added together, when a model has more groups than a chart has colours. */
  ageGroups: (first: number, last: number) => `Age groups ${first} to ${last}`,
  /** The replicates view: each replicate's own faint line, by its place; then the line of the replicate the run shows. */
  replicate: (replicate: number) => `Run ${replicate}`,
  replicateShown: "The run shown",
  /** The replicates view's legend for the faint lines: how many are drawn, of how many in all, and whether those that died out are among them. */
  replicates: {
    each: (drawn: number) => `Each of ${commaInt(drawn)} runs`,
    eachOf: (drawn: number, total: number) => `Each of ${commaInt(drawn)} of the ${commaInt(total)} runs`,
    eachWithDiedOut: (drawn: number) => `Each of ${commaInt(drawn)} runs, with those that died out early`,
    eachOfWithDiedOut: (drawn: number, total: number) => `Each of ${commaInt(drawn)} of the ${commaInt(total)} runs, with those that died out early`,
  },
  /** The shaded band around a line in the legend: the middle of the replicates, or what a fit leaves open. */
  band: {
    replicates: (replicates: number) => `10 to 90% of ${commaInt(replicates)} runs`,
    allReplicates: "10 to 90% of the runs",
    fit: "95% range of the fit",
  },
  /** A dashed level to read the curves against, in the legend. */
  reference: {
    rt: "Rt = 1: each case infects one other",
    beds: (beds: number) => `All hospital beds (${fmtValue(beds)}, for every cause)`,
    /** A level so far above the curves that drawing it would flatten them. */
    aboveTheChart: (level: string) => `${level} (above the chart)`,
  },
  /** The measures in place, shaded behind the curves (interventions.spans), in the legend. */
  shaded: (spans: string[]) => `Shaded: ${spans.join("; ")}`,
  /** Under a run's chart in the conversation, before the views it does not draw (views, a list). */
  moreViews: (views: string) => `More views of this run in the Runs section: ${views}.`,
  /** A run with no reproduction number, and why, by the simulation's word for the reason; a reason not named here is left out. */
  rt: {
    missing: {
      agents: "its contacts can only be run as agents, and Rt is worked out from the model as compartments",
      measures: "treatment, testing and isolation cut infections in a way Rt does not count",
      long: "its model has many groups over a long run, and Rt would take too long to work out",
    },
    run: (run: number) => `Run ${run} has no reproduction number.`,
    /** `why` is one of missing. */
    runBecause: (run: number, why: string) => `Run ${run} has no reproduction number: ${why}.`,
    thisRun: "This run has no reproduction number (Rt) view.",
    thisRunBecause: (why: string) => `This run has no reproduction number (Rt) view: ${why}.`,
  },
  /** The Runs section's chart of several runs. */
  compare: {
    title: "Compare runs",
    runsLabel: "Runs to compare",
    viewsLabel: "What to compare",
    pick: "Pick runs to compare.",
    noRt: "None of these runs has a reproduction number.",
    nothing: "These runs have nothing to draw in this view.",
    rtLevel: "Dashed: Rt = 1",
    /** Not shown: the chart's name, read by a screen reader: the view, then its lines (a list). */
    figure: (view: string, lines: string) => `${view}: ${lines}`,
    /** A line of the averted view: a run's infections averted against the baseline's. */
    against: (run: number, baseline: number) => `Run ${run} against Run ${baseline}`,
    /** A measure shaded on the chart, named with its run (span: interventions.spans). */
    measureOfRun: (run: number, span: string) => `Run ${run}: ${span}`,
    /** Under the chart, each run against the baseline at the end: the infections averted, or the infections more; with the share of the baseline's, written 12.3. */
    averted: (run: number, baseline: number, infections: number) => `Run ${run} against Run ${baseline}: ${commaInt(infections)} infections averted`,
    avertedShare: (run: number, baseline: number, infections: number, share: string) => `Run ${run} against Run ${baseline}: ${commaInt(infections)} infections averted (${share}% fewer)`,
    more: (run: number, baseline: number, infections: number) => `Run ${run} against Run ${baseline}: ${commaInt(infections)} more infections`,
    moreShare: (run: number, baseline: number, infections: number, share: string) => `Run ${run} against Run ${baseline}: ${commaInt(infections)} more infections (${share}% more)`,
    byChance: "Runs as agents vary by chance: these numbers are of the one run drawn for each, so they can differ from the table in a report.",
  },
  /** The table under the by-age view, and in the report. */
  byAge: {
    columns: {
      age: "Age",
      people: "People",
      infections: "Infections",
      attackRate: "Attack rate",
      /** In place of attackRate where people can be infected again. */
      perPerson: "Infections per person",
      deaths: "Disease deaths",
    },
    /** A group's share infected, written 97.4. */
    share: (share: string) => `${share}%`,
    note: {
      people: "The people are those in each group at the start of the run; the infections do not count the people seeded.",
      /** `note` is people, when a group's share passes 100%. */
      overHundred: (note: string) => `${note} A share above 100%: people age or are born into a group during the run, so it had more infections than it had people at the start.`,
      /** Before the note, for a run of several replicates, whose numbers above are medians. */
      ofShownReplicate: (note: string) => `Of the one run shown, not the median of the runs. ${note}`,
    },
  },
  /** The model's diagram, from Starsim's: its states and its arrows by Starsim's names; one not named here is shown as Starsim names it. */
  diagram: {
    states: {
      S: "Susceptible",
      E: "Exposed",
      I: "Infectious",
      A: "Asymptomatic",
      R: "Recovered",
      INS: "Infectious, no symptoms",
      ISy: "Symptomatic",
      ISev: "Severe (in hospital)",
      ICr: "Critical (intensive care)",
    },
    /** Where an arrow out of the model goes. */
    death: "Death",
    flows: {
      infection: "infection",
      onset: "onset",
      recovery: "recovery",
      death: "death",
      asymp_recovery: "asymp recovery",
      waning: "waning",
      symptoms: "symptoms",
      severe: "severe",
      critical: "critical",
      outcome: "outcome",
      deaths: "deaths",
    },
    /** Not shown: the drawing's name, read by a screen reader (states, a list). */
    statesLabel: (states: string) => `The model's states: ${states}`,
    caption: "The states a person passes through, from Starsim’s own diagram of this model. Dashed: transmission. Vaccination, treatment and other measures act on these arrows and are not drawn.",
    captionWithBackground: "The states a person passes through, from Starsim’s own diagram of this model. Dashed: transmission. Vaccination, treatment and other measures act on these arrows and are not drawn; nor are births and deaths from other causes, which every state has.",
    rates: "Rates and durations",
    /** An arrow in words, with its rate or duration in Starsim's words (detail, which stays English). */
    transition: (name: string, from: string, to: string, detail: string) => `${name} (${from} → ${to}): ${detail}`,
  },
  /** The Runs section around the runs. */
  runs: {
    empty: "Each simulation you run appears here with its key numbers and chart.",
    numbersSkip: "Runs are numbered in the order they were made. A number missing here belongs to a reply that was not kept.",
  },
  /** A run's card in the Runs section. */
  card: {
    /** After how long the run took, when the simulation service had to start first. */
    coldStart: (duration: string) => `${duration}, cold start`,
    /** The row of a run's parameters that lists its measures (parameters.interventionTypes), each with its coverage in percent. */
    interventions: "interventions",
    withCoverage: (intervention: string, percent: number) => `${intervention} ${commaInt(percent)}%`,
    /** Headings, in small capitals, closed until pressed: what was changed to make the configuration valid, and the data the run used, each in English. */
    repairs: (repairs: number) => `Repairs (${commaInt(repairs)})`,
    dataSources: (sources: number) => `Data sources (${commaInt(sources)})`,
  },
};
