import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FitChart } from "@/components/FitChart";
import type { PreviousRun } from "@/lib/db/runs";
import { composeReport } from "@/lib/report/compose";
import { calibrationNotes, calibrationSetting, calibrationText, calibrationTold, fittedR0Text, periodWord, type CalibrationResult } from "@/lib/sim/calibration";
import { posteriorNote } from "@/lib/sim/headline";
import { approxR0, calibrationSkipped, validateParams, type SimParams } from "@/lib/sim/params";
import { toAgentUnits, toPeopleUnits } from "@/lib/sim/units";
import { parameterGroups } from "@/lib/client/parameters";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { englishOf, englishShown, renderIn } from "../helpers/i18n";
import { FIT_BRANCHES } from "../helpers/screens";
import { describeField } from "@/lib/client/format";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { runSimulation } from "@/lib/tools/runSimulation";
import { FIXTURE } from "../report/fixture";
import { makeDeps } from "./helpers";

/** Calibration design, 2026-12-08: R0 fitted to reported cases over time (epichat/sim/calibrate.py). */
const NOW = new Date("2026-12-08T12:00:00Z");
const CASES = [3, 8, 20, 45, 110, 240, 420, 610, 580, 390, 210, 100];
const found = (over: Partial<CalibrationResult> = {}): CalibrationResult => ({
  r0: 1.812, r0_before: 3, r0_low: 1.78, r0_high: 1.84, interval_converged: true, reporting_rate: 0.3, start_day: 0, period_days: 7, population: 200_000, dispersion: 9.1,
  fitted: ["r0"], converged: true, stand_in: null, at_bound: [], days: CASES.map((_, i) => i * 7), observed: CASES, expected: CASES.map((v) => v * 1.1),
  expected_low: CASES.map((v) => v), expected_high: CASES.map((v) => v * 1.2), error: 0.1, ...over,
});
const error = (input: unknown) => { const r = validateParams(input); return r.ok ? null : r.error; };
const v2 = (run: Record<string, unknown>, rest: Record<string, unknown> = {}) => ({ schema_version: 2, ...rest, run: { sim_dur_years: 0.5, ...run } });

describe("the calibration in the schema", () => {
  it("takes weekly counts with its defaults", () => {
    const r = validateParams(v2({ calibration: { cases: CASES } }));
    expect(r.ok && r.params.run.calibration).toEqual({ cases: CASES, deaths: null, death_reporting_rate: 1, death_delay_days: 0, death_delay_sd_days: null, fit_death_delay: false, case_delay_days: 0, case_delay_sd_days: null, period_days: 7, start_day: 0, population: null, seed_people: null, reporting_rate: 1, fit_reporting_rate: false, fit_seed: false, fit_start: false, interval: true });
    expect(validateParams({ schema_version: 2 })).toMatchObject({ ok: true, params: { run: { calibration: null } } });
  });
  it("refuses what the service would refuse, in its words", () => {
    expect(error(v2({ calibration: { cases: [1, 2, 3] } }))).toBeTruthy();
    expect(error(v2({ calibration: { cases: [0, 0, 5, 9] } }))).toContain("needs at least 3 periods with cases");
    expect(error(v2({ calibration: { cases: [5, -1, 5, 9] } }))).toContain("each must be 0 or more");
    expect(error(v2({ calibration: { cases: CASES, fit_seed: true, fit_start: true } }))).toContain("not both");
    expect(error(v2({ calibration: { cases: CASES, start_day: 120 } }))).toContain("the counts cover 84 days from day 120, past the end of the simulation (182 days)");
    expect(error(v2({ calibration: { cases: CASES, start_day: 120, fit_start: true } }))).toBeNull();
    expect(error(v2({ calibration: { cases: CASES } }, { disease: { seed: { mode: "fraction", value: 0.001, day: 90 } } }))).toContain("the seeding (day 90) is after the counts end (day 84)");
    expect(error(v2({ calibration: { cases: CASES }, fit: { target: "attack_rate", value: 0.3 } }))).toContain("were both given");
    expect(error(v2({ calibration: { cases: CASES, fit_seed: true } }, { disease: { seed: { mode: "fraction", value: 0.001, day: 5 } } }))).toContain("disease.seed.day must be 0");
    expect(error(v2({ calibration: { cases: CASES } }, { disease: { library: "covid", r0_target: 2.5 } }))).toContain("not available with a library disease");
    expect(error(v2({ calibration: { cases: CASES }, solver: "abm" }, { interventions: [{ type: "treatment", delay_days: 2, coverage: 0.5 }] }))).toContain("cannot delay a treatment");
    expect(error(v2({ calibration: { cases: CASES }, solver: "abm" }, { network: { network_type: "hybrid" }, interventions: [{ type: "contact_reduction", layer: "school", scale: 0.5 }] }))).toContain("takes layer 'all' here");
  });
  it("goes to the service with the people the counts are of, and the counts unscaled", () => {
    const made = validateParams(v2({ n_agents: 10_000, calibration: { cases: CASES } }));
    if (!made.ok) throw new Error(made.error);
    const p = made.params;
    const sent = toAgentUnits(p, 20);
    expect(sent.run.calibration).toMatchObject({ population: 200_000, cases: CASES, seed_people: null });
    expect(toPeopleUnits(sent, 20, p).run.calibration?.population).toBeNull();
    // a seed count goes beside them in people: the run's own is rounded to agents (5 people are one agent of 20)
    const counted = validateParams(v2({ n_agents: 10_000, solver: "abm", calibration: { cases: CASES } }, { disease: { model: "sir", seed: { mode: "count", value: 5, day: 0 } } }));
    if (!counted.ok) throw new Error(counted.error);
    const ran = toAgentUnits(counted.params, 20);
    expect([ran.disease.seed.value, ran.run.calibration?.seed_people]).toEqual([1, 5]);
    expect(toPeopleUnits(ran, 20, counted.params).run.calibration?.seed_people).toBeNull();
  });
  it("keeps a fitted seed as the run's share, not the count that was configured", () => {
    const base = validateParams(v2({ n_agents: 200_000, solver: "ode", calibration: { cases: CASES, fit_seed: true } }, { disease: { model: "sir", seed: { mode: "count", value: 30, day: 0 } } }));
    if (!base.ok) throw new Error(base.error);
    const ran = { ...base.params, disease: { ...base.params.disease, seed: { mode: "fraction" as const, value: 0.0004, day: 0 } } };
    expect(toPeopleUnits(ran, 1.37, base.params).disease.seed).toEqual({ mode: "fraction", value: 0.0004, day: 0 });
  });
});

describe("the words for a calibration", () => {
  it("states the R0 with its interval and what else was fitted", () => {
    expect(calibrationText(en, found())).toBe("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases");
    expect(calibrationText(en, found({ r0_low: undefined, r0_high: undefined, period_days: 1, fitted: ["r0", "seed", "reporting_rate"], seed: 0.00052 })))
      .toBe("R₀ 1.81 fitted to 12 days of reported cases, with reporting rate 30% and 0.052% infected on day 0 fitted too");
    expect(calibrationSetting(en, { cases: CASES, period_days: 7, start_day: 14, reporting_rate: 0.3, fit_reporting_rate: false, fit_seed: true, fit_start: false }))
      .toBe("12 weeks of reported cases from day 14 (2,736 in all), 30% of infections reported; also fitted: the seed");
  });
  it("notes only the interval's meaning on a clean fit", () => {
    const notes = calibrationNotes(en, found());
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("does not cover doubt about the model itself, the infectious period, the reporting rate");
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined }))).toEqual([]);
  });
  it("says when the fit is poor, at a bound, weakly determined or made on a stand-in", () => {
    const notes = calibrationNotes(en, found({ error: 0.8, at_bound: ["r0"], converged: false, fitted: ["r0", "reporting_rate"], reporting_rate_low: 0.2, reporting_rate_high: 0.4, stand_in: "well_mixed", interval_converged: false })).join("\n");
    expect(notes).toContain("far from the counts (on average 80% of the mean count away)");
    expect(notes).toContain("consider fitting the seed or the start day");
    expect(notes).toContain("The fitted R₀ is at the edge of the range searched");
    expect(notes).toContain("did not settle");
    expect(notes).toContain("reporting rate was fitted with the R₀ (95% interval 20% to 40%)");
    expect(notes).toContain("well-mixed contact at the same R₀");
    expect(notes).toContain("approximate (its sampler had not fully settled)");
    const slow = calibrationNotes(en, found({ interval_note: "fewer_draws", start_search_cut: true, start_searches: 7, start_day: 12, at_bound: ["start_day"], stand_in: "well_mixed", lasting_contacts: true })).join(" ");
    expect(slow).toContain("approximate (made with fewer draws");
    expect(slow).toContain("stopped for time after 7 tries, so day 12 may be a few days off");
    // each edge of the start day has its own cause (test on real counts, 2026-12-12)
    expect(slow).toContain("The fitted start day is the latest the run's length allows: by then the model has not grown from its seed to the first counts, so the fitted R₀ is pushed up. A longer run gives the fit the days it needs.");
    expect(slow).not.toContain("at the edge of the range searched");
    const late = calibrationNotes(en, found({ r0: 0.86, start_day: 70, fitted: ["r0", "start_day"], at_bound: ["start_day"] })).join(" ");
    expect(late).toContain("the fitted R₀ is below 1: the model can only fall from its seed towards the counts, so the seed is more than the outbreak had when the counts began");
    const early = calibrationNotes(en, found({ start_day: 0, fitted: ["r0", "start_day"], at_bound: ["r0", "start_day"] })).join(" ");
    expect(early).toContain("The fitted R₀ is at the edge of the range searched");
    expect(early).toContain("The fitted start day is day 0, the earliest there is: the model starts where the counts begin. Either the counts begin with the outbreak itself, or the seed is more than the outbreak had by then");
    expect(slow).toContain("expect the run below the counts");
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined, interval_note: "skipped" }))).toEqual([expect.stringContaining("No interval")]);
    expect(calibrationNotes(en, found({ seed: 0.00002, seed_raised_to: 0.0002, fitted: ["r0", "seed"], stand_in: "compartmental" })).join("\n")).toMatch(/less than one agent[\s\S]*as a compartmental model/);
  });
  it("says what a fitted value at its limit means, each by its cause", () => {
    // test on real counts, 2026-12-12: a failed fit ends with the most scatter the search allows
    const scattered = calibrationNotes(en, found({ error: 3.2, dispersion: 0.5, at_bound: ["dispersion"] })).join("\n");
    expect(scattered).toContain("The fit gave the counts the most scatter around its curve that the search allows");
    expect(scattered).toContain("take the R₀ as not fitted. Its interval says nothing, however narrow.");
    expect(scattered).not.toContain("at the edge of the range searched");
    // the engine makes no interval for such a fit, and the notes on what the R0 means are left out beside it
    const none = calibrationNotes(en, found({ error: 3.2, dispersion: 0.5, at_bound: ["dispersion"], r0_low: undefined, r0_high: undefined, interval_note: "no_fit", r_start: 0.4, generation_days: 16.4 })).join("\n");
    expect(none).toContain("take the R₀ as not fitted. No interval was made for it.");
    expect(none).not.toMatch(/No interval: each run|The counts fix that R|The R₀ is read from how fast/);
    // a curve far from the counts with the dispersion not at its smallest is not fitted either (Niamey on production: 0.57, 21 times away)
    const far = calibrationNotes(en, found({ error: 20.6, dispersion: 0.571, at_bound: [], no_fit: ["cases"], r0_low: undefined, r0_high: undefined, interval_note: "no_fit", r_start: 3.6, generation_days: 16.4 })).join("\n");
    expect(far).toContain("The fitted curve is on average 2,100% of the mean count away from the counts: further than their own mean, which a curve that follows them is not. Take the R₀ as not fitted. No interval was made for it. Consider fitting the seed or the start day, or checking the reporting rate.");
    expect(far).not.toMatch(/The fitted curve is far from|the most scatter around its curve|No interval: each run|The counts fix that R|The R₀ is read from how fast/);
    // asked for without an interval, nothing is said of one
    expect(calibrationNotes(en, found({ error: 1.2, at_bound: [], no_fit: ["cases"], fitted: ["r0", "seed"], r0_low: undefined, r0_high: undefined })).join("\n")).toContain("120% of the mean count away from the counts: further than their own mean, which a curve that follows them is not. Take the R₀ as not fitted. Consider checking the reporting rate.");
    // a series with both signs, as the engine now records it: the note on a poor fit and the note on the scatter, once each
    const bothSigns = calibrationNotes(en, found({ error: 3.2, dispersion: 0.5, at_bound: ["dispersion"], no_fit: ["cases"], r0_low: undefined, r0_high: undefined, interval_note: "no_fit" })).join("\n");
    expect(bothSigns.match(/as not fitted/g)).toHaveLength(1);
    expect(bothSigns).toContain("The fitted curve is far from the counts (on average 320% of the mean count away)");
    expect(bothSigns).toContain("the most scatter around its curve that the search allows");
    // the deaths named beside the cases
    const lostDeaths = calibrationNotes(en, found({ series: ["cases", "deaths"], deaths_observed: CASES, deaths_expected: CASES.map((v) => v * 4), deaths_error: 3, at_bound: [], no_fit: ["deaths"], interval_note: "no_fit", r0_low: undefined, r0_high: undefined })).join("\n");
    expect(lostDeaths).toContain("300% of the mean count away from the death counts: further than their own mean");
    expect(lostDeaths).toContain("Consider checking the share of infections that die and the share of deaths reported.");
    expect(lostDeaths).not.toContain("away from the case counts");
    const deaths = calibrationNotes(en, found({ series: ["cases", "deaths"], deaths_observed: CASES, deaths_expected: CASES, deaths_error: 0.1, at_bound: ["deaths_dispersion"] })).join("\n");
    expect(deaths).toContain("The fit gave the death counts the most scatter");
    // a reporting rate at its floor: the outbreak made as large as it can be (Liberia: 0.1%, 88% of the country infected)
    const floor = calibrationNotes(en, found({ fitted: ["r0", "reporting_rate", "seed"], reporting_rate: 0.001, at_bound: ["reporting_rate"] })).join("\n");
    expect(floor).toContain("The fitted reporting rate is the lowest the search allows (0.1%): the fit made the outbreak as large as it can");
    expect(floor).toContain("do not read the reporting rate, the size of the outbreak or the R₀ from this fit");
    expect(floor).not.toContain("at the edge of the range searched");
    expect(calibrationNotes(en, found({ fitted: ["r0", "reporting_rate"], reporting_rate: 0.001, at_bound: ["reporting_rate"], r_start: 1.2, generation_days: 11.9 })).join("\n")).not.toMatch(/The counts fix that R|The R₀ is read from how fast/);
    // beside deaths the outbreak's size is theirs, so the cause is another
    const beside = calibrationNotes(en, found({ series: ["cases", "deaths"], deaths_observed: CASES, deaths_expected: CASES, deaths_error: 0.1, fitted: ["r0", "reporting_rate"], reporting_rate: 0.001, at_bound: ["reporting_rate"] })).join("\n");
    expect(beside).toContain("check the share of infections that die (set too low, it makes the outbreak too large)");
    expect(beside).not.toContain("bend a curve that levels off");
    // the top of the reporting rate keeps the general words
    expect(calibrationNotes(en, found({ fitted: ["r0", "reporting_rate"], reporting_rate: 1, at_bound: ["reporting_rate"] })).join("\n")).toContain("The fitted reporting rate is at the edge of the range searched");
    // the R0 at the top beside an immune share (Consett with 95% immune: 30, an R at the start of 1.5)
    const top = calibrationNotes(en, found({ r0: 30, r0_low: 27, r0_high: 30, r_start: 1.5, r_start_low: 1.35, r_start_high: 1.5, at_bound: ["r0"] })).join("\n");
    expect(top).toContain("The fitted R₀ is the highest the search allows (30). With the share immune at the start as set, that is an R at the start of 1.5, and the counts ask for at least that much");
    expect(top).toContain("Check the share immune at the start");
    expect(top).not.toContain("at the edge of the range searched");
    expect(top).not.toContain("The counts fix that R far more firmly");
    // without an immune share, and at the bottom, the general words
    expect(calibrationNotes(en, found({ r0: 30, at_bound: ["r0"] })).join("\n")).toContain("The fitted R₀ is at the edge of the range searched");
    expect(calibrationNotes(en, found({ r0: 0.2, r_start: 0.02, at_bound: ["r0"] })).join("\n")).toContain("The fitted R₀ is at the edge of the range searched");
  });
  it("gives the R at the start beside an immune share, and the time between infections the R0 was read with", () => {
    const immune = calibrationNotes(en, found({ r0: 21.5, r0_low: 13.3, r0_high: 22.8, r_start: 2.15, r_start_low: 1.33, r_start_high: 2.28, generation_days: 16.4 }));
    expect(immune.join("\n")).toContain("the fitted R₀ of 21.5 is an R at the start of 2.15 (95% interval 1.33 to 2.28): the R₀ times the share still susceptible");
    expect(immune.join("\n")).toContain("so the R₀ is only as good as the immune share");
    expect(immune.join("\n")).toContain("which in this model averages about 16.4 days. Where the disease's serial interval is known to differ");
    expect(immune.join("\n")).toContain("for counts that grow, a shorter time means a lower R₀");
    // the note on the time between infections comes just before the interval's, which stays last
    expect(immune[immune.length - 1]).toContain("The interval covers the scatter of the counts around this model. It does not cover");
    expect(calibrationNotes(en, found({ interval_at_dispersion: true })).join("\n")).toContain("The interval covers the scatter of the counts around this model, with the amount of scatter taken as fitted. It does not cover");
    expect(calibrationNotes(en, found({ interval_at_dispersion: true, interval_converged: false })).join("\n")).toContain("taken as fitted, and is approximate (its sampler had not fully settled). It does not cover");
    expect(immune[immune.length - 2]).toContain("The R₀ is read from how fast the counts change");
    expect(calibrationTold(found({ r_start: 2.15, generation_days: 16.4 }))).toMatchObject({ r_start: 2.15, generation_days: 16.4 });
  });
  it("says how the interval was made, what it leaves out, and why there is none", () => {
    // since 2026-12-13 the interval is read from the curvature of the likelihood at the best fit, with Student's t
    const made = calibrationNotes(en, found({ interval_converged: undefined, interval_method: "curvature", interval_df: 11 }));
    expect(made[made.length - 1]).toBe("The interval is a normal approximation around the best fit, widened as Student's t does for 11 counts beyond the values fitted to them. It covers the scatter of the counts around this model, with the amount of scatter taken as fitted. It does not cover chance in the epidemic itself, doubt about the model, the infectious period, the reporting rate or the other settings.");
    expect(made.join("\n")).not.toContain("sampler");
    expect(calibrationNotes(en, found({ interval_method: "curvature", interval_df: 1 })).join("\n")).toContain("for 1 count beyond the values fitted");
    // counts that lie on the curve: the interval is narrow and chance in the epidemic is the larger part (study of 2026-12-13)
    const near = calibrationNotes(en, found({ interval_method: "curvature", interval_df: 11, near_curve: ["cases"] }));
    expect(near[near.length - 2]).toContain("The counts lie almost on the fitted curve, so the interval is narrow.");
    expect(near[near.length - 2]).toContain("held the true R₀ about half the time, so take the R₀ as less certain than the interval says");
    expect(near[near.length - 1]).toContain("The interval is a normal approximation");
    const deaths = { deaths_observed: CASES, deaths_expected: CASES, deaths_error: 0.01, series: ["cases", "deaths"] as ("cases" | "deaths")[] };
    expect(calibrationNotes(en, found({ ...deaths, interval_method: "curvature", near_curve: ["deaths"] })).join("\n")).toContain("The death counts lie almost on the fitted curve");
    expect(calibrationNotes(en, found({ ...deaths, interval_method: "curvature", near_curve: ["cases", "deaths"] })).join("\n")).toContain("The counts lie almost on the fitted curve");
    // without an interval there is nothing to qualify
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined, near_curve: ["cases"], interval_method: undefined })).join("\n")).not.toContain("lie almost on");
    // no interval, each by its cause
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined, interval_note: "at_bound", at_bound: ["r0"] })).join("\n")).toContain("No interval: a fitted value is at the edge of the range searched, and an interval cannot be read there.");
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined, interval_note: "too_few" }))).toEqual(["No interval: there are no more counts than values fitted to them, so the curve can go through every count and nothing is left to judge it by."]);
    expect(calibrationNotes(en, found({ r0_low: undefined, r0_high: undefined, interval_note: "flat" }))).toEqual(["No interval: around the best fit the counts do not pin the fitted values down enough to read one, or the search stopped short of the best fit."]);
    // what the assistant is told carries the method and the flag
    expect(calibrationTold(found({ interval_method: "curvature", interval_df: 11, near_curve: ["cases"] }))).toMatchObject({ interval_method: "curvature", interval_df: 11, near_curve: ["cases"] });
  });
  it("gives the assistant the numbers and notes without the curves", () => {
    const told = calibrationTold(found());
    expect(told).toMatchObject({ r0: 1.812, periods: 12, summary: expect.stringContaining("R₀ 1.81") });
    expect(told).not.toHaveProperty("observed");
    expect(told).not.toHaveProperty("expected_low");
  });
  it("keeps what each stage of the fit took out of what the assistant is told", () => {
    const told = calibrationTold(found({ seconds: { search: 28.8, fit: 7.1, interval: 24.2 }, interval_draws: 4000 }));
    expect(told).not.toHaveProperty("seconds");
    expect(told).not.toHaveProperty("interval_draws");
    expect(told).toMatchObject({ r0: 1.812, periods: 12 });
  });
});

describe("configure_simulation with a calibration", () => {
  const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
  it("sets it, changes one setting keeping the counts, and clears it", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5, calibration: { cases: CASES, reporting_rate: 0.3 } });
    expect(out.isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ cases: CASES, reporting_rate: 0.3, period_days: 7, fit_seed: false, population: null });
    expect(JSON.parse(out.content).applied.calibration).toEqual({ cases: "12 counts", reporting_rate: 0.3 });
    expect(describeField(en, "calibration", { cases: "12 counts", reporting_rate: 0.3, fit_seed: true })).toEqual({ label: "Calibration", value: "12 counts, 30% of infections reported, fitting the seed" });
    expect(describeField(en, "calibration", null).value).toBe("ended");
    await run(deps, { calibration: { fit_seed: true } });
    expect(deps.scenario.params!.run.calibration).toMatchObject({ cases: CASES, reporting_rate: 0.3, fit_seed: true });
    await run(deps, { calibration: null });
    expect(deps.scenario.params!.run.calibration).toBeNull();
  });
  it("refuses counts it cannot fit and leaves the scenario as it was", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5 });
    const few = await run(deps, { calibration: { cases: [1, 2] } });
    expect(few.content).toMatch(/^CONFIG ERROR: calibration: cases/);
    const long = await run(deps, { calibration: { cases: Array.from({ length: 40 }, () => 5) } });
    expect(long.content).toMatch(/CONFIG ERROR[\s\S]*past the end of the simulation/);
    expect(deps.scenario.params!.run.calibration).toBeNull();
  });
  it("takes a null field as one not given, and refuses a field it does not know or counts beyond the people", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5, calibration: { cases: CASES, reporting_rate: 0.3, period_days: null, start_day: null } });
    expect(deps.scenario.params!.run.calibration).toMatchObject({ period_days: 7, start_day: 0, reporting_rate: 0.3 });
    expect((await run(deps, { calibration: { fit_seeds: true } })).content).toMatch(/CONFIG ERROR: calibration: unknown field fit_seeds; it takes cases, deaths, death_reporting_rate, death_delay_days, death_delay_sd_days, case_delay_days, case_delay_sd_days, period_days/);
    expect((await run(deps, { calibration: { population: 5 } })).content).toContain("unknown field population");
    const many = await run(deps, { n_agents: 2000, calibration: { reporting_rate: 1 } });
    expect(many.content).toMatch(/CONFIG ERROR: calibration: the counts add up to 2,736 infections at the reporting rate given, more than the 2,000 people in the run/);
    expect(deps.scenario.params!.run.calibration).toMatchObject({ reporting_rate: 0.3 });
  });
  it("does not end on a change of interventions when its settings changed since the run", async () => {
    const first = makeDeps();
    await run(first, { disease: "influenza", model: "sir", r0: 3, sim_dur_years: 0.5, calibration: { cases: CASES, reporting_rate: 0.3 } });
    const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 182, calibration: found() };
    const previous = { id: "run-1", effectiveParams: first.scenario.params!, stats, statsAgents: stats, popScale: 1, diagnostics: [] } as unknown as PreviousRun;
    const deps = makeDeps({ scenario: first.scenario, previousRun: previous });
    deps.scenario.hasRun = true;
    await run(deps, { calibration: { reporting_rate: 0.6 } });
    await run(deps, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] });
    expect(deps.scenario.params!.run.calibration).toMatchObject({ reporting_rate: 0.6 });
  });
  it("shows it in the parameters", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5, calibration: { cases: CASES, reporting_rate: 0.3 } });
    const rows = parameterGroups(en, deps.scenario.params!).flatMap((g) => g.rows);
    expect(rows.find((r) => r.label === "Calibrated to")).toMatchObject({ shown: true, value: "12 weeks of reported cases from day 0 (2,736 in all), 30% of infections reported" });
    await run(deps, { calibration: null });
    expect(parameterGroups(en, deps.scenario.params!).flatMap((g) => g.rows).find((r) => r.label === "Calibrated to")?.shown).toBe(false);
  });
  it("ends keeping the start the fit was made from: the default share as its people, where a compartmental run would now start with 10 (review, 2026-12-15)", async () => {
    const ended = async (solver: "ode" | "abm") => {
      const first = makeDeps();
      first.scenario.totalPopulation = 500_000;
      await run(first, { disease: "influenza", model: "sir", r0: 3, sim_dur_years: 0.5, solver, calibration: { cases: CASES } });
      const configured = first.scenario.params!;
      expect(configured.disease.seed).toEqual({ mode: "fraction", value: 0.0005, day: 0 });         // the calibrated run starts from the share
      const nAgents = solver === "ode" ? 500_000 : 10_000;
      const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: nAgents, sim_days: 182, solver, calibration: found({ fitted: ["r0"] }) };
      const previous = { id: "run-1", effectiveParams: { ...configured, run: { ...configured.run, n_agents: nAgents } }, stats, statsAgents: stats, popScale: 500_000 / nAgents, diagnostics: [] } as unknown as PreviousRun;
      const deps = makeDeps({ scenario: first.scenario, previousRun: previous });
      deps.scenario.hasRun = true;
      const out = JSON.parse((await run(deps, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] })).content);
      expect(deps.scenario.params!.run.calibration).toBeNull();
      expect(out.warnings.join(" ")).toContain("ended the calibration and kept what it found");
      return { seed: deps.scenario.params!.disease.seed, out };
    };
    // compartmental: the 250 people the fitted run started with, not 10, and nothing promises 10
    const kept = await ended("ode");
    expect(kept.seed).toEqual({ mode: "count", value: 250, day: 0 });
    expect(kept.out.default_start).toBeUndefined();
    // as agents the next run starts from the share anyway: left as it is
    expect((await ended("abm")).seed).toEqual({ mode: "fraction", value: 0.0005, day: 0 });
  });

  it("ends after a calibrated run when the interventions change, keeping the fitted rate and seed", async () => {
    const first = makeDeps();
    await run(first, { disease: "influenza", model: "sir", r0: 3, sim_dur_years: 0.5, calibration: { cases: CASES, fit_seed: true } });
    const configured = first.scenario.params!;
    const effective: SimParams = { ...configured, disease: { ...configured.disease, beta: 31.25, seed: { mode: "fraction", value: 0.0007, day: 0 } } };
    const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 182, calibration: found({ fitted: ["r0", "seed"], seed: 0.0007 }) };
    const previous = { id: "run-1", effectiveParams: effective, stats, statsAgents: stats, popScale: 1, diagnostics: [] } as unknown as PreviousRun;
    const deps = makeDeps({ scenario: first.scenario, previousRun: previous });
    deps.scenario.hasRun = true;
    const out = JSON.parse((await run(deps, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] })).content);
    const p = deps.scenario.params!;
    expect(p.run.calibration).toBeNull();
    expect(approxR0(p)).toBeCloseTo(1.812, 3);          // the R0 the fit found, on the scenario as it is now
    expect(p.disease.seed).toEqual({ mode: "fraction", value: 0.0007, day: 0 });
    expect(out.warnings.join(" ")).toContain("ended the calibration and kept what it found (R₀ 1.81 (95% interval 1.78 to 1.84))");
    // a call that passes the calibration again fits with the change in place
    const again = makeDeps({ scenario: first.scenario, previousRun: previous });
    again.scenario.params = configured;
    again.scenario.hasRun = true;
    await run(again, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }], calibration: { fit_seed: true } });
    expect(again.scenario.params!.run.calibration).not.toBeNull();
  });
});

/** Test on real counts, 2026-12-12: the default seed (0.05% of the people) starts the model above the first counts, and no start day fits. */
describe("the seed of a calibration that fits the start day", () => {
  const run = async (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => JSON.parse((await configureSimulation(input as never, deps)).content);
  const FIVE_DAYS = { "disease.dur_inf.mean_days": 5 };
  const base = { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5, advanced: FIVE_DAYS };
  const liberia = () => { const deps = makeDeps(); deps.scenario.totalPopulation = 4_100_000; return deps; };
  const ABOVE = /^The start day is fitted, so the run starts with its seed \(([\d,]+) people\)/;
  const above = (out: { warnings: string[] }) => out.warnings.find((w) => ABOVE.test(w));
  const codes = (out: { solver: { reasons: { code: string }[] } }) => out.solver.reasons.map((r) => r.code);

  it("is one person when the default share is more than the first count, and the fit and the run both start with that person", async () => {
    const deps = liberia();
    const out = await run(deps, { ...base, calibration: { cases: CASES, fit_start: true } });
    expect(deps.scenario.params!.disease.seed).toEqual({ mode: "count", value: 1, day: 0 });
    expect(out.applied).toMatchObject({ seed_count: 1, seed_set_for_fitted_start_day: true });
    expect(above(out)).toBeUndefined();
    // one person would make agents the recommendation (about half of such outbreaks die out), and one agent is 410 people
    expect(out.solver.recommended).toBe("ode");
    expect(codes(out)).not.toContain("early_dieout");
    expect(out.small_seed).toBeUndefined();
    const configured = deps.scenario.params!;
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 6000, total_deaths: 0, n_agents: 4_100_000, sim_days: 182, solver: "ode" as const, calibration: found({ fitted: ["r0", "start_day"], start_day: 33 }) };
    deps.sim.simulate = async (p) => { deps.sent.push(p); return { ok: true as const, effective_params: p, population: 4_100_000, stats, stats_agents: stats, series: { day: [0, 1], n_infected: [1, 2] }, pop_scale: 1, repairs: [], attempts: 1, duration_ms: 1, cold_start: false, starsim_version: "4.0.0" } as never; };
    const ran = await runSimulation({}, deps);
    expect(ran.isError).toBeFalsy();
    expect(JSON.parse(ran.content).not_run).toBeUndefined();
    expect(deps.scenario.params!.run.solver).toBe("ode");
    // the whole population is the compartmental run's size, so the count of one is one person there, as it is for the fit
    expect(deps.sent[0].run).toMatchObject({ n_agents: 4_100_000, solver: "ode", calibration: { population: 4_100_000, seed_people: 1, fit_start: true } });
    expect(deps.sent[0].disease.seed).toEqual({ mode: "count", value: 1, day: 0 });
    expect(above(JSON.parse(ran.content))).toBeUndefined();
    expect(configured.disease.seed.value).toBe(1);
  });

  it("is set when a fitted seed gives way to a fitted start day, and when the people or the counts make the default too many", async () => {
    const deps = liberia();
    const first = await run(deps, { ...base, calibration: { cases: CASES, fit_seed: true } });
    expect(deps.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    expect(first.applied.seed_count).toBeUndefined();
    const second = await run(deps, { calibration: { fit_seed: false, fit_start: true } });
    expect(deps.scenario.params!.disease.seed).toMatchObject({ mode: "count", value: 1 });
    expect(second.applied).toMatchObject({ seed_count: 1, seed_set_for_fitted_start_day: true });
    // counts that begin mid-outbreak among 10,000 people: the default is 5 people for a first count of 40, so it stays
    const small = makeDeps();
    const high = CASES.map((v) => v + 37);
    const kept = await run(small, { ...base, calibration: { cases: high, fit_start: true } });
    expect(small.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    expect(kept.applied.seed_count).toBeUndefined();
    expect(above(kept)).toBeUndefined();
    // the same scenario once its counts begin at 3: on that call, though the start day was fitted already
    const lower = await run(small, { calibration: { cases: CASES } });
    expect(small.scenario.params!.disease.seed).toMatchObject({ mode: "count", value: 1 });
    expect(lower.applied).toMatchObject({ seed_count: 1, seed_set_for_fitted_start_day: true });
  });

  it("keeps a seed that was given, and warns when it starts the model above the first count", async () => {
    const given = liberia();
    const same = await run(given, { ...base, seed_count: 50, calibration: { cases: CASES, fit_start: true } });
    expect(given.scenario.params!.disease.seed).toMatchObject({ mode: "count", value: 50 });
    expect(same.applied.seed_set_for_fitted_start_day).toBeUndefined();
    expect(above(same)).toBe("The start day is fitted, so the run starts with its seed (50 people) and the fit places the counts on a later day. That seed makes about 50 infections in its first week even before the outbreak grows, and the first count is 3, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0. Set the seed to the outbreak's first cases with seed_count (1 unless the user knows them).");
    expect(above(await run(given, { seed_count: 3 }))).toBeUndefined();          // as many as the first count: nothing to say
    expect(above(await run(given, { seed_count: 4 }))).toMatch(/seed \(4 people\)/);
    // a share set before the counts came is not the default: it stays, with the warning
    const share = liberia();
    await run(share, { ...base, seed_fraction: 0.001 });
    const out = await run(share, { calibration: { cases: CASES, fit_start: true } });
    expect(share.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.001 });
    expect(above(out)).toMatch(/seed \(4,100 people\)/);
    // the default share passed in the call stays in that call, by name or by path, with the warning
    const named = liberia();
    const asked = await run(named, { ...base, seed_fraction: 0.0005, calibration: { cases: CASES, fit_start: true } });
    expect(named.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    expect(above(asked)).toMatch(/seed \(2,050 people\)/);
    const path = liberia();
    await run(path, { ...base, advanced: { ...FIVE_DAYS, "disease.seed.value": 0.0005 }, calibration: { cases: CASES, fit_start: true } });
    expect(path.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    // (afterwards it cannot be told from the default: the next call without a seed sets the one person, and says so)
    expect((await run(named, { sim_dur_years: 0.75 })).applied).toMatchObject({ seed_count: 1, seed_set_for_fitted_start_day: true });
  });

  it("leaves the seed of a scenario that runs as agents, where one agent is more than one person, and warns", async () => {
    for (const agents of [{ solver: "abm" }, { network_type: "hybrid" }, { advanced: { ...FIVE_DAYS, "run.n_replicates": 3 } }]) {
      const deps = liberia();
      const out = await run(deps, { ...base, ...agents, calibration: { cases: CASES, fit_start: true } });
      expect(out.applied, JSON.stringify(agents)).toBeDefined();
      expect(deps.scenario.params!.disease.seed, JSON.stringify(agents)).toMatchObject({ mode: "fraction", value: 0.0005 });
      expect(out.applied.seed_count).toBeUndefined();
      expect(out.small_seed).toBeUndefined();          // no question about a seed nobody gave
      expect(above(out)).toMatch(/seed \(2,050 people\)/);
    }
  });

  it("holds the seed against the count by the infections it makes in one period, at the reporting rate", async () => {
    const deps = liberia();
    await run(deps, { ...base, seed_count: 10, calibration: { cases: CASES, reporting_rate: 0.3, fit_start: true } });      // 3 reported: 10 infections
    expect(above(await run(deps, { seed_count: 10 }))).toBeUndefined();
    expect(above(await run(deps, { seed_count: 11 }))).toMatch(/the first count is 3, about 10 infections at the reporting rate given, so the model starts above/);
    // a fitted reporting rate: the count itself is the least it can stand for, and the rate can give way too
    expect(above(await run(deps, { seed_count: 4, calibration: { fit_reporting_rate: true } }))).toMatch(/the first count is 3, so the model starts above the counts: the fit may then hold the start at day 0, or give too low an R0 or too low a reporting rate\./);
    expect(above(await run(deps, { calibration: { fit_start: false } }))).toBeUndefined();
    // daily counts (review): five people infectious for five days make one infection a day, which a first count of 1 allows
    const daily = liberia();
    const days = [1, 0, 2, 3, 5, 8, 13, 21, 34, 55];
    expect(above(await run(daily, { ...base, seed_count: 5, calibration: { cases: days, period_days: 1, fit_start: true } }))).toBeUndefined();
    expect(above(await run(daily, { seed_count: 20 }))).toMatch(/seed \(20 people\)[\s\S]*makes about 4 infections in its first day/);
    // counts that begin with zeros are held by the first count above zero
    const zeros = liberia();
    expect(above(await run(zeros, { ...base, seed_count: 4, calibration: { cases: [0, 0, 4, 9, 20, 45], fit_start: true } }))).toBeUndefined();
    expect(above(await run(zeros, { seed_count: 6 }))).toMatch(/the first count above zero is 4, so the model starts above/);
    // without a fitted start day the default stays and nothing is said
    const fixed = liberia();
    const out = await run(fixed, { ...base, calibration: { cases: CASES } });
    expect(fixed.scenario.params!.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    expect(above(out)).toBeUndefined();
  });

  it("is one person for deaths alone too, by the infections behind the first deaths", async () => {
    const deps = liberia();
    const deaths = [0, 1, 2, 5, 11, 24, 50, 90];
    const out = await run(deps, { ...base, p_death: 0.5, calibration: { deaths, fit_start: true } });      // one death: two infections
    expect(out.applied).toMatchObject({ seed_count: 1, seed_set_for_fitted_start_day: true });
    expect(above(await run(deps, { seed_count: 500 }))).toBeUndefined();          // a given seed stays, and without cases nothing is held against it
    expect(deps.scenario.params!.disease.seed).toMatchObject({ mode: "count", value: 500 });
  });

  it("says so with the run too, when the people came after the last configure call", async () => {
    const deps = makeDeps();
    const high = CASES.map((v) => v + 37);
    await run(deps, { ...base, calibration: { cases: high, fit_start: true } });          // 5 people for a first count of 40
    deps.scenario.totalPopulation = 4_100_000;                                               // fetched afterwards: 2,050 people
    const configured = deps.scenario.params!;
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 6000, total_deaths: 0, n_agents: 4_100_000, sim_days: 182, solver: "ode" as const, calibration: found({ fitted: ["r0", "start_day"], population: 4_100_000 }) };
    deps.sim.simulate = async (p) => { deps.sent.push(p); return { ok: true as const, effective_params: p, population: 4_100_000, stats, stats_agents: stats, series: { day: [0, 1], n_infected: [1, 2] }, pop_scale: 1, repairs: [], attempts: 1, duration_ms: 1, cold_start: false, starsim_version: "4.0.0" } as never; };
    const ran = JSON.parse((await runSimulation({}, deps)).content);
    expect(configured.disease.seed).toMatchObject({ mode: "fraction", value: 0.0005 });
    expect(above(ran)).toMatch(/seed \(2,050 people\)[\s\S]*the first count is 40/);
  });

  it("does not call the chance of dying out a new reason for agents when its calibration ends", async () => {
    const first = liberia();
    await run(first, { ...base, calibration: { cases: CASES, fit_start: true } });
    const configured: SimParams = { ...first.scenario.params!, run: { ...first.scenario.params!.run, solver: "ode" } };
    const effective: SimParams = { ...configured, run: { ...configured.run, calibration: { ...configured.run.calibration!, start_day: 33 } } };
    const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 4_100_000, sim_days: 182, solver: "ode", calibration: found({ fitted: ["r0", "start_day"], start_day: 33 }) };
    const previous = { id: "run-1", effectiveParams: effective, stats, statsAgents: stats, popScale: 1, diagnostics: [] } as unknown as PreviousRun;
    const deps = makeDeps({ scenario: { ...first.scenario, params: configured }, previousRun: previous });
    deps.scenario.hasRun = true;
    const out = await run(deps, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] });
    expect(deps.scenario.params!.run.calibration).toBeNull();
    expect(deps.scenario.params!.disease.seed).toMatchObject({ mode: "count", value: 1 });          // the fitted curve's own start
    expect(out.solver.chosen).toBe("ode");
    expect(out.solver.new_reasons).not.toContain("early_dieout");
    // a seed lowered by hand on a scenario without a calibration is still a new reason
    const plain = liberia();
    await run(plain, { ...base, seed_count: 500 });
    expect((await run(plain, { seed_count: 1 })).solver.new_reasons).toContain("early_dieout");
  });
});

/** Test on real counts, 2026-12-12 (four public series): what the counts and the settings cannot give is said before the two minutes of a fit. */
describe("counts the fit cannot follow as set up", () => {
  const run = async (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => { const text = (await configureSimulation(input as never, deps)).content; if (!text.startsWith("{")) throw new Error(text); return JSON.parse(text); };
  // measles in Consett (England, 38,000 people), the 53 weeks of 1948; Ebola in Liberia (4.1 million), 18 weeks of 2014
  const CONSETT = [0, 0, 2, 0, 3, 0, 1, 0, 2, 4, 2, 4, 7, 34, 35, 22, 18, 75, 43, 47, 44, 63, 49, 17, 19, 16, 1, 2, 0, 1, 1, 1, 1, 1, 4, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const LIBERIA = [3.517, 1.043, 18, 16.34, 13.742, 10.155, 24.856, 53.294, 70.146, 139.269, 65.66, 240.645, 274.826, 215.56, 388.553, 410.299, 300.989, 240.237];
  const town = () => { const deps = makeDeps(); deps.scenario.totalPopulation = 38_000; return deps; };
  const country = () => { const deps = makeDeps(); deps.scenario.totalPopulation = 4_100_000; return deps; };
  const measles = { disease: "measles", dur_exp_days: 12, dur_inf_days: 8, r0: 15, sim_dur_years: 1.1 };
  const ebola = { disease: "ebola", dur_exp_days: 9, r0: 1.95, sim_dur_years: 1 };
  const turn = (out: { warnings: string[] }) => out.warnings.find((w) => w.startsWith("The counts rise to a peak and come down again"));
  const rate = (out: { warnings: string[] }) => out.warnings.find((w) => w.startsWith("The reporting rate is fitted, but the counts do not end well below their peak"));

  it("says when the counts rise and come down with too few infected for the model to turn", async () => {
    const out = await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true } });
    // 209 cases up to the peak of 75: 0.55% of the town, and an outbreak that turns there has an R of 1 / (1 - 0.0055)
    expect(turn(out)).toContain("up to the peak they add up to 209 infections with every infection taken as reported: 0.55% of the 38,000 people, who all start susceptible");
    // such an outbreak doubles in ln 2 × (12 days latent + half of 8 infectious) / 0.0055 days at the fastest; the counts went up fourfold in a week
    expect(turn(out)).toContain("has an R at the start of about 1.01, which takes 2,005 days or more to double. The counts went from 18 to 75 a week in 7 days, so the fit can follow the rise or the fall but not both");
    expect(turn(out)).toContain("people immune at the start (past_infection, vaccine_coverage), a reporting rate below 1 (calibration.reporting_rate), or the measure that turned the outbreak down");
    expect(rate(out)).toBeUndefined();
  });

  it("says nothing of a wave slow enough for the model to make, or of counts that only fall", async () => {
    // review, 2026-12-12: an R0 of 1.1 turns with 9% infected, and the model fits its own slow wave to within 0.1%
    const people = () => { const deps = makeDeps(); deps.scenario.totalPopulation = 100_000; return deps; };
    const slow = [...Array.from({ length: 30 }, (_, i) => 20 * (i + 1)), 500, 400, 300, 250, 200];          // 9,300 by the peak of 600, up fourfold in 23 weeks
    expect(turn(await run(people(), { ...measles, calibration: { cases: slow, fit_seed: true } }))).toBeUndefined();
    const fast = [100, 300, 900, 2500, 5000, 2000, 800, 300, 100];                                           // 8,800 by the peak, up fourfold in 2 weeks
    expect(turn(await run(people(), { ...measles, calibration: { cases: fast, fit_seed: true } }))).toContain("The counts went from 900 to 5,000 a week in 14 days");
    // counts of two weeks each (retest on production, 2026-12-12, Niamey: "from 301 to 1,996 a 14 days in 42 days")
    const niamey = () => { const deps = makeDeps(); deps.scenario.totalPopulation = 750_000; return deps; };
    const fortnights = [23, 29, 71, 90, 136, 214, 301, 961, 1354, 1996, 1768, 1769, 1540, 457, 170, 50];
    expect(turn(await run(niamey(), { ...measles, sim_dur_years: 1, calibration: { cases: fortnights, period_days: 14, fit_seed: true } }))).toContain("The counts went from 301 to 1,996 per 14 days in 42 days, so the fit");
    expect(turn(await run(people(), { ...measles, calibration: { cases: [120, 95, 70, 52, 40, 30, 22, 15], fit_seed: true } }))).toBeUndefined();
  });

  it("reads daily counts by the week, so days without reports are not a fall", async () => {
    const daily = [3, 5, 8, 9, 11, 0, 0, 14, 18, 22, 27, 33, 0, 0, 41, 50, 62, 75, 90, 0, 0, 110, 130, 150, 170, 190, 0, 0];
    const out = await run(country(), { ...ebola, calibration: { cases: daily, period_days: 1, fit_seed: true, fit_reporting_rate: true } });
    expect(turn(out)).toBeUndefined();
    // weeks of 36, 114, 318 and 750: still rising, so the rate cannot be told
    expect(rate(out)).toContain("(the last two weeks average 71% of it)");
    expect(rate(await run(country(), { ...ebola, calibration: { cases: daily.slice(0, 10), period_days: 1, fit_seed: true, fit_reporting_rate: true } }))).toContain("(they cover less than two weeks)");
    // a wave in daily counts is still seen: weeks of 70, 350, 1,400, 700, 280, 140
    const wave = [10, 50, 200, 100, 40, 20].flatMap((v) => Array.from({ length: 7 }, () => v));
    // periods of 2 to 6 days are added up to spans of a week or a little more, and the words say so (review, 2026-12-13)
    const threes = [2, 3, 5, 8, 12, 18, 27, 40, 60, 90, 135, 200];                                          // spans of 9 days: 10, 38, 127, 425
    expect(rate(await run(country(), { ...ebola, calibration: { cases: threes, period_days: 3, fit_seed: true, fit_reporting_rate: true } }))).toContain("(the last two spans of 9 days average 65% of it)");
    expect(rate(await run(country(), { ...ebola, calibration: { cases: threes.slice(0, 5), period_days: 3, fit_seed: true, fit_reporting_rate: true } }))).toContain("(they cover less than two spans of 9 days)");
    const million = makeDeps(); million.scenario.totalPopulation = 1_000_000;
    const wave3 = [20, 100, 500, 200, 80, 40].flatMap((v) => Array.from({ length: 3 }, () => v));          // spans of 60, 300, 1,500, 600, 240, 120
    expect(turn(await run(million, { ...ebola, calibration: { cases: wave3, period_days: 3, fit_seed: true } }))).toContain("The counts went from 300 to 1,500 per 9 days (3 counts added up) in 9 days");
    const town10 = makeDeps(); town10.scenario.totalPopulation = 1_000_000;
    expect(turn(await run(town10, { ...ebola, calibration: { cases: wave, period_days: 1, fit_seed: true } }))).toContain("The counts went from 350 to 1,400 a week in 7 days");
  });

  it("holds the counts against the people who start susceptible, at the reporting rate", async () => {
    // 90% immune leaves 3,800 susceptible, of whom 209 are 5.5%; 95% leaves 1,900, and 11% of them can turn an outbreak
    const some = await run(town(), { ...measles, past_infection: { share: 0.9 }, calibration: { cases: CONSETT, fit_seed: true } });
    expect(turn(some)).toContain("5.5% of the 3,800 people who start susceptible");
    expect(turn(await run(town(), { ...measles, past_infection: { share: 0.95 }, calibration: { cases: CONSETT, fit_seed: true } }))).toBeUndefined();
    // a quarter reported: 836 infections, 2.2% of the town; one in twenty: 4,180, 11%
    const quarter = await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true, reporting_rate: 0.25 } });
    expect(turn(quarter)).toContain("836 infections at the reporting rate given: 2.2% of the 38,000 people");
    expect(turn(quarter)).toContain("a lower reporting rate than the one given (calibration.reporting_rate)");
    expect(turn(await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true, reporting_rate: 0.05 } }))).toBeUndefined();
  });

  it("says nothing where the model has a way to turn, or the counts have not turned", async () => {
    // a fitted reporting rate can make the outbreak large enough; an intervention can turn it
    expect(turn(await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true, fit_reporting_rate: true } }))).toBeUndefined();
    expect(turn(await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true }, interventions: [{ type: "transmission_reduction", scale: 0.5, start_day: 150 }] }))).toBeUndefined();
    // a measure that starts after the 371 days of counts cannot have turned them; with the start day fitted, where they end is not known
    expect(turn(await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true }, interventions: [{ type: "transmission_reduction", scale: 0.5, start_day: 390 }] }))).toBeDefined();
    expect(turn(await run(town(), { ...measles, seed_count: 1, calibration: { cases: CONSETT.slice(0, 40), fit_start: true }, interventions: [{ type: "transmission_reduction", scale: 0.5, start_day: 390 }] }))).toBeUndefined();
    // Liberia's last two weeks are 66% of the peak: not down; and a peak in the last two periods is no turn
    expect(turn(await run(country(), { ...ebola, calibration: { cases: LIBERIA, fit_seed: true } }))).toBeUndefined();
    expect(turn(await run(country(), { ...ebola, calibration: { cases: [2, 5, 9, 20, 44, 90, 30], fit_seed: true } }))).toBeUndefined();
    // counts in single figures say too little for this warning, and they have come down, so the other has nothing to say either
    const few = await run(country(), { ...ebola, calibration: { cases: [1, 3, 9, 4, 2, 1, 0], fit_seed: true, fit_reporting_rate: true } });
    expect(turn(await run(country(), { ...ebola, calibration: { cases: [1, 3, 9, 4, 2, 1, 0], fit_seed: true } }))).toBeUndefined();
    expect(rate(few)).toBeUndefined();
  });

  it("says when a reporting rate is fitted on counts that have not come down from their peak", async () => {
    const out = await run(country(), { ...ebola, calibration: { cases: LIBERIA, fit_seed: true, fit_reporting_rate: true } });
    expect(rate(out)).toContain("(the last two average 66% of it)");
    expect(rate(out)).toContain("with the seed fitted to match");
    expect(rate(out)).toContain("Give a reporting rate (calibration.reporting_rate; 1 takes every infection as reported) with fit_reporting_rate false");
    expect(rate(await run(country(), { ...ebola, seed_count: 1, calibration: { cases: LIBERIA, fit_start: true, fit_reporting_rate: true } }))).toContain("with the start day fitted to match");
    // with the seed and the start day both given, the level of the counts tells the rate; deaths set the outbreak's size; counts that fell show the turn
    expect(rate(await run(country(), { ...ebola, seed_count: 5, calibration: { cases: LIBERIA, fit_reporting_rate: true } }))).toBeUndefined();
    expect(rate(await run(country(), { ...ebola, p_death: 0.5, calibration: { cases: LIBERIA, deaths: LIBERIA.map((v) => Math.round(v / 3)), fit_seed: true, fit_reporting_rate: true } }))).toBeUndefined();
    expect(rate(await run(town(), { ...measles, calibration: { cases: CONSETT, fit_seed: true, fit_reporting_rate: true } }))).toBeUndefined();
  });

  it("says both with the run too, when the people came after the last configure call", async () => {
    const deps = makeDeps();
    deps.scenario.totalPopulation = 2_000;          // 209 of 2,000 is 10.5%: nothing to say yet
    expect(turn(await run(deps, { ...measles, calibration: { cases: CONSETT, fit_seed: true } }))).toBeUndefined();
    deps.scenario.totalPopulation = 38_000;         // fetched afterwards
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 6000, total_deaths: 0, n_agents: 38_000, sim_days: 401, solver: "ode" as const, calibration: found({ fitted: ["r0", "seed"], population: 38_000 }) };
    deps.sim.simulate = async (p) => { deps.sent.push(p); return { ok: true as const, effective_params: p, population: 38_000, stats, stats_agents: stats, series: { day: [0, 1], n_infected: [1, 2] }, pop_scale: 1, repairs: [], attempts: 1, duration_ms: 1, cold_start: false, starsim_version: "4.0.0" } as never; };
    const ran = JSON.parse((await runSimulation({}, deps)).content);
    expect(turn(ran)).toContain("0.55% of the 38,000 people");
    const other = country();
    await run(other, { ...ebola, calibration: { cases: LIBERIA, fit_seed: true, fit_reporting_rate: true } });
    other.sim.simulate = deps.sim.simulate;
    expect(rate(JSON.parse((await runSimulation({}, other)).content))).toContain("(the last two average 66% of it)");
  });
});

describe("a calibrated run", () => {
  it("tells the assistant what the fit found, and keeps the curves for the chart", async () => {
    const deps = makeDeps();
    await configureSimulation({ disease: "influenza", model: "sir", r0: 3, n_agents: 10000, sim_dur_years: 0.5, calibration: { cases: CASES, reporting_rate: 0.3 } } as never, deps);
    const sent = deps.scenario.params!;
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 6000, total_deaths: 0, n_agents: 10000, sim_days: 182, solver: "ode" as const, calibration: found() };
    deps.sim.simulate = async (p) => { deps.sent.push(p); return { ok: true as const, effective_params: { ...sent, disease: { ...sent.disease, beta: 30 } }, population: 10000, stats, stats_agents: stats, series: { day: [0, 1], n_infected: [1, 2] }, pop_scale: 1, repairs: [], attempts: 1, duration_ms: 1, cold_start: false, starsim_version: "4.0.0rc5" } as never; };
    const out = await runSimulation({}, deps);
    expect(out.isError).toBeFalsy();
    expect(deps.sent[0].run.calibration).toMatchObject({ population: 10000, cases: CASES });
    const told = JSON.parse(out.content);
    expect(told.calibration).toMatchObject({ r0: 1.812, r0_low: 1.78, periods: 12, notes: [expect.stringContaining("interval covers the scatter")] });
    expect(told.stats).not.toHaveProperty("calibration");
    expect((out.payload as { stats: { calibration: CalibrationResult } }).stats.calibration.observed).toEqual(CASES);
  });
});

describe("the chart of a calibration", () => {
  it("draws a dot per count, the model's line and its band, with the summary and notes under it", () => {
    const html = renderToStaticMarkup(createElement(FitChart, { calibration: found({ stand_in: "well_mixed" }) }));
    expect(html.match(/<circle/g)).toHaveLength(12);
    expect(html).toContain('data-band="fit"');
    expect(html).toContain("Reported cases per week");
    expect(html).toContain("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases.");
    expect(html).toContain("well-mixed contact at the same R₀");
    expect(renderToStaticMarkup(createElement(FitChart, { calibration: found({ expected_low: undefined, expected_high: undefined }) }))).not.toContain("data-band");
  });
});

describe("a calibration in the report", () => {
  it("adds the row, the figure of counts against the model, and the notes", () => {
    const runs = FIXTURE.runs.map((run, i) => (i === 0 ? { ...run, stats: { ...run.stats, calibration: found({ stand_in: "compartmental" }) } } : run));
    const doc = composeReport({ ...FIXTURE, runs }, NOW, en);
    const results = doc.sections.find((s) => s.id === "results")!.blocks;
    const figure = results.find((b) => b.kind === "figure" && b.id === "calibration");
    if (figure?.kind !== "figure") throw new Error("no calibration figure");
    expect(figure.lines.map((l) => l.label)).toEqual(["Fitted model", "Reported cases"]);
    expect(figure.lines[0].band?.upper).toHaveLength(12);
    expect(figure.lines[1].x[0]).toBe(3.5);
    expect(figure.caption).toContain(`Run ${runs[0].index}: the reported cases and the fitted model, with the 95% range of the fitted curve shaded (single counts scatter more widely). R₀ 1.81`);
    expect(results.some((b) => b.kind === "note" && b.text.includes("as a compartmental model"))).toBe(true);
    const modelled = doc.sections.find((s) => s.id === "modelled")!.blocks.find((b) => b.kind === "keyValues");
    expect(modelled?.kind === "keyValues" && modelled.items.find(([label]) => label === "Calibrated to")?.[1]).toContain("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases (Run");
    expect(composeReport(FIXTURE, NOW, en).sections.find((s) => s.id === "results")!.blocks.some((b) => b.kind === "figure" && b.id === "calibration")).toBe(false);
  });
});

/** Deaths, the second series (2026-12-08). */
describe("a calibration to reported deaths", () => {
  const DEATHS = [0, 0, 1, 2, 4, 9, 17, 25, 22, 15, 8, 4];
  const deadly = { disease: { model: "sir", p_death: 0.01 } };
  const withDeaths = (over: Partial<CalibrationResult> = {}) => found({ series: ["cases", "deaths"], deaths_dispersion: 12, deaths_observed: DEATHS, deaths_expected: DEATHS.map((v) => v * 1.1), deaths_expected_low: DEATHS, deaths_expected_high: DEATHS.map((v) => v * 1.3), deaths_error: 0.1, death_reporting_rate: 1, ...over });
  const deathsOnly = (over: Partial<CalibrationResult> = {}) => { const { observed: _o, expected: _e, expected_low: _l, expected_high: _h, error: _r, dispersion: _d, ...rest } = withDeaths({ series: ["deaths"], ...over }); void _o; void _e; void _l; void _h; void _r; void _d; return rest as CalibrationResult; };
  const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);

  it("takes deaths beside the cases or alone, and refuses what the service would", () => {
    const both = validateParams(v2({ calibration: { cases: CASES, deaths: DEATHS } }, deadly));
    expect(both.ok && both.params.run.calibration).toMatchObject({ cases: CASES, deaths: DEATHS, death_reporting_rate: 1 });
    const alone = validateParams(v2({ calibration: { deaths: DEATHS, death_reporting_rate: 0.8 } }, deadly));
    expect(alone.ok && alone.params.run.calibration).toMatchObject({ cases: null, deaths: DEATHS, death_reporting_rate: 0.8 });
    expect(error(v2({ calibration: {} }, deadly))).toContain("needs cases, deaths or both");
    expect(error(v2({ calibration: { deaths: DEATHS } }))).toContain("needs a disease that kills");
    expect(error(v2({ calibration: { deaths: DEATHS } }, { disease: { model: "sir", p_death: 0, p_death_age: { children: 0, adults: 0, elderly: 0 } } }))).toContain("needs a disease that kills");
    expect(error(v2({ calibration: { deaths: DEATHS } }, { disease: { model: "sir", p_death: 0, p_death_age: { elderly: 0.05 } } }))).toBeNull();
    expect(error(v2({ calibration: { deaths: DEATHS } }, { disease: { model: "sis", p_death: 0.01 } }))).toContain("needs a disease that kills");
    expect(error(v2({ calibration: { cases: CASES, deaths: DEATHS.slice(0, 6) } }, deadly))).toContain("cases (12 counts) and deaths (6) are of the same periods");
    expect(error(v2({ calibration: { deaths: [0, 0, 0, 1, 2, 0] } }, deadly))).toContain("at least 3 periods with deaths");
    expect(error(v2({ calibration: { deaths: DEATHS, fit_reporting_rate: true } }, deadly))).toContain("so it needs cases");
    expect(error(v2({ calibration: { deaths: [...DEATHS, ...DEATHS, ...DEATHS], period_days: 7 } }, deadly))).toContain("the counts cover 252 days");
    expect(error(v2({ calibration: { cases: CASES, deaths: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } }, deadly))).toBeNull();      // few deaths are fine beside cases
  });

  it("says what was fitted to, and what the deaths cannot tell", () => {
    expect(calibrationText(en, withDeaths())).toBe("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases and deaths");
    expect(calibrationText(en, deathsOnly())).toBe("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported deaths");
    const notes = calibrationNotes(en, withDeaths()).join(" ");
    expect(notes).toContain("the deaths cannot tell a larger epidemic from a deadlier disease");
    // review: what a delay from infection to death does differs by case, and a shift in time cannot mend deaths beside cases
    expect(notes).toContain("the model fixes the gap between the cases and the deaths");
    expect(calibrationNotes(en, deathsOnly()).join(" ")).toContain("the fitted R₀ is too low unless the delay is given (death_delay_days) or the seed is fitted too");
    expect(calibrationNotes(en, deathsOnly({ fitted: ["r0", "seed"], seed: 0.001 })).join(" ")).toContain("the fitted seed absorbs the delay");
    expect(calibrationNotes(en, withDeaths({ deaths_error: 0.9 })).join(" ")).not.toContain("consider fitting the seed");
    expect(calibrationNotes(en, deathsOnly({ deaths_error: 0.9 })).join(" ")).toContain("consider fitting the seed or the start day");
    expect(calibrationNotes(en, deathsOnly({ deaths_of_symptomatic: true })).join(" ")).toContain("the share of symptomatic infections that die taken as set");
    expect(notes).toContain("the reporting rate, the share of infections that die or the other settings");
    expect(calibrationNotes(en, deathsOnly({ death_reporting_rate: 0.5 })).join(" ")).toContain("and 50% of deaths as reported");
    expect(calibrationNotes(en, deathsOnly()).join(" ")).toContain("the infectious period, the share of infections that die or the other settings");
    expect(calibrationNotes(en, found()).join(" ")).not.toContain("deaths");                    // a calibration to cases says nothing of deaths
    // a poor fit names its series; a reporting rate fitted beside deaths is no longer called weak
    expect(calibrationNotes(en, withDeaths({ deaths_error: 0.9 })).join(" ")).toContain("far from the death counts (on average 90% of the mean count away)");
    const fitted = calibrationNotes(en, withDeaths({ fitted: ["r0", "reporting_rate"] })).join(" ");
    expect(fitted).toContain("The deaths set the size of the epidemic");
    expect(fitted).not.toContain("weakly determined");
    expect(calibrationSetting(en, { cases: CASES, deaths: DEATHS, death_reporting_rate: 0.8, period_days: 7, start_day: 0, reporting_rate: 0.3, fit_reporting_rate: false, fit_seed: false, fit_start: false }))
      .toBe("12 weeks of reported cases and deaths from day 0 (2,736 cases and 107 deaths in all), 30% of infections reported, 80% of deaths reported");
    expect(calibrationSetting(en, { cases: null, deaths: DEATHS, death_reporting_rate: 1, period_days: 7, start_day: 0, reporting_rate: 1, fit_reporting_rate: false, fit_seed: false, fit_start: false }))
      .toBe("12 weeks of reported deaths from day 0 (107 deaths in all)");
    const told = calibrationTold(withDeaths());
    expect(told).toMatchObject({ periods: 12, deaths_error: 0.1, death_reporting_rate: 1 });
    expect(told).not.toHaveProperty("deaths_observed");
    expect(told).not.toHaveProperty("deaths_expected_high");
    expect(calibrationTold(deathsOnly())).toMatchObject({ periods: 12 });
  });

  it("is set through configure_simulation, added to cases already there, and checked against the people", async () => {
    const deps = makeDeps();
    const base = { disease: "influenza", model: "sir", r0: 2, p_death: 0.01, sim_dur_years: 0.5 };
    const out = await run(deps, { ...base, calibration: { cases: CASES, reporting_rate: 0.3 } });
    expect(out.isError).toBeFalsy();
    const added = await run(deps, { calibration: { deaths: DEATHS, death_reporting_rate: 0.9 } });
    expect(added.isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ cases: CASES, deaths: DEATHS, death_reporting_rate: 0.9, reporting_rate: 0.3 });
    expect(JSON.parse(added.content).applied.calibration).toEqual({ deaths: "12 counts", death_reporting_rate: 0.9 });
    expect(describeField(en, "calibration", { cases: "12 counts", deaths: "12 counts", death_reporting_rate: 0.9 }).value).toBe("12 counts of cases, 12 counts of deaths, 90% of deaths reported");
    const tooMany = await run(deps, { calibration: { deaths: DEATHS.map((d) => d * 1e6) } });
    expect(tooMany.isError).toBe(true);
    expect(tooMany.content).toContain("the deaths add up to");
    const alone = makeDeps();
    expect((await run(alone, { ...base, calibration: { deaths: DEATHS } })).isError).toBeFalsy();
    expect(alone.scenario.params!.run.calibration).toMatchObject({ cases: null, deaths: DEATHS });
    expect(parameterGroups(en, alone.scenario.params!, {}).flatMap((g) => g.rows).find((row) => row.label === "Calibrated to")?.value).toBe("12 weeks of reported deaths from day 0 (107 deaths in all)");
    const noFatality = makeDeps();
    const refused = await run(noFatality, { disease: "influenza", model: "sir", r0: 2, p_death: 0, sim_dur_years: 0.5, calibration: { deaths: DEATHS } });
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain("needs a disease that kills");
  });

  it("takes a delay from the model's death to the reported one, and says what it did", async () => {
    const ok = validateParams(v2({ calibration: { deaths: DEATHS, death_delay_days: 12, death_delay_sd_days: 4 } }, deadly));
    expect(ok.ok && ok.params.run.calibration).toMatchObject({ death_delay_days: 12, death_delay_sd_days: 4 });
    expect(error(v2({ calibration: { cases: CASES, death_delay_days: 5 } }, deadly))).toContain("so it needs deaths");
    expect(error(v2({ calibration: { deaths: DEATHS, death_delay_sd_days: 3 } }, deadly))).toContain("the spread of a delay above 0");
    expect(error(v2({ calibration: { deaths: DEATHS, death_delay_days: 5, death_delay_sd_days: 11 } }, deadly))).toContain("at most twice");
    expect(error(v2({ calibration: { deaths: DEATHS, death_delay_days: 121 } }, deadly))).toBeTruthy();
    const notes = calibrationNotes(en, withDeaths({ death_delay_days: 12 })).join(" ");
    expect(notes).toContain("a reported death was taken to come 12 days after that, as set");
    expect(notes).not.toContain("give the delay");
    expect(calibrationNotes(en, withDeaths({ death_delay_days: 0 })).join(" ")).toContain("give the delay (death_delay_days)");
    expect(calibrationSetting(en, { cases: null, deaths: DEATHS, death_reporting_rate: 1, death_delay_days: 12, period_days: 7, start_day: 0, reporting_rate: 1, fit_reporting_rate: false, fit_seed: false, fit_start: false }))
      .toBe("12 weeks of reported deaths from day 0 (107 deaths in all), deaths 12 days after the infectious period");
    expect(describeField(en, "calibration", { death_delay_days: 12, death_delay_sd_days: 4 }).value).toBe("deaths 12 days after the infectious period (sd 4)");
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, p_death: 0.01, sim_dur_years: 0.5, calibration: { deaths: DEATHS } });
    expect((await run(deps, { calibration: { death_delay_days: 10 } })).isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ deaths: DEATHS, death_delay_days: 10 });
  });

  it("fits the delay of the reported deaths from cases and deaths together, and says what it found", async () => {
    const both = { cases: CASES, deaths: DEATHS, fit_death_delay: true };
    const ok = validateParams(v2({ calibration: both }, deadly));
    expect(ok.ok && ok.params.run.calibration).toMatchObject({ fit_death_delay: true, death_delay_days: 0, death_delay_sd_days: null });
    expect(error(v2({ calibration: { deaths: DEATHS, fit_death_delay: true } }, deadly))).toContain("fit_death_delay fits the delay of the reported deaths from the gap between the cases and the deaths, so it needs both");
    expect(error(v2({ calibration: { cases: CASES, fit_death_delay: true } }, deadly))).toContain("so it needs both");
    // not beside a fitted seed (review: counts that begin mid-outbreak pulled the delay to 8 days for a true 21); the start day is fine
    expect(error(v2({ calibration: { ...both, fit_seed: true } }, deadly))).toContain("beside the start day, not beside the seed: for counts that begin mid-outbreak fit the start day (fit_start)");
    expect(validateParams(v2({ calibration: { ...both, fit_start: true } }, deadly)).ok).toBe(true);
    // no period of the deaths is left out for a delay that is fitted: the early deaths are what it is read from
    const given = validateParams(v2({ calibration: { ...both, death_delay_days: 21, fit_death_delay: false } }, deadly));
    const fitted = validateParams(v2({ calibration: { ...both, death_delay_days: 21 } }, deadly));
    expect(given.ok && calibrationSkipped(given.params.run.calibration!, "deaths", 0)).toBe(3);
    expect(fitted.ok && calibrationSkipped(fitted.params.run.calibration!, "deaths", 0)).toBe(0);
    const result = withDeaths({ fitted: ["r0", "death_delay"], death_delay_days: 13.6, death_delay_sd_days: 6.8 });
    expect(calibrationText(en, result)).toBe("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases and deaths, with a death reported on average 13.6 days after the infectious period fitted too");
    const notes = calibrationNotes(en, result).join(" ");
    expect(notes).toContain("the time from then to the reported death was fitted with the R₀, from the gap between the cases and the deaths: on average 13.6 days (sd 6.8), a spread that was set as a share of the mean and not fitted");
    expect(notes).toContain("It is the best-fitting value and has no interval; the R₀'s interval is made at that delay.");
    expect(notes).toContain("It is read from the first deaths too, so it holds only if the counts begin with the outbreak: for counts that begin later, fit the start day as well (fit_start)");
    expect(notes).not.toContain("as set; the run's own curve of deaths");
    expect(calibrationNotes(en, withDeaths({ fitted: ["r0", "death_delay", "start_day"], death_delay_days: 13.6, death_delay_sd_days: 6.8 })).join(" ")).not.toContain("It is read from the first deaths too");
    // at an edge of its range it has a note of its own, and is not named with the others
    const floor = calibrationNotes(en, withDeaths({ fitted: ["r0", "death_delay"], death_delay_days: 1, death_delay_sd_days: 0.5, at_bound: ["death_delay", "r0"] })).join(" ");
    expect(floor).toContain("The fitted delay of the reported deaths is the shortest the search allows (a day): the reported deaths come as early as the model's own deaths, or earlier, so the counts give no delay.");
    expect(floor).toContain("The fitted R₀ is at the edge of the range searched");
    expect(calibrationNotes(en, withDeaths({ fitted: ["r0", "death_delay"], death_delay_days: 120, death_delay_sd_days: 60, at_bound: ["death_delay"] })).join(" "))
      .toContain("The fitted delay of the reported deaths is the longest the search allows");
    const posterior = { n: 200, level: 95, of: ["r0"], peak_infections: [1, 2], peak_day: [1, 2], total_infected: [1, 2], total_deaths: [0, 1] } as never as Parameters<typeof posteriorNote>[1];
    expect(posteriorNote(en, { ...posterior, held: ["death_delay"] })).toContain("Every other value is held fixed, the fitted delay of the reported deaths too, so the real uncertainty is wider.");
    expect(posteriorNote(en, { ...posterior, held: ["start_day", "death_delay"] })).toContain("held fixed, the fitted start day and delay of the reported deaths too");
    expect(posteriorNote(en, posterior)).toContain("Every other value is held fixed, so the real uncertainty is wider.");
    expect(calibrationNotes(en, withDeaths({ death_delay_days: 0 })).join(" ")).toContain("give the delay (death_delay_days) or have it fitted (fit_death_delay)");
    expect(calibrationSetting(en, { cases: CASES, deaths: DEATHS, death_reporting_rate: 1, death_delay_days: 10, fit_death_delay: true, period_days: 7, start_day: 0, reporting_rate: 1, fit_reporting_rate: false, fit_seed: false, fit_start: false }))
      .toMatch(/of reported cases and deaths from day 0 .*; also fitted: the delay of the reported deaths$/);
    expect(describeField(en, "calibration", { fit_death_delay: true }).value).toBe("fitting the delay of the reported deaths");
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, p_death: 0.01, sim_dur_years: 0.5, calibration: { cases: CASES, deaths: DEATHS } });
    expect((await run(deps, { calibration: { fit_death_delay: true } })).isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ cases: CASES, deaths: DEATHS, fit_death_delay: true });
    // a delay passed with the flag is where the search starts; passed alone later it is the delay, and ends the fitting
    const start = JSON.parse((await run(deps, { calibration: { death_delay_days: 10, fit_death_delay: true } })).content);
    expect(deps.scenario.params!.run.calibration).toMatchObject({ death_delay_days: 10, fit_death_delay: true });
    expect(start.applied.calibration).toEqual({ death_delay_days: 10, fit_death_delay: true });
    const set = JSON.parse((await run(deps, { calibration: { death_delay_days: 21 } })).content);
    expect(deps.scenario.params!.run.calibration).toMatchObject({ death_delay_days: 21, fit_death_delay: false });
    expect(set.applied.calibration).toEqual({ death_delay_days: 21, fit_death_delay: false });
    expect(describeField(en, "calibration", set.applied.calibration).value).toBe("deaths 21 days after the infectious period, not fitting the delay of the reported deaths");
    const alone = makeDeps();
    await run(alone, { disease: "influenza", model: "sir", r0: 2, p_death: 0.01, sim_dur_years: 0.5, calibration: { deaths: DEATHS } });
    expect((await run(alone, { calibration: { fit_death_delay: true } })).content).toContain("CONFIG ERROR: calibration: run.calibration.fit_death_delay fits the delay");
  });

  it("ends a calibration that fitted the delay when the interventions change, though the delay came back as the one found", async () => {
    const first = makeDeps();
    await run(first, { disease: "influenza", model: "sir", r0: 3, p_death: 0.01, sim_dur_years: 0.5, calibration: { cases: CASES, deaths: DEATHS, fit_death_delay: true } });
    const configured = first.scenario.params!;
    const effective: SimParams = { ...configured, disease: { ...configured.disease, beta: 31.25 }, run: { ...configured.run, calibration: { ...configured.run.calibration!, death_delay_days: 13.6, death_delay_sd_days: 6.8 } } };
    const stats = { peak_infections: 1, peak_day: 1, total_infected: 1, total_deaths: 0, n_agents: 10000, sim_days: 182, calibration: withDeaths({ fitted: ["r0", "death_delay"], death_delay_days: 13.6, death_delay_sd_days: 6.8 }) };
    const previous = { id: "run-1", effectiveParams: effective, stats, statsAgents: stats, popScale: 1, diagnostics: [] } as unknown as PreviousRun;
    const deps = makeDeps({ scenario: first.scenario, previousRun: previous });
    deps.scenario.hasRun = true;
    const out = JSON.parse((await run(deps, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] })).content);
    expect(deps.scenario.params!.run.calibration).toBeNull();
    expect(out.warnings.join(" ")).toContain("ended the calibration and kept what it found");
    // a different spread over the mean since the run is a different calibration: it is not ended
    const changed = makeDeps({ scenario: first.scenario, previousRun: previous });
    changed.scenario.params = { ...configured, run: { ...configured.run, calibration: { ...configured.run.calibration!, death_delay_days: 10, death_delay_sd_days: 2 } } };
    changed.scenario.hasRun = true;
    await run(changed, { interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 60 }] });
    expect(changed.scenario.params!.run.calibration).not.toBeNull();
  });

  it("takes a delay from the infection to the reported case, and says what it did", async () => {
    const ok = validateParams(v2({ calibration: { cases: CASES, case_delay_days: 6, case_delay_sd_days: 2 } }));
    expect(ok.ok && ok.params.run.calibration).toMatchObject({ case_delay_days: 6, case_delay_sd_days: 2 });
    expect(error(v2({ calibration: { deaths: DEATHS, case_delay_days: 5 } }, deadly))).toContain("so it needs cases");
    expect(error(v2({ calibration: { cases: CASES, case_delay_sd_days: 3 } }))).toContain("the spread of a delay above 0");
    expect(error(v2({ calibration: { cases: CASES, case_delay_days: 5, case_delay_sd_days: 11 } }))).toContain("at most twice");
    expect(error(v2({ calibration: { cases: CASES, case_delay_days: 121 } }))).toBeTruthy();
    expect(calibrationNotes(en, withDeaths({ case_delay_days: 6 })).join(" ")).toContain("A reported case was taken to come 6 days after the infection, as set");
    expect(calibrationNotes(en, withDeaths({ case_delay_days: 0 })).join(" ")).not.toContain("A reported case was taken");
    // review: the spread is said, the periods a delay empties are named, and a delay too long for the counts is refused
    expect(calibrationNotes(en, withDeaths({ case_delay_days: 6, case_delay_sd_days: 2 })).join(" ")).toContain("A reported case was taken to come on average 6 days (sd 2) after the infection");
    expect(calibrationNotes(en, withDeaths({ skipped: 1 })).join(" ")).toContain("The first week of the cases was left out of the fit");
    expect(calibrationNotes(en, withDeaths({ deaths_skipped: 2 })).join(" ")).toContain("The first 2 weeks of the deaths were left out of the fit");
    expect(calibrationNotes(en, withDeaths()).join(" ")).not.toContain("left out of the fit");
    const c = (extra: object) => { const r = validateParams(v2({ calibration: { cases: CASES, ...extra } })); if (!r.ok) throw new Error(r.error); return r.params.run.calibration!; };
    expect(calibrationSkipped(c({ case_delay_days: 8 }), "cases", 0)).toBe(1);
    expect(calibrationSkipped(c({ case_delay_days: 8, case_delay_sd_days: 3 }), "cases", 0)).toBe(2);
    expect(calibrationSkipped(c({ case_delay_days: 8, start_day: 14 }), "cases", 0)).toBe(0);
    expect(calibrationSkipped(c({ case_delay_days: 8, fit_start: true }), "cases", 0)).toBe(0);
    expect(calibrationSkipped(c({ case_delay_days: 8 }), "deaths", 0)).toBe(0);
    expect(error(v2({ calibration: { cases: CASES.slice(0, 5), case_delay_days: 30 } }))).toContain("the delay of the cases leaves fewer than 3 periods to fit");
    expect(error(v2({ calibration: { cases: CASES.slice(0, 5), case_delay_days: 30, fit_start: true } }))).toBeNull();
    expect(describeField(en, "calibration", { case_delay_days: 6, case_delay_sd_days: 2 }).value).toBe("cases reported 6 days after infection (sd 2)");
    const deps = makeDeps();
    await run(deps, { disease: "influenza", model: "sir", r0: 2, sim_dur_years: 0.5, calibration: { cases: CASES } });
    expect((await run(deps, { calibration: { case_delay_days: 6 } })).isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ cases: CASES, case_delay_days: 6 });
    // review: a spread is removed with 0, and goes with a delay set to 0
    await run(deps, { calibration: { case_delay_sd_days: 2 } });
    expect(deps.scenario.params!.run.calibration).toMatchObject({ case_delay_days: 6, case_delay_sd_days: 2 });
    expect((await run(deps, { calibration: { case_delay_sd_days: 0 } })).isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ case_delay_days: 6, case_delay_sd_days: null });
    await run(deps, { calibration: { case_delay_sd_days: 2 } });
    expect((await run(deps, { calibration: { case_delay_days: 0 } })).isError).toBeFalsy();
    expect(deps.scenario.params!.run.calibration).toMatchObject({ case_delay_days: 0, case_delay_sd_days: null });
  });

  it("draws one chart per series, and one report figure per series", () => {
    const html = renderToStaticMarkup(createElement(FitChart, { calibration: withDeaths() }));
    expect(html.match(/data-fit="/g)).toHaveLength(2);
    expect(html).toContain("Reported deaths per week");
    expect(html.match(/<circle/g)).toHaveLength(24);
    expect(html.match(/fitted to 12 weeks of reported cases and deaths/g)).toHaveLength(1);
    const alone = renderToStaticMarkup(createElement(FitChart, { calibration: deathsOnly() }));
    expect(alone.match(/data-fit="/g)).toHaveLength(1);
    expect(alone).not.toContain("Reported cases per week");
    // a run stored before deaths were added (no series field) still draws its cases
    expect(renderToStaticMarkup(createElement(FitChart, { calibration: found() })).match(/data-fit="cases"/g)).toHaveLength(1);
    const runs = FIXTURE.runs.map((r, i) => (i === 0 ? { ...r, stats: { ...r.stats, calibration: withDeaths() } } : r));
    const blocks = composeReport({ ...FIXTURE, runs }, NOW, en).sections.find((s) => s.id === "results")!.blocks;
    const figures = blocks.flatMap((b) => (b.kind === "figure" && b.id.startsWith("calibration") ? [b] : []));
    expect(figures.map((f) => [f.id, f.yLabel])).toEqual([["calibration", "Reported cases per week"], ["calibration-deaths", "Reported deaths per week"]]);
    expect(figures[1].lines.map((l) => l.label)).toEqual(["Fitted model", "Reported deaths"]);
    expect(figures[0].caption).toContain("fitted to 12 weeks of reported cases and deaths");
    expect(figures[1].caption).not.toContain("fitted to");
  });
});

/** What a fit found, and its chart, in the page's language (multi-language stage 2). */
describe("a fit's words and chart in every language", () => {
  const LANGUAGES = ["en", "es", "fr", "zh"] as const;
  const DEATHS = [0, 0, 1, 2, 4, 9, 17, 25, 22, 15, 8, 4];
  const deaths = { series: ["cases", "deaths"] as ("cases" | "deaths")[], deaths_observed: DEATHS, deaths_expected: DEATHS.map((v) => v * 1.1), deaths_error: 0.1 };
  const deathsAlone = (over: Partial<CalibrationResult> = {}) => {
    const { observed: _o, expected: _e, expected_low: _l, expected_high: _h, error: _r, ...rest } = found({ ...deaths, series: ["deaths"], ...over });
    void _o; void _e; void _l; void _h; void _r;
    return rest as CalibrationResult;
  };

  it.each(LANGUAGES)("in %s, says what a fit of cases, of deaths and of both found, with one and with three other values fitted", (locale) => {
    const t = catalogueFor(locale);
    const f = t.results.fit;
    const weeks = periodWord(t, 7, true);
    const series = t.parameters.calibration.series;
    const r0 = f.r0Interval(1.81, 1.78, 1.84);
    const share = t.quantities.units.percentage;
    expect(fittedR0Text(t, found())).toBe(r0);
    expect(calibrationText(t, found())).toBe(f.text(r0, 12, weeks, series.cases));
    expect(calibrationText(t, found(deaths))).toBe(f.text(r0, 12, weeks, series.both));
    expect(calibrationText(t, deathsAlone())).toBe(f.text(r0, 12, weeks, series.deaths));
    expect(calibrationText(t, found({ r0_low: undefined, r0_high: undefined, period_days: 3 }))).toBe(f.text(f.r0(1.81), 12, t.parameters.periods.ofDaysPlural(3), series.cases));
    // one other value
    expect(calibrationText(t, found({ fitted: ["r0", "reporting_rate"] }))).toBe(f.textAlso(r0, 12, weeks, series.cases, [f.also.reportingRate(share(30))]));
    expect(calibrationText(t, deathsAlone({ fitted: ["r0", "seed"], seed: 0.00052 }))).toBe(f.textAlso(r0, 12, weeks, series.deaths, [f.also.seed(share(0.052))]));
    expect(calibrationText(t, found({ ...deaths, fitted: ["r0", "death_delay"], death_delay_days: 13.64 }))).toBe(f.textAlso(r0, 12, weeks, series.both, [f.also.deathDelay(13.6)]));
    // three
    expect(calibrationText(t, found({ fitted: ["r0", "reporting_rate", "seed", "start_day"], seed: 0.00052, start_day: 14 }))).toBe(f.textAlso(r0, 12, weeks, series.cases, [f.also.reportingRate(share(30)), f.also.seed(share(0.052)), f.also.start(14)]));
    expect(calibrationText(t, found({ ...deaths, fitted: ["r0", "reporting_rate", "start_day", "death_delay"], start_day: 14, death_delay_days: 13.6 }))).toBe(f.textAlso(r0, 12, weeks, series.both, [f.also.reportingRate(share(30)), f.also.start(14), f.also.deathDelay(13.6)]));
  });

  it("joins the other values with English's own \"and\", and with each other language's list", () => {
    const three = found({ fitted: ["r0", "reporting_rate", "seed", "start_day"], seed: 0.00052, start_day: 14 });
    expect(calibrationText(en, three)).toBe("R₀ 1.81 (95% interval 1.78 to 1.84) fitted to 12 weeks of reported cases, with reporting rate 30% and 0.052% infected on day 0 and counts starting on day 14 fitted too");
    expect(calibrationText(catalogueFor("es"), three)).toBe("R₀ 1.81 (intervalo del 95\u00A0%: 1.78 a 1.84) ajustado a 12 semanas de casos notificados; otros valores ajustados: proporción de notificación del 30\u00A0%, 0.052\u00A0% de infectados el día 0 e inicio de los recuentos el día 14");
    expect(calibrationText(catalogueFor("fr"), three)).toBe("R₀ 1.81 (intervalle à 95\u00A0%\u00A0: 1.78 à 1.84) ajusté sur 12 semaines de cas déclarés\u00A0; autres valeurs ajustées\u00A0: taux de déclaration de 30\u00A0%, 0.052\u00A0% d'infectés au jour 0 et début des décomptes au jour 14");
    expect(calibrationText(catalogueFor("zh"), three)).toBe("R₀ 1.81（95% 区间 1.78 至 1.84），基于 12 周的报告病例拟合得出；同时拟合了报告率（30%）、第 0 天的感染比例（0.052%）和计数起始日（第 14 天）");
    // what the assistant reads stays English whatever the page's language
    expect(calibrationTold(three).summary).toBe(calibrationText(en, three));
  });

  // the notes are made from the stored result when the page is drawn, so a run stored before this stage has them in the page's language too
  it.each(["es", "fr", "zh"] as const)("in %s, names each chart in one sentence of the language, and writes the fit's notes in it, unmarked", (locale) => {
    const t = catalogueFor(locale);
    const f = t.results.fit;
    const c = found({ ...deaths, stand_in: "well_mixed" });
    const html = renderIn(locale, createElement(FitChart, { calibration: c })).replaceAll("&#x27;", "'");
    const week = t.parameters.periods.week;
    for (const s of [f.series.cases, f.series.deaths]) {
      expect(html).toContain(`aria-label="${f.figure(s, week)}"`);
      expect(html).toContain(`${f.perPeriod(s, week)}</span>`);
    }
    expect(html).toContain(`${f.model}</span>`);
    expect(html).toContain(`${f.band}</span>`);
    expect(html).toContain(`<span>${t.common.days}</span>`);
    expect(html).toContain(`<span class="block text-ink">${f.sentence(calibrationText(t, c))}</span>`);
    const notes = calibrationNotes(t, c);
    expect(notes.length).toBeGreaterThan(2);
    for (const note of notes) expect(html).toContain(`<span class="mt-1 block">${note}</span>`);
    expect(html).not.toContain("lang=");
    expect(html).not.toContain("Reported cases");
  });

  it("tells the assistant the notes in English, as the report writes them", () => {
    const c = found({ ...deaths, stand_in: "well_mixed", fitted: ["r0", "death_delay"], death_delay_days: 1 });
    expect(calibrationTold(c).notes).toEqual(calibrationNotes(en, c));
    const runs = FIXTURE.runs.map((r, i) => (i === 0 ? { ...r, stats: { ...r.stats, calibration: c } } : r));
    const written = composeReport({ ...FIXTURE, runs }, NOW, en).sections.flatMap((section) => section.blocks).flatMap((block) => (block.kind === "note" ? [block.text] : []));
    for (const note of calibrationNotes(en, c)) expect(written).toContain(note);
  });
});

/** A fit's notes in the page's language (multi-language stage 3): each result of notes.txt, in each language. */
describe("a fit's notes in every language", () => {
  /** The numbers a text holds, in order: digits in a name (R0, COVID-19) belong to the name, and a sentence's full stop or comma is not the number's. */
  const numbersIn = (text: string) => [...text.matchAll(/(?<![\p{L}\p{N}_-])\d[\d,.]*/gu)].map(([n]) => n.replace(/[.,]+$/, ""));

  it("covers every result recorded in notes.txt, a death delay of one day among them", () => {
    expect(FIT_BRANCHES.length).toBeGreaterThan(100);
    expect(calibrationNotes(en, FIT_BRANCHES.find(([name]) => name === "the deaths' delay at the shortest the search allows")![1]).join(" ")).toContain(": 1 day, a spread");
  });

  it.each(["es", "fr", "zh"] as const)("in %s: as many notes as in English, in the same order, with the same numbers, none of them English, R₀ kept", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { notes: { fit: en.notes.fit } });
    for (const [name, fit] of FIT_BRANCHES) {
      const told = calibrationNotes(en, fit);
      const shown = calibrationNotes(t, fit);
      expect(shown, name).toHaveLength(told.length);
      shown.forEach((note, i) => {
        const said = `${name}\n${note}\n${told[i]}`;
        expect(told, said).not.toContain(note);
        expect(englishShown(note, english), said).toEqual([]);
        expect(numbersIn(note), said).toEqual(numbersIn(told[i]));
        if (told[i].includes("R₀")) expect(note, said).toContain("R₀");
        expect(note.at(-1), said).toBe(locale === "zh" ? "。" : ".");
      });
    }
  });
});
