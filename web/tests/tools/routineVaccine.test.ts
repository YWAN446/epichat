import { describe, expect, it } from "vitest";
import { InterventionSchema, validateParams } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { interventionLines } from "@/lib/client/format";
import { makeDeps } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const entry = (raw: Record<string, unknown>) => InterventionSchema.parse(raw);
const BIRTHS = { "demographics.use_demographics": true };
const vaccines = (deps: ReturnType<typeof makeDeps>) => (deps.scenario.params?.interventions ?? []).filter((i) => i.type === "vaccine");

/** Routine vaccination is a share of each birth cohort, given at one age (the owner, 2026-12-07; Starsim's ss.at_age). Before, it was
 * a yearly rate over everyone eligible: with no ages 80% of the whole population each year, and 64% of births in a compartmental run. */
describe("routine vaccination at an age", () => {
  it("an entry with an age is routine; a routine entry without one is a campaign, or the immunity at the start", () => {
    expect(entry({ type: "vaccine", coverage: 0.8, start_day: 1, at_age_months: 9 })).toMatchObject({ kind: "routine", at_age_months: 9 });
    expect(entry({ type: "vaccine", kind: "campaign", coverage: 0.8, at_age_months: 9 }).kind).toBe("routine");
    // the older shapes: from a later day, a campaign to the run's end; at day 0 with an efficacy, protection from the start
    expect(entry({ type: "vaccine", coverage: 0.5, start_day: 30 })).toMatchObject({ kind: "campaign", start_day: 30, end_day: null });
    expect(entry({ type: "vaccine", coverage: 0.5, efficacy: 0.9 })).toMatchObject({ kind: "campaign", start_day: 0, end_day: 0 });
    expect(entry({ type: "vaccine", coverage: 0.5 })).toMatchObject({ kind: "routine", at_age_months: null });      // folded into the immunity at the start
    expect(InterventionSchema.safeParse({ type: "vaccine", coverage: 0.8, at_age_months: 9, age_max: 5 }).success).toBe(false);
    expect(entry({ type: "vaccine", coverage: 0.8, at_age_months: 0 })).toMatchObject({ kind: "routine", at_age_months: 0 });   // at birth: runs since Starsim 4.0.0 (its issue 1647)
    expect(InterventionSchema.safeParse({ type: "vaccine", coverage: 0.8, at_age_months: -1 }).success).toBe(false);
  });

  it("needs births and deaths, and an age the library's groups have", () => {
    const routine = { type: "vaccine", coverage: 0.8, start_day: 1, at_age_months: 9 };
    const without = validateParams({ schema_version: 2, interventions: [routine] });
    expect(without.ok).toBe(false);
    expect(!without.ok && without.error).toContain("needs births and deaths");
    expect(validateParams({ schema_version: 2, demographics: { use_demographics: true }, interventions: [routine] }).ok).toBe(true);
    const library = (months: number) => validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 3 }, demographics: { use_demographics: true },
      interventions: [{ ...routine, at_age_months: months }] });
    expect(library(60).ok).toBe(true);
    const off = library(9);
    expect(!off.ok && off.error).toContain("must be at birth (0) or at one of 60, 180, 420, 720, 960 months");
    expect(library(0).ok).toBe(true);
  });

  it("reads as a share of each birth cohort", () => {
    const p = validateParams({ schema_version: 2, demographics: { use_demographics: true }, interventions: [
      { type: "vaccine", coverage: 0.8, start_day: 1, at_age_months: 9 }, { type: "vaccine", coverage: 0.9, start_day: 0, end_day: 300, at_age_months: 12, efficacy: 0.95 },
      { type: "vaccine", coverage: 0.7, start_day: 1, at_age_months: 0 }] });
    expect(p.ok && interventionLines(en, p.params)).toEqual([
      "Routine vaccination: 80% of each birth cohort at 9 months from day 1",
      "Routine vaccination: 90% of each birth cohort at 1 year, days 0–300, efficacy 95%",
      "Routine vaccination: 70% of each birth cohort at birth from day 1",
    ]);
  });

  it("asked for by name with no age, takes the disease's usual age and says so", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, advanced: BIRTHS, interventions: [{ type: "vaccine", kind: "routine", coverage: 0.8, start_day: 1 }] });
    expect(out.isError).toBeFalsy();
    expect(vaccines(deps)).toEqual([expect.objectContaining({ kind: "routine", at_age_months: 9, coverage: 0.8, start_day: 1 })]);
    expect(JSON.parse(out.content).applied.routine_age_months).toEqual({ months: 9, assumed: true });
    const flu = makeDeps();
    await run(flu, { disease: "influenza", model: "sir", r0: 1.5, dur_inf_days: 5, advanced: BIRTHS, interventions: [{ type: "vaccine", kind: "routine", coverage: 0.5 }] });
    expect(vaccines(flu)).toEqual([expect.objectContaining({ kind: "routine", at_age_months: 12 })]);
    // an age given stands, and is not reported as assumed
    const given = JSON.parse((await run(deps, { interventions: [{ type: "vaccine", coverage: 0.85, start_day: 1, at_age_months: 12 }] })).content);
    expect(given.applied.routine_age_months).toBeUndefined();
    expect(vaccines(deps)).toEqual([expect.objectContaining({ at_age_months: 12, coverage: 0.85 })]);
  });

  it("is refused without births, with the way out", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, interventions: [{ type: "vaccine", kind: "routine", coverage: 0.8 }] });
    expect(out.isError).toBe(true);
    expect(out.content).toContain("needs births and deaths");
  });

  it("stands beside a campaign and the coverage at the start; each is changed or dropped on its own", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, advanced: BIRTHS, vaccine_coverage: 0.8,
      interventions: [{ type: "vaccine", coverage: 0.8, start_day: 1, at_age_months: 9 }] });
    expect(deps.scenario.params?.disease.initial_immune_frac).toBe(0.8);
    expect(vaccines(deps)).toHaveLength(1);
    // a catch-up campaign does not replace the routine entry
    await run(deps, { interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.9, start_day: 30, end_day: 60, age_max: 5 }] });
    expect(vaccines(deps).map((i) => i.kind).sort()).toEqual(["campaign", "routine"]);
    // a second campaign replaces the first, and a new routine entry the old one
    await run(deps, { interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.7, start_day: 40, end_day: 80 }, { type: "vaccine", coverage: 0.9, start_day: 1, at_age_months: 12 }] });
    expect(vaccines(deps).map((i) => [i.kind, i.coverage]).sort()).toEqual([["campaign", 0.7], ["routine", 0.9]]);
    // the coverage at the start changes without touching either
    await run(deps, { vaccine_coverage: 0.85 });
    expect(deps.scenario.params?.disease.initial_immune_frac).toBe(0.85);
    expect(vaccines(deps)).toHaveLength(2);
    await run(deps, { remove_interventions: ["vaccine:campaign"] });
    expect(vaccines(deps).map((i) => i.kind)).toEqual(["routine"]);
    await run(deps, { remove_interventions: ["vaccine:routine"] });
    expect(vaccines(deps)).toEqual([]);
    expect(deps.scenario.params?.disease.initial_immune_frac).toBe(0.85);
  });

  it("a start day with the shortcut is a campaign, and leaves routine vaccination alone", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", r0: 15, dur_inf_days: 8, advanced: BIRTHS, interventions: [{ type: "vaccine", coverage: 0.8, start_day: 1, at_age_months: 9 }] });
    await run(deps, { vaccine_coverage: 0.6, vaccine_start_day: 30 });
    expect(vaccines(deps).map((i) => [i.kind, i.coverage, i.start_day, i.end_day]).sort()).toEqual([["campaign", 0.6, 30, null], ["routine", 0.8, 1, null]]);
    // and start day 0 takes the shortcut's campaign back to immunity at the start (review)
    await run(deps, { vaccine_start_day: 0 });
    expect(deps.scenario.params?.disease.initial_immune_frac).toBe(0.6);
    expect(vaccines(deps).map((i) => i.kind)).toEqual(["routine"]);
  });
});
