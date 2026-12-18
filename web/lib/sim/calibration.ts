/**
 * What a calibration found (epichat/sim/calibrate.py), as the run's stats carry it, and the words for it: one line for a list, the
 * notes a reader needs beside the numbers, and the short form the assistant reads. Pure, so the chat, the panel and the report agree.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";

export type CalibrationResult = {
  r0: number;
  r0_before: number;
  r0_low?: number;
  r0_high?: number;
  /** How the interval was made: from the curvature of the likelihood at the best fit (a normal approximation), with Student's t for interval_df, the counts less the values fitted to them. Absent on a run stored before 2026-12-13, whose interval was a sampler's. */
  interval_method?: "curvature";
  interval_df?: number;
  /** The interval was asked for and none was made: the curve does not follow the counts ("no_fit": see no_fit below), a fitted value ended at an edge of the range searched ("at_bound"), or the likelihood has no curvature to read at the best fit ("flat"). On a run stored before 2026-12-13: the model was slow for the sampler, which took fewer draws ("fewer_draws") or was left out ("skipped"). */
  interval_note?: "no_fit" | "at_bound" | "too_few" | "flat" | "fewer_draws" | "skipped";
  /** The series whose counts lie on the fitted curve (a negative binomial size of 100 or more): the interval is narrow, and chance in the epidemic itself, which is not in it, is the larger part. */
  near_curve?: ("cases" | "deaths")[];
  /** Of a run stored before 2026-12-13: whether the sampler's chains had settled, and whether it held the scatter of the counts (the dispersion) at its fitted value. */
  interval_converged?: boolean;
  interval_at_dispersion?: boolean;
  /** The search for the start day ran out of time before it closed in on one day. */
  start_search_cut?: boolean;
  /** The scenario's contacts last for days, where a run spreads less than its R0 says. */
  lasting_contacts?: boolean;
  reporting_rate: number;
  reporting_rate_low?: number;
  reporting_rate_high?: number;
  /** The share infected on day 0, when it was fitted. */
  seed?: number;
  seed_low?: number;
  seed_high?: number;
  /** The share the run started with instead: a fitted share under one agent. */
  seed_raised_to?: number;
  start_day: number;
  start_searches?: number;
  /** What each stage of the fit took, in seconds (search for the start day, the fit, the interval), and on a run stored before 2026-12-13 the draws its sampler made: for whoever looks into a slow fit; not told to the assistant. */
  seconds?: Record<string, number>;
  interval_draws?: number;
  period_days: number;
  /** The people the counts are of. */
  population: number;
  /** The series fitted, in order; a run stored before deaths were added has none and was of cases. */
  series?: ("cases" | "deaths")[];
  dispersion?: number;
  /** What was fitted: "r0", and "reporting_rate", "seed", "start_day", "death_delay" (the mean of the deaths' delay) when they were. */
  fitted: string[];
  converged: boolean;
  /** The model the fit was made on when it is not the run's own: well-mixed contact for a network only agents can run, or the same scenario as compartments. */
  stand_in: "well_mixed" | "compartmental" | null;
  /** The fitted values at an edge of the range searched; "dispersion" and "deaths_dispersion" when the counts were given the most scatter the search allows (the curve does not follow them). */
  at_bound: string[];
  /** The series whose counts the fitted curve does not follow, so the R0 is not fitted to them: a dispersion at the most scatter the search allows (also in at_bound), or a curve on average further from the counts than their mean. Records from before 2026-12-13 have only at_bound. */
  no_fit?: ("cases" | "deaths")[];
  /** The mean days from one infection to the next in the fitted model, which turns the counts' growth into an R0. */
  generation_days?: number;
  /** With people immune at the start: the R there (the fitted R0 times the share susceptible), and its interval. */
  r_start?: number;
  r_start_low?: number;
  r_start_high?: number;
  /** The first day of each period, the counts, the model's counts, and their 95% band when there is an interval. */
  days: number[];
  observed?: number[];
  expected?: number[];
  expected_low?: number[];
  expected_high?: number[];
  /** The mean gap between the model and the counts, over the mean count. */
  error?: number | null;
  /** The same for reported deaths, when they were fitted (2026-12-08), and the share of the model's deaths taken as reported. */
  deaths_dispersion?: number;
  deaths_observed?: number[];
  deaths_expected?: number[];
  deaths_expected_low?: number[];
  deaths_expected_high?: number[];
  deaths_error?: number | null;
  death_reporting_rate?: number;
  /** The days from the end of the infectious period to the reported death that the fit used (0 or absent: none). */
  death_delay_days?: number;
  /** The days from an infection to the reported case that the fit used (0 or absent: none). */
  case_delay_days?: number;
  /** The spread of each delay, when it had one (a gamma). */
  case_delay_sd_days?: number;
  death_delay_sd_days?: number;
  /** The first periods of each series left out of the fit: with its delay, the model has no reports that early. */
  skipped?: number;
  deaths_skipped?: number;
  /** A model with asymptomatic infections: only the people with symptoms can die, so the fatality share is of them. */
  deaths_of_symptomatic?: boolean;
};

/** One fitted series: its counts, the model's, the band and the gap. */
export type FittedSeries = { name: "cases" | "deaths"; label: string; observed: number[]; expected: number[]; low?: number[]; high?: number[]; error: number | null };

/** The series a calibration fitted, cases first, each with its name in the language (results.fit.series). */
export function fittedSeries(t: Catalogue, c: CalibrationResult): FittedSeries[] {
  const out: FittedSeries[] = [];
  if (c.observed && c.expected) out.push({ name: "cases", label: t.results.fit.series.cases, observed: c.observed, expected: c.expected, low: c.expected_low, high: c.expected_high, error: c.error ?? null });
  if (c.deaths_observed && c.deaths_expected) out.push({ name: "deaths", label: t.results.fit.series.deaths, observed: c.deaths_observed, expected: c.deaths_expected, low: c.deaths_expected_low, high: c.deaths_expected_high, error: c.deaths_error ?? null });
  return out;
}

/** Above this mean gap (as a share of the mean count) the fitted curve is said to be far from the counts. */
export const POOR_FIT = 0.5;

/** The lowest reporting rate the fit searches (epichat/sim/calibrate.py RATE_BOUNDS). */
const RATE_FLOOR = 0.001;

const rounded = (v: number, digits = 2) => Number(v.toFixed(digits));

/** The period of a calibration's counts: a day, a week or a period of so many days; `plural` after a number of counts. */
export function periodWord(t: Catalogue, days: number, plural: boolean): string {
  const word = t.parameters.periods;
  if (days === 1) return plural ? word.days : word.day;
  if (days === 7) return plural ? word.weeks : word.week;
  return plural ? word.ofDaysPlural(days) : word.ofDays(days);
}

/** A calibration as it is set, before or after a run: "20 weeks of reported cases from day 0 (4,512 in all), 30% of infections reported; also fitted: the seed". */
export function calibrationSetting(t: Catalogue, c: { cases: number[] | null; deaths?: number[] | null; death_reporting_rate?: number; death_delay_days?: number; fit_death_delay?: boolean; case_delay_days?: number; period_days: number; start_day: number; reporting_rate: number; fit_reporting_rate: boolean; fit_seed: boolean; fit_start: boolean }): string {
  const words = t.parameters.calibration;
  const sum = (counts: number[]) => Math.round(counts.reduce((a, b) => a + b, 0));
  const share = (v: number) => t.quantities.units.percentage(Number((v * 100).toPrecision(2)));
  const total = c.cases && c.deaths ? words.total.both(sum(c.cases), sum(c.deaths)) : c.cases ? words.total.cases(sum(c.cases)) : words.total.deaths(sum(c.deaths ?? []));
  const series = c.cases && c.deaths ? words.series.both : c.cases ? words.series.cases : words.series.deaths;
  const points = (c.cases ?? c.deaths ?? []).length;
  const period = periodWord(t, c.period_days, true);
  const parts = [c.fit_start ? words.counts(points, period, series, total) : words.countsFrom(points, period, series, c.start_day, total)];
  if (c.cases && !c.fit_reporting_rate) parts.push(words.infectionsReported(share(c.reporting_rate)));
  if (c.cases && c.case_delay_days) parts.push(words.caseDelay(Number(c.case_delay_days.toFixed(1))));
  if (c.deaths && c.death_reporting_rate !== undefined && c.death_reporting_rate < 1) parts.push(words.deathsReported(share(c.death_reporting_rate)));
  if (c.deaths && c.death_delay_days && !c.fit_death_delay) parts.push(words.deathDelay(Number(c.death_delay_days.toFixed(1))));
  const also = [c.fit_reporting_rate ? words.fitted.reporting_rate : null, c.fit_seed ? words.fitted.seed : null, c.fit_start ? words.fitted.start : null, c.fit_death_delay ? words.fitted.death_delay : null].filter((word): word is string => word !== null);
  const setting = t.quantities.phrases(parts);
  return also.length > 0 ? words.alsoFitted(setting, also) : setting;
}

/** "R₀ 1.81 (95% interval 1.78 to 1.83)". */
export function fittedR0Text(t: Catalogue, c: CalibrationResult): string {
  return c.r0_low !== undefined && c.r0_high !== undefined ? t.results.fit.r0Interval(rounded(c.r0), rounded(c.r0_low), rounded(c.r0_high)) : t.results.fit.r0(rounded(c.r0));
}

/** One line: what was fitted to what. */
export function calibrationText(t: Catalogue, c: CalibrationResult): string {
  const words = t.results.fit;
  const share = (v: number) => t.quantities.units.percentage(Number((v * 100).toPrecision(2)));
  const also: string[] = [];
  if (c.fitted.includes("reporting_rate")) also.push(words.also.reportingRate(share(c.reporting_rate)));
  if (c.fitted.includes("seed") && c.seed !== undefined) also.push(words.also.seed(share(c.seed)));
  if (c.fitted.includes("start_day")) also.push(words.also.start(c.start_day));
  if (c.fitted.includes("death_delay") && c.death_delay_days !== undefined) also.push(words.also.deathDelay(rounded(c.death_delay_days, 1)));
  // a calibration that keeps neither series' curves is taken as of cases, as one stored before deaths were added was
  const names = fittedSeries(t, c).map((s) => s.name);
  const series = t.parameters.calibration.series[names.includes("deaths") ? (names.includes("cases") ? "both" : "deaths") : "cases"];
  const r0 = fittedR0Text(t, c);
  const period = periodWord(t, c.period_days, true);
  return also.length > 0 ? words.textAlso(r0, c.days.length, period, series, also) : words.text(r0, c.days.length, period, series);
}

/** A delay in days set or fitted: its mean, and its standard deviation when it has one, each to one decimal. */
function inDays(words: { mean: (days: number) => string; spread: (days: number, sd: number) => string }, days: number, sd?: number | null): string {
  return sd ? words.spread(rounded(days, 1), rounded(sd, 1)) : words.mean(rounded(days, 1));
}

/** What a reader needs beside the fitted numbers, most important first, in the language of `t` (notes.fit). */
export function calibrationNotes(t: Catalogue, c: CalibrationResult): string[] {
  const words = t.notes.fit;
  const sentences = t.notes.sentences;
  const pct = (v: number) => t.quantities.units.percentage(Number((v * 100).toPrecision(2)));
  const notes: string[] = [];
  const series = fittedSeries(t, c);
  const deaths = series.some((s) => s.name === "deaths");
  const both = series.length > 1;
  // a series' counts, named by the series beside the other's
  const countsOf = (name: "cases" | "deaths") => (!both ? "counts" : name === "cases" ? "caseCounts" : "deathCounts");
  const intervalOfNoFit = c.interval_note === "no_fit" ? [words.noInterval] : c.r0_low !== undefined ? [words.intervalSaysNothing] : [];
  for (const s of series) {
    if (s.error === null || s.error <= POOR_FIT) continue;
    const options = [
      // a shift in time moves the cases and the deaths together, so it cannot mend the deaths beside cases that fit
      !c.fitted.includes("seed") && !c.fitted.includes("start_day") && !(both && s.name === "deaths") ? words.options.seedOrStart : null,
      s.name === "cases" && !c.fitted.includes("reporting_rate") ? words.options.reportingRate : null,
      s.name === "deaths" ? words.options.deathShares : null,
    ].filter((option) => option !== null);
    // not fitted by its distance alone (retest on production, 2026-12-12: a curve 21 times the mean count away with the
    // dispersion just above its smallest); with the dispersion at its smallest the note below says so
    const lost = (c.no_fit ?? []).includes(s.name) && !c.at_bound.includes(s.name === "cases" ? "dispersion" : "deaths_dispersion");
    notes.push(lost
      ? sentences([words.away[countsOf(s.name)](pct(s.error)), ...intervalOfNoFit, ...(options.length > 0 ? [words.consider(options)] : [])])
      : words.far[countsOf(s.name)](pct(s.error), options));
  }
  // test on real counts, 2026-12-12: two failed fits ended with the dispersion at its smallest and nothing said so
  for (const [name, flag] of [["cases", "dispersion"], ["deaths", "deaths_dispersion"]] as const) {
    if (!c.at_bound.includes(flag) || !series.some((s) => s.name === name)) continue;
    notes.push(sentences([words.scatter[countsOf(name)], ...intervalOfNoFit]));
  }
  // a fit that says its own values are not to be read: the notes that explain what the R0 means are left out beside it
  const unread = c.at_bound.includes("dispersion") || c.at_bound.includes("deaths_dispersion") || (c.no_fit ?? []).length > 0;
  for (const [name, skipped] of [["cases", c.skipped], ["deaths", c.deaths_skipped]] as const) {
    if (!skipped) continue;
    const first = words.leftOut[name];
    const days = c.period_days;
    if (skipped === 1) notes.push(days === 1 ? first.day : days === 7 ? first.week : first.ofDays(days));
    else notes.push(days === 1 ? first.days(skipped) : days === 7 ? first.weeks(skipped) : first.ofDaysPlural(skipped, days));
  }
  if (c.case_delay_days !== undefined && c.case_delay_days > 0) notes.push(inDays(words.caseDelay, c.case_delay_days, c.case_delay_sd_days));
  if (deaths) {
    const d = words.deaths;
    const share = c.deaths_of_symptomatic ? "symptomatic" : "infections";
    const taken = c.death_reporting_rate !== undefined && c.death_reporting_rate < 1 ? d.takenReported[share](pct(c.death_reporting_rate)) : d.taken[share];
    const delay = c.fitted.includes("death_delay") && c.death_delay_days !== undefined
      ? [inDays(d.delayFitted, c.death_delay_days, c.death_delay_sd_days), c.r0_low !== undefined ? d.bestR0Interval : d.best, ...(c.fitted.includes("start_day") ? [] : [d.firstDeaths]), d.noSuchDelay]
      : c.death_delay_days !== undefined && c.death_delay_days > 0
      ? [inDays(d.delaySet, c.death_delay_days, c.death_delay_sd_days)]
      : [both ? d.gapFixed : c.fitted.includes("seed") ? d.seedAbsorbs : d.r0TooLow];
    notes.push(sentences([taken, ...delay]));
  }
  if (c.at_bound.includes("death_delay")) notes.push(c.death_delay_days !== undefined && c.death_delay_days < 2 ? words.deathDelayEdge.shortest : words.deathDelayEdge.longest);
  // each of these edges has its own cause and remedy (test on real counts, 2026-12-12): a reporting rate at its floor, where
  // the fit made the outbreak as large as it can (Liberia's Ebola weeks of 2014: 0.1%, with 88% of the country infected), and
  // the R0 at the top of the search beside an immune share (Consett's measles of 1948 with 95% immune: 30)
  const rateAtFloor = c.at_bound.includes("reporting_rate") && c.reporting_rate <= RATE_FLOOR * 2;
  const r0AtTop = c.at_bound.includes("r0") && c.r0 > 1 && c.r_start !== undefined;
  // beside deaths the size of the outbreak is theirs, so a rate at its floor is not the levelling-off (review)
  if (rateAtFloor) notes.push(deaths ? words.rateFloor.besideDeaths(pct(c.reporting_rate)) : words.rateFloor.alone(pct(c.reporting_rate)));
  if (r0AtTop) notes.push(words.r0Top(rounded(c.r0), rounded(c.r_start!)));
  // the deaths' delay, the start day and the scatter at an edge have notes of their own, and so have the two edges above
  const edges = c.at_bound.filter((name) => !["death_delay", "start_day", "dispersion", "deaths_dispersion"].includes(name) && !(name === "reporting_rate" && rateAtFloor) && !(name === "r0" && r0AtTop));
  if (edges.length > 0) notes.push(words.edge.text(edges.map((name) => (Object.hasOwn(words.edge.names, name) ? words.edge.names[name as keyof typeof words.edge.names] : name))));
  if (c.at_bound.includes("start_day")) {
    // test on real counts, 2026-12-12: each edge of the start day has its own cause, and the remedy is the seed or the run's length
    // (one person and Liberia's counts from their 8th week: a 91-day run ended on day 28, its last, with an R0 of 2.63; half a year gave day 114 and 1.54)
    notes.push(c.start_day === 0 ? words.startDay.earliest : c.r0 < 1 ? words.startDay.latestFalling : words.startDay.latest);
  }
  if (!c.converged) notes.push(words.unsettled);
  if (c.start_search_cut) notes.push(typeof c.start_searches === "number" ? words.startSearchCut.counted(c.start_searches, c.start_day) : words.startSearchCut.uncounted(c.start_day));
  if (c.interval_note === "skipped" || c.interval_note === "at_bound" || c.interval_note === "too_few" || c.interval_note === "flat") notes.push(words.withoutInterval[c.interval_note]);
  if (c.fitted.includes("reporting_rate")) {
    const fitted = c.reporting_rate_low !== undefined && c.reporting_rate_high !== undefined ? words.rateFitted.withInterval(pct(c.reporting_rate_low), pct(c.reporting_rate_high)) : words.rateFitted.plain;
    notes.push(sentences([fitted, both ? words.rateFitted.besideDeaths : words.rateFitted.alone]));
  }
  if (c.r_start !== undefined && !r0AtTop && !unread && !rateAtFloor) {
    notes.push(c.r_start_low !== undefined && c.r_start_high !== undefined
      ? words.immune.withInterval(rounded(c.r0), rounded(c.r_start), rounded(c.r_start_low), rounded(c.r_start_high))
      : words.immune.plain(rounded(c.r0), rounded(c.r_start)));
  }
  if (c.seed_raised_to !== undefined && c.seed !== undefined) notes.push(words.seedRaised(pct(c.seed), pct(c.seed_raised_to)));
  if (c.stand_in === "well_mixed") notes.push(sentences([words.standIn.wellMixed, ...(c.lasting_contacts ? [words.standIn.lasting] : [])]));
  else if (c.stand_in === "compartmental") notes.push(words.standIn.compartmental);
  if (c.generation_days !== undefined && !unread && !rateAtFloor) notes.push(words.generation(rounded(c.generation_days, 1)));
  if (c.r0_low !== undefined) {
    const settings = [
      words.settings.infectiousPeriod,
      ...(c.fitted.includes("reporting_rate") || !series.some((s) => s.name === "cases") ? [] : [words.settings.reportingRate]),
      ...(deaths ? [words.settings.deathShare] : []),
    ];
    if (c.interval_method === "curvature") {
      // study of 2026-12-13: counts from runs as agents with every infection counted lie on a curve, and their intervals held the true R0 in 45 to 57% of series
      const near = series.filter((s) => (c.near_curve ?? []).includes(s.name));
      if (near.length > 0) notes.push(words.near[near.length === 1 ? countsOf(near[0].name) : "counts"]);
      notes.push(sentences([c.interval_df !== undefined ? words.normal.widened(c.interval_df) : words.normal.plain, words.normal.notCovered(settings)]));
    } else {
      // a run stored before 2026-12-13, whose interval was a sampler's
      const rough = c.interval_note === "fewer_draws" ? "fewerDraws" : c.interval_converged === false ? "unsettled" : "plain";
      notes.push(sentences([(c.interval_at_dispersion ? words.sampler.coversHeld : words.sampler.covers)[rough], words.sampler.notCovered(settings)]));
    }
  }
  return notes;
}

/** What the assistant reads after a run: the numbers without the curves, and the notes. */
export function calibrationTold(c: CalibrationResult) {
  const { days, observed: _o, expected: _e, expected_low: _l, expected_high: _h, deaths_observed: _do, deaths_expected: _de, deaths_expected_low: _dl, deaths_expected_high: _dh, seconds: _s, interval_draws: _n, ...rest } = c;
  void _o; void _e; void _l; void _h; void _do; void _de; void _dl; void _dh; void _s; void _n;
  return { ...rest, periods: days.length, summary: calibrationText(en, c), notes: calibrationNotes(en, c) };
}
