/**
 * What a calibration found (epichat/sim/calibrate.py), as the run's stats carry it, and the words for it: one line for a list, the
 * notes a reader needs beside the numbers, and the short form the assistant reads. Pure, so the chat, the panel and the report agree.
 */
import { en, type Catalogue } from "@/lib/i18n/catalogue/en";
import { fmtValue } from "@/lib/sim/pyformat";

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
const num = (v: number, digits = 2) => fmtValue(rounded(v, digits));
const pct = (v: number) => `${fmtValue(Number((v * 100).toPrecision(2)))}%`;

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

/** "8 days", or "on average 8 days (sd 3)" for a delay with a spread. */
const delayWords = (days: number, sd?: number | null): string => (sd ? `on average ${num(days, 1)} days (sd ${num(sd, 1)})` : `${num(days, 1)} days`);

/** What a reader needs beside the fitted numbers, most important first. */
export function calibrationNotes(c: CalibrationResult): string[] {
  const notes: string[] = [];
  const series = fittedSeries(en, c);
  const deaths = series.some((s) => s.name === "deaths");
  const both = series.length > 1;
  const intervalOfNoFit = c.interval_note === "no_fit" ? " No interval was made for it." : c.r0_low !== undefined ? " Its interval says nothing, however narrow." : "";
  for (const s of series) {
    if (s.error === null || s.error <= POOR_FIT) continue;
    const options = [
      // a shift in time moves the cases and the deaths together, so it cannot mend the deaths beside cases that fit
      !c.fitted.includes("seed") && !c.fitted.includes("start_day") && !(both && s.name === "deaths") ? "fitting the seed or the start day" : null,
      s.name === "cases" && !c.fitted.includes("reporting_rate") ? "checking the reporting rate" : null,
      s.name === "deaths" ? "checking the share of infections that die and the share of deaths reported" : null,
    ].filter(Boolean);
    const counts = both ? `${s.name === "cases" ? "case" : "death"} counts` : "counts";
    // not fitted by its distance alone (retest on production, 2026-12-12: a curve 21 times the mean count away with the
    // dispersion just above its smallest); with the dispersion at its smallest the note below says so
    const lost = (c.no_fit ?? []).includes(s.name) && !c.at_bound.includes(s.name === "cases" ? "dispersion" : "deaths_dispersion");
    notes.push(lost
      ? `The fitted curve is on average ${pct(s.error)} of the mean count away from the ${counts}: further than their own mean, which a curve that follows them is not. Take the R₀ as not fitted.${intervalOfNoFit}${options.length > 0 ? ` Consider ${options.join(", or ")}.` : ""}`
      : `The fitted curve is far from the ${counts} (on average ${pct(s.error)} of the mean count away), so this R₀ is not a good description of them${options.length > 0 ? `: consider ${options.join(", or ")}` : ""}.`);
  }
  // test on real counts, 2026-12-12: two failed fits ended with the dispersion at its smallest and nothing said so
  for (const [name, flag] of [["cases", "dispersion"], ["deaths", "deaths_dispersion"]] as const) {
    if (!c.at_bound.includes(flag) || !series.some((s) => s.name === name)) continue;
    notes.push(`The fit gave the ${both ? `${name === "cases" ? "case" : "death"} counts` : "counts"} the most scatter around its curve that the search allows, which is what a fit does when its curve does not follow the counts: take the R₀ as not fitted.${intervalOfNoFit}`);
  }
  // a fit that says its own values are not to be read: the notes that explain what the R0 means are left out beside it
  const unread = c.at_bound.includes("dispersion") || c.at_bound.includes("deaths_dispersion") || (c.no_fit ?? []).length > 0;
  for (const [name, skipped] of [["cases", c.skipped], ["deaths", c.deaths_skipped]] as const) {
    if (!skipped) continue;
    notes.push(`The first ${skipped === 1 ? periodWord(en, c.period_days, false) : `${skipped} ${periodWord(en, c.period_days, true)}`} of the ${name} ${skipped === 1 ? "was" : "were"} left out of the fit: with the delay, a ${name === "cases" ? "case" : "death"} reported then comes from an infection before the run starts, which the model does not have. To use ${skipped === 1 ? "it" : "them"}, fit the start day.`);
  }
  if (c.case_delay_days !== undefined && c.case_delay_days > 0) {
    notes.push(`A reported case was taken to come ${delayWords(c.case_delay_days, c.case_delay_sd_days)} after the infection, as set; the run's own curves count an infection on the day it happens, so they are that much earlier than the reported cases.`);
  }
  if (deaths) {
    const reported = c.death_reporting_rate !== undefined && c.death_reporting_rate < 1 ? `, and ${pct(c.death_reporting_rate)} of deaths as reported` : "";
    const share = c.deaths_of_symptomatic ? "the share of symptomatic infections that die" : "the share of infections that die";
    const delay = c.fitted.includes("death_delay") && c.death_delay_days !== undefined
      ? `and the time from then to the reported death was fitted with the R₀, from the gap between the cases and the deaths: ${delayWords(c.death_delay_days, c.death_delay_sd_days)}, a spread that was set as a share of the mean and not fitted. It is the best-fitting value and has no interval${c.r0_low !== undefined ? "; the R₀'s interval is made at that delay" : ""}.${c.fitted.includes("start_day") ? "" : " It is read from the first deaths too, so it holds only if the counts begin with the outbreak: for counts that begin later, fit the start day as well (fit_start), or the delay comes out too short."} The run's own curve of deaths has no such delay, so it is that much earlier than the reported one`
      : c.death_delay_days !== undefined && c.death_delay_days > 0
      ? `and a reported death was taken to come ${delayWords(c.death_delay_days, c.death_delay_sd_days)} after that, as set; the run's own curve of deaths has no such delay, so it is that much earlier than the reported one`
      : both
      ? "so the model fixes the gap between the cases and the deaths; where real deaths come later than that, the deaths fit poorly: give the delay (death_delay_days) or have it fitted (fit_death_delay)"
      : c.fitted.includes("seed") ? "where real deaths come later, the fitted seed absorbs the delay (it is then smaller than the true one)" : "where real deaths come later, the fitted R₀ is too low unless the delay is given (death_delay_days) or the seed is fitted too, which absorbs it";
    notes.push(`The deaths are fitted with ${share} taken as set${reported}: the deaths cannot tell a larger epidemic from a deadlier disease, so an error in that share moves the fitted R₀. In the model a death comes at the end of the infectious period, ${delay}.`);
  }
  if (c.at_bound.includes("death_delay")) {
    notes.push(c.death_delay_days !== undefined && c.death_delay_days < 2
      ? "The fitted delay of the reported deaths is the shortest the search allows (a day): the reported deaths come as early as the model's own deaths, or earlier, so the counts give no delay. Check that the cases and the deaths are of the same periods, and the infectious period, since the model's deaths fall at its end."
      : "The fitted delay of the reported deaths is the longest the search allows: the reported deaths come later than the model can place them, so check that the cases and the deaths are of the same periods.");
  }
  // each of these edges has its own cause and remedy (test on real counts, 2026-12-12): a reporting rate at its floor, where
  // the fit made the outbreak as large as it can (Liberia's Ebola weeks of 2014: 0.1%, with 88% of the country infected), and
  // the R0 at the top of the search beside an immune share (Consett's measles of 1948 with 95% immune: 30)
  const rateAtFloor = c.at_bound.includes("reporting_rate") && c.reporting_rate <= RATE_FLOOR * 2;
  const r0AtTop = c.at_bound.includes("r0") && c.r0 > 1 && c.r_start !== undefined;
  if (rateAtFloor) notes.push(deaths
    // beside deaths the size of the outbreak is theirs, so a rate at its floor is not the levelling-off (review)
    ? `The fitted reporting rate is the lowest the search allows (${pct(c.reporting_rate)}): beside the deaths, which set the size of the outbreak through the share of infections that die, the cases come out as a far smaller part of it than is plausible. Do not read the reporting rate from this fit; check the share of infections that die (set too low, it makes the outbreak too large) and that the cases and the deaths are of the same outbreak and periods.`
    : `The fitted reporting rate is the lowest the search allows (${pct(c.reporting_rate)}): the fit made the outbreak as large as it can. That is this model's only way to bend a curve that levels off, by susceptible people running short, so do not read the reporting rate, the size of the outbreak or the R₀ from this fit. Give a reporting rate, or leave out the periods where the counts level off.`);
  if (r0AtTop) notes.push(`The fitted R₀ is the highest the search allows (${num(c.r0)}). With the share immune at the start as set, that is an R at the start of ${num(c.r_start!)}, and the counts ask for at least that much, so with this immune share the R₀ would be higher still. Check the share immune at the start: a lower share gives the same R at the start with a lower R₀.`);
  const edges = c.at_bound.filter((name) => !["death_delay", "start_day", "dispersion", "deaths_dispersion"].includes(name) && !(name === "reporting_rate" && rateAtFloor) && !(name === "r0" && r0AtTop));
  if (edges.length > 0) {
    const names = edges.map((name) => ({ r0: "R₀", reporting_rate: "reporting rate", seed: "seed", start_day: "start day" })[name] ?? name);
    notes.push(`The fitted ${names.join(" and ")} ${names.length > 1 ? "are" : "is"} at the edge of the range searched: the counts do not pin ${names.length > 1 ? "them" : "it"} down with the other settings as they are.`);
  }
  if (c.at_bound.includes("start_day")) {
    // test on real counts, 2026-12-12: each edge of the start day has its own cause, and the remedy is the seed or the run's length
    // (one person and Liberia's counts from their 8th week: a 91-day run ended on day 28, its last, with an R0 of 2.63; half a year gave day 114 and 1.54)
    notes.push(c.start_day === 0
      ? "The fitted start day is day 0, the earliest there is: the model starts where the counts begin. Either the counts begin with the outbreak itself, or the seed is more than the outbreak had by then: a smaller seed (the outbreak's first cases) lets the fit place the counts later."
      : c.r0 < 1
        ? "The fitted start day is the latest the run's length allows, and the fitted R₀ is below 1: the model can only fall from its seed towards the counts, so the seed is more than the outbreak had when the counts began. Set the seed to the outbreak's first cases and fit again."
        : "The fitted start day is the latest the run's length allows: by then the model has not grown from its seed to the first counts, so the fitted R₀ is pushed up. A longer run gives the fit the days it needs.");
  }
  if (!c.converged) notes.push("The search did not settle on one best value, so the fitted numbers may not be the best fit.");
  if (c.start_search_cut) notes.push(`The search for the start day was stopped for time after ${c.start_searches ?? "some"} tries, so day ${c.start_day} may be a few days off.`);
  if (c.interval_note === "skipped") notes.push("No interval: each run of this scenario's model is slow, and the interval needs thousands of runs.");
  if (c.interval_note === "at_bound") notes.push("No interval: a fitted value is at the edge of the range searched, and an interval cannot be read there.");
  if (c.interval_note === "too_few") notes.push("No interval: there are no more counts than values fitted to them, so the curve can go through every count and nothing is left to judge it by.");
  if (c.interval_note === "flat") notes.push("No interval: around the best fit the counts do not pin the fitted values down enough to read one, or the search stopped short of the best fit.");
  if (c.fitted.includes("reporting_rate")) {
    const range = c.reporting_rate_low !== undefined && c.reporting_rate_high !== undefined ? ` (95% interval ${pct(c.reporting_rate_low)} to ${pct(c.reporting_rate_high)})` : "";
    notes.push(both
      ? `The reporting rate was fitted with the R₀${range}. The deaths set the size of the epidemic, so it is as good as the share of infections that die: if that share is half the true one, the fitted reporting rate is half too.`
      : `The reporting rate was fitted with the R₀${range}. The counts of one wave say little about it, so read it as weakly determined; a known reporting rate gives a firmer R₀.`);
  }
  if (c.r_start !== undefined && !r0AtTop && !unread && !rateAtFloor) {
    const range = c.r_start_low !== undefined && c.r_start_high !== undefined ? ` (95% interval ${num(c.r_start_low)} to ${num(c.r_start_high)})` : "";
    notes.push(`With the share immune at the start as set, the fitted R₀ of ${num(c.r0)} is an R at the start of ${num(c.r_start)}${range}: the R₀ times the share still susceptible. The counts fix that R far more firmly than the R₀ itself, since the same counts with another immune share give another R₀, so the R₀ is only as good as the immune share.`);
  }
  if (c.seed_raised_to !== undefined && c.seed !== undefined) {
    notes.push(`The fitted share infected on day 0 (${pct(c.seed)}) is less than one agent, so the run started with one agent (${pct(c.seed_raised_to)}): more agents, or a compartmental run, would start with the fitted share.`);
  }
  if (c.stand_in === "well_mixed") {
    notes.push(`The fit was made on a compartmental model with well-mixed contact at the same R₀, because a fit needs thousands of runs; the run itself is as agents on the scenario's own network at the fitted R₀, so its curve can differ somewhat from the fitted one.${c.lasting_contacts ? " With contacts that last for days a run spreads less than its R₀ says, so expect the run below the counts." : ""}`);
  }
  else if (c.stand_in === "compartmental") notes.push("The fit was made on the scenario as a compartmental model, because a fit needs thousands of runs; the run itself is as agents at the fitted R₀.");
  if (c.generation_days !== undefined && !unread && !rateAtFloor) {
    notes.push(`The R₀ is read from how fast the counts change and from the time between one infection and the next, which in this model averages about ${num(c.generation_days, 1)} days. Where the disease's serial interval is known to differ, the R₀ differs with it: for counts that grow, a shorter time means a lower R₀.`);
  }
  if (c.r0_low !== undefined) {
    const settings = `the infectious period${c.fitted.includes("reporting_rate") || !series.some((s) => s.name === "cases") ? "" : ", the reporting rate"}${deaths ? ", the share of infections that die" : ""} or the other settings`;
    if (c.interval_method === "curvature") {
      // study of 2026-12-13: counts from runs as agents with every infection counted lie on a curve, and their intervals held the true R0 in 45 to 57% of series
      const near = series.filter((s) => (c.near_curve ?? []).includes(s.name));
      if (near.length > 0) {
        const counts = both && near.length === 1 ? `${near[0].name === "cases" ? "case" : "death"} counts` : "counts";
        notes.push(`The ${counts} lie almost on the fitted curve, so the interval is narrow. Its only uncertainty is the distance of the counts from the curve: chance in the epidemic itself (who happens to infect whom) is not in it, and for counts this smooth that is the larger part. In tests on counts from simulated outbreaks, such an interval held the true R₀ about half the time, so take the R₀ as less certain than the interval says.`);
      }
      const widened = c.interval_df !== undefined ? `, widened as Student's t does for ${c.interval_df} ${c.interval_df === 1 ? "count" : "counts"} beyond the values fitted to them` : "";
      notes.push(`The interval is a normal approximation around the best fit${widened}. It covers the scatter of the counts around this model, with the amount of scatter taken as fitted. It does not cover chance in the epidemic itself, doubt about the model, ${settings}.`);
    } else {
      // a run stored before 2026-12-13, whose interval was a sampler's
      const rough = c.interval_note === "fewer_draws" ? " and is approximate (made with fewer draws, because each run of this scenario's model is slow)" : c.interval_converged === false ? " and is approximate (its sampler had not fully settled)" : "";
      notes.push(`The interval covers the scatter of the counts around this model${c.interval_at_dispersion ? `, with the amount of scatter taken as fitted${rough ? "," : ""}` : ""}${rough}. It does not cover doubt about the model itself, ${settings}.`);
    }
  }
  return notes;
}

/** What the assistant reads after a run: the numbers without the curves, and the notes. */
export function calibrationTold(c: CalibrationResult) {
  const { days, observed: _o, expected: _e, expected_low: _l, expected_high: _h, deaths_observed: _do, deaths_expected: _de, deaths_expected_low: _dl, deaths_expected_high: _dh, seconds: _s, interval_draws: _n, ...rest } = c;
  void _o; void _e; void _l; void _h; void _do; void _de; void _dl; void _dh; void _s; void _n;
  return { ...rest, periods: days.length, summary: calibrationText(en, c), notes: calibrationNotes(c) };
}
