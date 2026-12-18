import { commaInt, fmtValue } from "../../../sim/pyformat";

// The notes and warnings of a scenario, its data and its runs (lib/disease/checkParams.ts, lib/tools/shared.ts and the tools),
// shown under the Dashboard's Scenario, Data and Runs sections. The assistant reads them in English whatever the page's
// language; the person reads them in the page's. English keeps what the assistant has always read: a disease by its
// database key, a place by its code and the tools' own names of parameters (seed_count, calibration.reporting_rate); the
// other languages say these in the screen's words. A value written as Python wrote it (f1, g4, a range as the literature
// file writes it), a share already in percent and an R to two decimals are strings, written by the caller.
export const notes = {
  /** The sentences of one warning, in order. */
  sentences: (items: string[]) => items.join(" "),
  /** A value outside the literature's range for the disease; `source` is the address the database gives, as it is. */
  literature: {
    r0: (value: string, disease: string, range: string, source: string) => `R₀ ≈ ${value} is outside the literature range for ${disease} (${range}). Source: ${source}`,
    infectiousPeriod: (value: string, disease: string, range: string, source: string) =>
      `Infectious period ${value} days is outside the literature range for ${disease} (${range} days). Source: ${source}`,
    incubationPeriod: (value: string, disease: string, range: string, source: string) =>
      `Incubation period ${value} days is outside the literature range for ${disease} (${range} days). Source: ${source}`,
    /** The value and the range in percent. */
    fatalityPercent: (value: string, disease: string, range: string, source: string) =>
      `Fatality rate ${value}% is outside the literature range for ${disease} (${range}%). Source: ${source}`,
    /** The value and the range as shares of one. */
    fatalityShare: (value: string, disease: string, range: string, source: string) =>
      `Fatality rate ${value} is outside the literature range for ${disease} (${range}). Source: ${source}`,
    contacts: (value: string, disease: string, range: string, source: string) => `Daily contacts ${value} is outside the literature range for ${disease} (${range}). Source: ${source}`,
    immunityDuration: (value: string, disease: string, range: string, source: string) =>
      `Immunity duration ${value} days is outside the literature range for ${disease} (${range} days). Source: ${source}`,
    /** The value is a share of one; the range is in percent. */
    asymptomaticPercent: (value: string, disease: string, range: string, source: string) =>
      `Asymptomatic fraction ${value} is outside the literature range for ${disease} (${range} percentage). Source: ${source}`,
    /** The value and the range are shares of one. */
    asymptomaticFraction: (value: string, disease: string, range: string, source: string) =>
      `Asymptomatic fraction ${value} is outside the literature range for ${disease} (${range} fraction). Source: ${source}`,
    /** The range in another unit, named as the literature file names it. */
    asymptomaticInUnit: (value: string, disease: string, range: string, unit: string, source: string) =>
      `Asymptomatic fraction ${value} is outside the literature range for ${disease} (${range} ${unit}). Source: ${source}`,
  },
  /** A fitted start day whose initial infections start the model above the first count: three sentences. */
  seedAbove: {
    fitted: (people: number) => `The start day is fitted, so the run starts with its seed (${commaInt(people)} people) and the fit places the counts on a later day.`,
    /** The first period of the counts, as `makes` places it. */
    inFirst: { day: "in its first day", week: "in its first week", days: (days: number) => `in its first ${commaInt(days)} days` },
    /** By the reporting rate (given below one, every infection reported, or fitted), and whether the first count is above zero. */
    makes: {
      atRate: {
        first: (made: number, inFirst: string, count: number, infections: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count is ${fmtValue(count)}, about ${commaInt(infections)} infections at the reporting rate given, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0.`,
        aboveZero: (made: number, inFirst: string, count: number, infections: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count above zero is ${fmtValue(count)}, about ${commaInt(infections)} infections at the reporting rate given, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0.`,
      },
      allReported: {
        first: (made: number, inFirst: string, count: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count is ${fmtValue(count)}, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0.`,
        aboveZero: (made: number, inFirst: string, count: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count above zero is ${fmtValue(count)}, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0.`,
      },
      rateFitted: {
        first: (made: number, inFirst: string, count: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count is ${fmtValue(count)}, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0 or too low a reporting rate.`,
        aboveZero: (made: number, inFirst: string, count: number) =>
          `That seed makes about ${commaInt(made)} infections ${inFirst} even before the outbreak grows, and the first count above zero is ${fmtValue(count)}, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0 or too low a reporting rate.`,
      },
    },
    setSeed: "Set the seed to the outbreak's first cases with seed_count (1 unless the user knows them).",
  },
  /** Counts that rise and come down with nothing in the scenario that could turn them: five sentences. `share` is in percent. */
  turn: {
    /** By the reporting rate (given below one, or every infection reported), and whether some people start immune. */
    rise: {
      atRate: {
        someImmune: (infections: number, share: string, people: number) =>
          `The counts rise to a peak and come down again, and up to the peak they add up to ${commaInt(infections)} infections at the reporting rate given: ${share} of the ${commaInt(people)} people who start susceptible.`,
        noneImmune: (infections: number, share: string, people: number) =>
          `The counts rise to a peak and come down again, and up to the peak they add up to ${commaInt(infections)} infections at the reporting rate given: ${share} of the ${commaInt(people)} people, who all start susceptible.`,
      },
      allReported: {
        someImmune: (infections: number, share: string, people: number) =>
          `The counts rise to a peak and come down again, and up to the peak they add up to ${commaInt(infections)} infections with every infection taken as reported: ${share} of the ${commaInt(people)} people who start susceptible.`,
        noneImmune: (infections: number, share: string, people: number) =>
          `The counts rise to a peak and come down again, and up to the peak they add up to ${commaInt(infections)} infections with every infection taken as reported: ${share} of the ${commaInt(people)} people, who all start susceptible.`,
      },
    },
    /** `r` is the R at the start, to two decimals. */
    turnsDown: (share: string, r: string, days: number) =>
      `Nothing in this scenario changes while the counts run, so the model's outbreak turns down only when susceptible people run short, and one that turns with ${share} of them infected has an R at the start of about ${r}, which takes ${commaInt(days)} days or more to double.`,
    /** The climb to the peak, by the step it is read in: a week, a longer period, or shorter periods added up (`counts` of them in a step). */
    climb: {
      week: (from: number, peak: number, days: number) =>
        `The counts went from ${fmtValue(from)} to ${fmtValue(peak)} a week in ${days} days, so the fit can follow the rise or the fall but not both, and it will be poor.`,
      perDays: (from: number, peak: number, step: number, days: number) =>
        `The counts went from ${fmtValue(from)} to ${fmtValue(peak)} per ${commaInt(step)} days in ${days} days, so the fit can follow the rise or the fall but not both, and it will be poor.`,
      addedUp: (from: number, peak: number, step: number, counts: number, days: number) =>
        `The counts went from ${fmtValue(from)} to ${fmtValue(peak)} per ${commaInt(step)} days (${commaInt(counts)} counts added up) in ${days} days, so the fit can follow the rise or the fall but not both, and it will be poor.`,
    },
    /** By the reporting rate: given below one, or every infection reported. */
    missing: {
      atRate: "What can be missing: people immune at the start (past_infection, vaccine_coverage), a lower reporting rate than the one given (calibration.reporting_rate), or the measure that turned the outbreak down (an intervention with its start day).",
      allReported: "What can be missing: people immune at the start (past_infection, vaccine_coverage), a reporting rate below 1 (calibration.reporting_rate), or the measure that turned the outbreak down (an intervention with its start day).",
    },
    riseAlone: "For the R0 of the rise alone, pass only the counts up to the peak.",
  },
  /** A fitted reporting rate that counts still near their peak cannot tell: four sentences. `share` is in percent. */
  rate: {
    /** How the counts end: covering fewer than two steps (weeks, or periods of `days` added up), or the last two steps' average. */
    end: {
      underTwoWeeks: "The reporting rate is fitted, but the counts do not end well below their peak (they cover less than two weeks).",
      underTwoSpans: (days: number) => `The reporting rate is fitted, but the counts do not end well below their peak (they cover less than two spans of ${commaInt(days)} days).`,
      underTwo: "The reporting rate is fitted, but the counts do not end well below their peak (there are fewer than two).",
      lastTwoWeeks: (share: string) => `The reporting rate is fitted, but the counts do not end well below their peak (the last two weeks average ${share} of it).`,
      lastTwoSpans: (days: number, share: string) => `The reporting rate is fitted, but the counts do not end well below their peak (the last two spans of ${commaInt(days)} days average ${share} of it).`,
      lastTwo: (share: string) => `The reporting rate is fitted, but the counts do not end well below their peak (the last two average ${share} of it).`,
    },
    /** By what is fitted with the rate: the initial infections, or the start day. */
    matched: {
      seed: "Counts tell the share reported only where the outbreak turns for lack of susceptible people: before that, a large outbreak reported at a low rate and a small one reported at a high rate give the same counts, with the seed fitted to match.",
      start: "Counts tell the share reported only where the outbreak turns for lack of susceptible people: before that, a large outbreak reported at a low rate and a small one reported at a high rate give the same counts, with the start day fitted to match.",
    },
    anywhere: "The fitted rate can then end anywhere, also at the lowest value the search allows with most of the population infected.",
    giveRate: "Give a reporting rate (calibration.reporting_rate; 1 takes every infection as reported) with fit_reporting_rate false, and fit the rate only on counts that cover the fall.",
  },
  /** A run with births and deaths from every cause. */
  diseaseDeathsOnly: "Deaths in this run count disease deaths only; cum_deaths_all is deaths from every cause, the disease included, and no chart shows it.",
  /** A treatment or an isolation that starts once most people have recovered: its delay and the infectious period, in days. */
  late: {
    treatment: (delay: number, infectious: number) =>
      `The treatment starts ${delay} days after a person becomes infectious, but the infectious period is ${infectious} days on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`,
    isolation: (delay: number, infectious: number) =>
      `The isolation starts ${delay} days after a person becomes infectious, but the infectious period is ${infectious} days on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`,
  },
  /** A chosen reference or values found on the web that kept the transmission rate, so R0 moved: two or three sentences. */
  keptBeta: {
    /** `from` and `to` are R0s rounded to two decimals. */
    reference: (from: number, to: number) => `Applying this reference kept beta, so R0 moved from ${from} to ${to}.`,
    web: (from: number, to: number) => `Applying these web values kept beta, so R0 moved from ${from} to ${to}.`,
    /** The R0 chosen or confirmed earlier, which no longer stands. */
    referenceLost: (r0: string) => `The R0 reference chosen earlier (${r0}) no longer stands.`,
    webLost: (r0: string) => `The R0 from the web source confirmed earlier (${r0}) no longer stands.`,
    setByReference: "Pass r0, or choose an R0 reference again, to set it.",
    setByWeb: "Pass r0, or the R0 in web_values again, to set it.",
  },
  /** A change to the interventions after a fitted run, which ends the fit and keeps what it found: two sentences each. */
  fitEnded: {
    /** `fit` is the target and its value (quantities.fit); `lever` one of `levers`. */
    fit: (fit: string, lever: string, value: number) =>
      `This change to the interventions ended the fit (${fit}) and kept the fitted value of ${lever} (${fmtValue(value)}), so the next run shows the change against the fitted baseline.`,
    fitAgain: "Pass fit again in the same call to fit with the change in place.",
    /** `found` is the R0 the calibration found (results.fit.r0 or r0Interval). */
    calibration: (found: string) => `This change to the interventions ended the calibration and kept what it found (${found}), so the next run shows the change against the calibrated baseline.`,
    calibrationAgain: "Pass calibration again in the same call to fit with the change in place (right when the measure was in place while the cases were counted).",
    /** What a fit moves. */
    levers: { beta: "disease.beta", network_beta: "network.network_beta", rel_sus_cv: "disease.rel_sus_cv", behavior_response: "behavior_response.scale" },
  },
  /** An area whose population is larger than its country's. */
  areaLarger: (area: string, population: number, country: string, countryPopulation: number) =>
    `${area}'s population (${commaInt(population)}) is larger than ${country}'s (${commaInt(countryPopulation)}); check the figure.`,
  /** A place with no contact matrix of its own. */
  noMatrix: {
    /** The contacts were another country's, named by `country`. */
    backToDefault: (country: string) => `No contact matrix exists for this place, so the contacts by age are back to the illustrative default (they were ${country}'s), with the place's own ages.`,
    keptByHand: "No contact matrix exists for this place: the contacts by age stay as set by hand, with the place's own ages.",
    keptDefault: "No contact matrix exists for this place: the contacts by age stay the illustrative default, with the place's own ages.",
  },
  /** A run held back because its initial infections are fewer than one agent stands for. */
  heldForChoice: "Not run yet: the initial cases are fewer than one agent stands for, so EpiChat asks how to run them.",
};
