import { plural } from "../../plural";
import { commaInt, fmtValue } from "../../../sim/pyformat";

// The notes and warnings of a scenario, its data and its runs (lib/disease/checkParams.ts, lib/tools/shared.ts and the tools),
// shown under the Dashboard's Scenario, Data and Runs sections, and the notes under a fit's charts (notes.fit, from
// lib/sim/calibration.ts). The assistant and the report read them in English whatever the page's language; the person reads
// them in the page's. English keeps what the assistant has always read: a disease by its database key, a place by its code
// and the tools' own names of parameters (seed_count, calibration.reporting_rate, fit_start); the other languages say these
// in the screen's words. A value written as Python wrote it (f1, g4, a range as the literature file writes it), a share
// already in percent and an R to two decimals are strings, written by the caller.

// A day counted (notes.late, notes.fit); then, for a fit's notes, the sentences that differ only by the counts or the series they name.
const dayWord = (n: number) => plural("en", n, { one: "day", other: "days" });
const far = (counts: string) => (share: string, options: string[]) =>
  `The fitted curve is far from the ${counts} (on average ${share} of the mean count away), so this R₀ is not a good description of them${options.length > 0 ? `: consider ${options.join(", or ")}` : ""}.`;
const away = (counts: string) => (share: string) =>
  `The fitted curve is on average ${share} of the mean count away from the ${counts}: further than their own mean, which a curve that follows them is not. Take the R₀ as not fitted.`;
const immune = (r0: number, rStart: number, interval: string) =>
  `With the share immune at the start as set, the fitted R₀ of ${fmtValue(r0)} is an R at the start of ${fmtValue(rStart)}${interval}: the R₀ times the share still susceptible. The counts fix that R far more firmly than the R₀ itself, since the same counts with another immune share give another R₀, so the R₀ is only as good as the immune share.`;
const near = (counts: string) =>
  `The ${counts} lie almost on the fitted curve, so the interval is narrow. Its only uncertainty is the distance of the counts from the curve: chance in the epidemic itself (who happens to infect whom) is not in it, and for counts this smooth that is the larger part. In tests on counts from simulated outbreaks, such an interval held the true R₀ about half the time, so take the R₀ as less certain than the interval says.`;
const scatter = (counts: string) =>
  `The fit gave the ${counts} the most scatter around its curve that the search allows, which is what a fit does when its curve does not follow the counts: take the R₀ as not fitted.`;
const leftOut = (series: string, one: string) => {
  const first = (period: string) =>
    `The first ${period} of the ${series} was left out of the fit: with the delay, a ${one} reported then comes from an infection before the run starts, which the model does not have. To use it, fit the start day.`;
  const firsts = (periods: string) =>
    `The first ${periods} of the ${series} were left out of the fit: with the delay, a ${one} reported then comes from an infection before the run starts, which the model does not have. To use them, fit the start day.`;
  return {
    day: first("day"),
    week: first("week"),
    ofDays: (days: number) => first(`${fmtValue(days)}-day period`),
    days: (n: number) => firsts(`${commaInt(n)} days`),
    weeks: (n: number) => firsts(`${commaInt(n)} weeks`),
    ofDaysPlural: (n: number, days: number) => firsts(`${commaInt(n)} ${fmtValue(days)}-day periods`),
  };
};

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
      `The treatment starts ${delay} ${dayWord(delay)} after a person becomes infectious, but the infectious period is ${infectious} ${dayWord(infectious)} on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`,
    isolation: (delay: number, infectious: number) =>
      `The isolation starts ${delay} ${dayWord(delay)} after a person becomes infectious, but the infectious period is ${infectious} ${dayWord(infectious)} on average: most people recover first, so it changes little. A shorter delay (delay_days) would let it act.`,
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
  /**
   * The notes under a fit's charts, most important first (lib/sim/calibration.ts calibrationNotes); a note of several sentences
   * is joined by `sentences`. A share is a percentage, already written (quantities.units.percentage); an R is rounded to two
   * decimals and a number of days to one.
   */
  fit: {
    /** A series whose fitted curve is on average further from its counts than half their mean: `counts` when one series was fitted, else the series'; `options` none, one or two of options. */
    far: { counts: far("counts"), caseCounts: far("case counts"), deathCounts: far("death counts") },
    /** The same curve further from its counts than their own mean, so the R₀ is not fitted to them: then noInterval or intervalSaysNothing, then consider. */
    away: { counts: away("counts"), caseCounts: away("case counts"), deathCounts: away("death counts") },
    /** The interval of an R₀ that is not fitted: none was made, or one was and means nothing. */
    noInterval: "No interval was made for it.",
    intervalSaysNothing: "Its interval says nothing, however narrow.",
    /** `options` one or two of options. */
    consider: (options: string[]) => `Consider ${options.join(", or ")}.`,
    /** What may mend a curve far from its counts, as items of a list. */
    options: {
      seedOrStart: "fitting the seed or the start day",
      reportingRate: "checking the reporting rate",
      deathShares: "checking the share of infections that die and the share of deaths reported",
    },
    /** The counts given the most scatter the search allows: then noInterval or intervalSaysNothing. */
    scatter: { counts: scatter("counts"), caseCounts: scatter("case counts"), deathCounts: scatter("death counts") },
    /** The first periods of a series left out of the fit: one of them (a day, a week, a period of `days` days), or `n` of them, two or more. */
    leftOut: { cases: leftOut("cases", "case"), deaths: leftOut("deaths", "death") },
    /** The delay from an infection to its reported case, as set: its mean, and its standard deviation when it has one. */
    caseDelay: {
      mean: (days: number) =>
        `A reported case was taken to come ${fmtValue(days)} ${dayWord(days)} after the infection, as set; the run's own curves count an infection on the day it happens, so they are that much earlier than the reported cases.`,
      spread: (days: number, sd: number) =>
        `A reported case was taken to come on average ${fmtValue(days)} ${dayWord(days)} (sd ${fmtValue(sd)}) after the infection, as set; the run's own curves count an infection on the day it happens, so they are that much earlier than the reported cases.`,
    },
    /** The deaths fitted: the share that die taken as set (taken, or takenReported with the share of deaths reported), then where a death falls and its delay. */
    deaths: {
      taken: {
        infections:
          "The deaths are fitted with the share of infections that die taken as set: the deaths cannot tell a larger epidemic from a deadlier disease, so an error in that share moves the fitted R₀.",
        symptomatic:
          "The deaths are fitted with the share of symptomatic infections that die taken as set: the deaths cannot tell a larger epidemic from a deadlier disease, so an error in that share moves the fitted R₀.",
      },
      takenReported: {
        infections: (share: string) =>
          `The deaths are fitted with the share of infections that die taken as set, and ${share} of deaths as reported: the deaths cannot tell a larger epidemic from a deadlier disease, so an error in that share moves the fitted R₀.`,
        symptomatic: (share: string) =>
          `The deaths are fitted with the share of symptomatic infections that die taken as set, and ${share} of deaths as reported: the deaths cannot tell a larger epidemic from a deadlier disease, so an error in that share moves the fitted R₀.`,
      },
      /** The delay of the reported deaths, fitted: then best or bestR0Interval, firstDeaths unless the start day was fitted too, and noSuchDelay. */
      delayFitted: {
        mean: (days: number) =>
          `In the model a death comes at the end of the infectious period, and the time from then to the reported death was fitted with the R₀, from the gap between the cases and the deaths: ${fmtValue(days)} ${dayWord(days)}, a spread that was set as a share of the mean and not fitted.`,
        spread: (days: number, sd: number) =>
          `In the model a death comes at the end of the infectious period, and the time from then to the reported death was fitted with the R₀, from the gap between the cases and the deaths: on average ${fmtValue(days)} ${dayWord(days)} (sd ${fmtValue(sd)}), a spread that was set as a share of the mean and not fitted.`,
      },
      best: "It is the best-fitting value and has no interval.",
      bestR0Interval: "It is the best-fitting value and has no interval; the R₀'s interval is made at that delay.",
      firstDeaths: "It is read from the first deaths too, so it holds only if the counts begin with the outbreak: for counts that begin later, fit the start day as well (fit_start), or the delay comes out too short.",
      noSuchDelay: "The run's own curve of deaths has no such delay, so it is that much earlier than the reported one.",
      /** The delay of the reported deaths, as set. */
      delaySet: {
        mean: (days: number) =>
          `In the model a death comes at the end of the infectious period, and a reported death was taken to come ${fmtValue(days)} ${dayWord(days)} after that, as set; the run's own curve of deaths has no such delay, so it is that much earlier than the reported one.`,
        spread: (days: number, sd: number) =>
          `In the model a death comes at the end of the infectious period, and a reported death was taken to come on average ${fmtValue(days)} ${dayWord(days)} (sd ${fmtValue(sd)}) after that, as set; the run's own curve of deaths has no such delay, so it is that much earlier than the reported one.`,
      },
      /** No delay: beside fitted cases; with the seed fitted; else. */
      gapFixed:
        "In the model a death comes at the end of the infectious period, so the model fixes the gap between the cases and the deaths; where real deaths come later than that, the deaths fit poorly: give the delay (death_delay_days) or have it fitted (fit_death_delay).",
      seedAbsorbs: "In the model a death comes at the end of the infectious period, where real deaths come later, the fitted seed absorbs the delay (it is then smaller than the true one).",
      r0TooLow:
        "In the model a death comes at the end of the infectious period, where real deaths come later, the fitted R₀ is too low unless the delay is given (death_delay_days) or the seed is fitted too, which absorbs it.",
    },
    /** The fitted delay of the reported deaths at an edge of the range searched: the shortest (a day) or the longest. */
    deathDelayEdge: {
      shortest:
        "The fitted delay of the reported deaths is the shortest the search allows (a day): the reported deaths come as early as the model's own deaths, or earlier, so the counts give no delay. Check that the cases and the deaths are of the same periods, and the infectious period, since the model's deaths fall at its end.",
      longest:
        "The fitted delay of the reported deaths is the longest the search allows: the reported deaths come later than the model can place them, so check that the cases and the deaths are of the same periods.",
    },
    /** The fitted reporting rate at the lowest the search allows, `share`: beside fitted deaths, or alone. */
    rateFloor: {
      besideDeaths: (share: string) =>
        `The fitted reporting rate is the lowest the search allows (${share}): beside the deaths, which set the size of the outbreak through the share of infections that die, the cases come out as a far smaller part of it than is plausible. Do not read the reporting rate from this fit; check the share of infections that die (set too low, it makes the outbreak too large) and that the cases and the deaths are of the same outbreak and periods.`,
      alone: (share: string) =>
        `The fitted reporting rate is the lowest the search allows (${share}): the fit made the outbreak as large as it can. That is this model's only way to bend a curve that levels off, by susceptible people running short, so do not read the reporting rate, the size of the outbreak or the R₀ from this fit. Give a reporting rate, or leave out the periods where the counts level off.`,
    },
    /** The fitted R₀ at the highest the search allows, beside people immune at the start: `rStart` is the R at the start. */
    r0Top: (r0: number, rStart: number) =>
      `The fitted R₀ is the highest the search allows (${fmtValue(r0)}). With the share immune at the start as set, that is an R at the start of ${fmtValue(rStart)}, and the counts ask for at least that much, so with this immune share the R₀ would be higher still. Check the share immune at the start: a lower share gives the same R at the start with a lower R₀.`,
    /** Other fitted values at an edge of the range searched: `names` one to three of names, joined by the language. */
    edge: {
      text: (names: string[]) =>
        `The fitted ${names.join(" and ")} ${names.length > 1 ? "are" : "is"} at the edge of the range searched: the counts do not pin ${names.length > 1 ? "them" : "it"} down with the other settings as they are.`,
      names: { r0: "R₀", reporting_rate: "reporting rate", seed: "seed" },
    },
    /** The fitted start day at an edge: day 0; the latest the run allows, with an R₀ below 1; the latest. */
    startDay: {
      earliest:
        "The fitted start day is day 0, the earliest there is: the model starts where the counts begin. Either the counts begin with the outbreak itself, or the seed is more than the outbreak had by then: a smaller seed (the outbreak's first cases) lets the fit place the counts later.",
      latestFalling:
        "The fitted start day is the latest the run's length allows, and the fitted R₀ is below 1: the model can only fall from its seed towards the counts, so the seed is more than the outbreak had when the counts began. Set the seed to the outbreak's first cases and fit again.",
      latest:
        "The fitted start day is the latest the run's length allows: by then the model has not grown from its seed to the first counts, so the fitted R₀ is pushed up. A longer run gives the fit the days it needs.",
    },
    unsettled: "The search did not settle on one best value, so the fitted numbers may not be the best fit.",
    /** The search for the start day stopped for time: after `tries` tries, or after tries not counted; `day` is the start day found. */
    startSearchCut: {
      counted: (tries: number, day: number) => `The search for the start day was stopped for time after ${commaInt(tries)} tries, so day ${day} may be a few days off.`,
      uncounted: (day: number) => `The search for the start day was stopped for time after some tries, so day ${day} may be a few days off.`,
    },
    /** Why no interval was made, by the fit's own name for the reason. */
    withoutInterval: {
      skipped: "No interval: each run of this scenario's model is slow, and the interval needs thousands of runs.",
      at_bound: "No interval: a fitted value is at the edge of the range searched, and an interval cannot be read there.",
      too_few: "No interval: there are no more counts than values fitted to them, so the curve can go through every count and nothing is left to judge it by.",
      flat: "No interval: around the best fit the counts do not pin the fitted values down enough to read one, or the search stopped short of the best fit.",
    },
    /** The reporting rate fitted, with its interval (`low` and `high` are percentages) or without, then what it rests on: beside the deaths, or alone. */
    rateFitted: {
      plain: "The reporting rate was fitted with the R₀.",
      withInterval: (low: string, high: string) => `The reporting rate was fitted with the R₀ (95% interval ${low} to ${high}).`,
      besideDeaths: "The deaths set the size of the epidemic, so it is as good as the share of infections that die: if that share is half the true one, the fitted reporting rate is half too.",
      alone: "The counts of one wave say little about it, so read it as weakly determined; a known reporting rate gives a firmer R₀.",
    },
    /** People immune at the start: the fitted R₀ and the R at the start it makes, with that R's interval or without. */
    immune: {
      plain: (r0: number, rStart: number) => immune(r0, rStart, ""),
      withInterval: (r0: number, rStart: number, low: number, high: number) => immune(r0, rStart, ` (95% interval ${fmtValue(low)} to ${fmtValue(high)})`),
    },
    /** A fitted seed under one agent: the share fitted and the share the run started with, percentages. */
    seedRaised: (seed: string, raisedTo: string) =>
      `The fitted share infected on day 0 (${seed}) is less than one agent, so the run started with one agent (${raisedTo}): more agents, or a compartmental run, would start with the fitted share.`,
    /** The fit made on another model than the run's: well-mixed contact (then lasting, when the scenario's contacts last for days), or the scenario as compartments. */
    standIn: {
      wellMixed:
        "The fit was made on a compartmental model with well-mixed contact at the same R₀, because a fit needs thousands of runs; the run itself is as agents on the scenario's own network at the fitted R₀, so its curve can differ somewhat from the fitted one.",
      lasting: "With contacts that last for days a run spreads less than its R₀ says, so expect the run below the counts.",
      compartmental: "The fit was made on the scenario as a compartmental model, because a fit needs thousands of runs; the run itself is as agents at the fitted R₀.",
    },
    /** The mean days from one infection to the next in the fitted model. */
    generation: (days: number) =>
      `The R₀ is read from how fast the counts change and from the time between one infection and the next, which in this model averages about ${fmtValue(days)} ${dayWord(days)}. Where the disease's serial interval is known to differ, the R₀ differs with it: for counts that grow, a shorter time means a lower R₀.`,
    /** Counts that lie on the fitted curve: all of them, or one series of two. */
    near: { counts: near("counts"), caseCounts: near("case counts"), deathCounts: near("death counts") },
    /** The interval of a fit, a normal approximation: plain, or widened for `df` counts beyond the values fitted; then notCovered. */
    normal: {
      plain: "The interval is a normal approximation around the best fit. It covers the scatter of the counts around this model, with the amount of scatter taken as fitted.",
      widened: (df: number) =>
        `The interval is a normal approximation around the best fit, widened as Student's t does for ${commaInt(df)} ${plural("en", df, { one: "count", other: "counts" })} beyond the values fitted to them. It covers the scatter of the counts around this model, with the amount of scatter taken as fitted.`,
      /** `settings` one to three of settings, joined by the language. */
      notCovered: (settings: string[]) => `It does not cover chance in the epidemic itself, doubt about the model, ${settings.join(", ")} or the other settings.`,
    },
    /** The settings an interval does not cover, as items of a list. */
    settings: { infectiousPeriod: "the infectious period", reportingRate: "the reporting rate", deathShare: "the share of infections that die" },
    /** The interval of a run stored before 2026-12-13, a sampler's: with the scatter held at its fitted value (coversHeld) or not, plain or approximate; then notCovered. */
    sampler: {
      covers: {
        plain: "The interval covers the scatter of the counts around this model.",
        fewerDraws: "The interval covers the scatter of the counts around this model and is approximate (made with fewer draws, because each run of this scenario's model is slow).",
        unsettled: "The interval covers the scatter of the counts around this model and is approximate (its sampler had not fully settled).",
      },
      coversHeld: {
        plain: "The interval covers the scatter of the counts around this model, with the amount of scatter taken as fitted.",
        fewerDraws:
          "The interval covers the scatter of the counts around this model, with the amount of scatter taken as fitted, and is approximate (made with fewer draws, because each run of this scenario's model is slow).",
        unsettled: "The interval covers the scatter of the counts around this model, with the amount of scatter taken as fitted, and is approximate (its sampler had not fully settled).",
      },
      notCovered: (settings: string[]) => `It does not cover doubt about the model itself, ${settings.join(", ")} or the other settings.`,
    },
  },
};
