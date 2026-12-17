import { describe, expect, it } from "vitest";
import { immuneAtStart, validateParams } from "@/lib/sim/params";
import { parameterGroups } from "@/lib/client/parameters";
import { en } from "@/lib/i18n/catalogue/en";
import type { SimParams } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { VACCINATED_UNDER_AGE, fetchVaccinationCoverage } from "@/lib/tools/fetchVaccinationCoverage";
import { scenarioSources } from "@/lib/tools/sources";
import { makeDeps, rf } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const parameterRows = (p: SimParams): [string, string][] => parameterGroups(en, p).flatMap((group) => group.rows.map((row) => [row.label, row.value] as [string, string]));
const fetched = async () => {
  const deps = makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")] });
  await run(deps, { model: "sir", disease: "measles" });
  const out = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
  return { deps, out };
};

/** The owner, 2026-12-07: a fetched vaccination coverage is of recent birth cohorts, so it holds for the people under 40; older
 *  people are left to the past-infection share, which the assistant asks for and sets for the people of 40 and over. */
describe("the shares immune at the start hold for their ages", () => {
  it("a fetched coverage is applied to the people under 40, and says so", async () => {
    const { deps, out } = await fetched();
    expect(deps.scenario.params!.disease).toMatchObject({ initial_immune_frac: 0.88, vaccinated_under_age: VACCINATED_UNDER_AGE });
    expect(out.applied).toMatchObject({ applied_vaccine_coverage: 0.88, applied_to_ages_under: 40 });
    expect(parameterRows(deps.scenario.params!)).toContainEqual(["Initially immune", "88% of people under 40"]);
    expect(deps.scenario.params!.interventions).toEqual([]);
    // live pass, 2026-12-07: the age the fetch set read "set in chat" beside "fetched"
    const sources = scenarioSources(deps.scenario, deps);
    expect(sources["disease.initial_immune_frac"]).toBe(sources["disease.vaccinated_under_age"]);
    expect(sources["disease.vaccinated_under_age"]).toBe("fetch");
    await run(deps, { advanced: { "disease.vaccinated_under_age": 60 } });
    expect(scenarioSources(deps.scenario, deps)["disease.vaccinated_under_age"]).not.toBe("fetch");
  });

  it("a campaign goes on top, a refetch keeps an age the user changed, and the user's own coverage is for everyone", async () => {
    const { deps } = await fetched();
    await run(deps, { interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.5, start_day: 30, end_day: 60, age_max: 5 }] });
    expect(deps.scenario.params!.disease).toMatchObject({ initial_immune_frac: 0.88, vaccinated_under_age: 40 });
    expect(deps.scenario.params!.interventions).toHaveLength(1);
    await run(deps, { remove_interventions: ["vaccine"], advanced: { "disease.vaccinated_under_age": 60 } });
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps);
    expect(deps.scenario.params!.disease).toMatchObject({ initial_immune_frac: 0.88, vaccinated_under_age: 60 });
    const own = JSON.parse((await run(deps, { vaccine_coverage: 0.7 })).content);
    expect(deps.scenario.params!.disease).toMatchObject({ initial_immune_frac: 0.7, vaccinated_under_age: null });
    expect(own.applied.vaccine_coverage).toBe(0.7);
  });

  it("a past-infection share can be given for the people of an age and over", async () => {
    const { deps } = await fetched();
    const out = JSON.parse((await run(deps, { past_infection: { share: 0.95, min_age: 40 } })).content);
    expect(deps.scenario.params!.disease).toMatchObject({ past_infection_frac: 0.95, past_infection_min_age: 40 });
    expect(out.applied.past_infection).toEqual({ share: 0.95, ages_from: 40 });
    expect(out.config.past_infection).toMatchObject({ share: 0.95, ages_from: 40 });
    // default ages 29% / 61% / 10%: under 40 is 0.29 + 0.61 × 22/47
    const under = 0.29 + (0.61 * 22) / 47;
    expect(immuneAtStart(deps.scenario.params!)).toBeCloseTo(0.88 * under + 0.95 * (1 - under), 9);
    expect(parameterRows(deps.scenario.params!).find(([label]) => label === "Immune from past infection")?.[1]).toMatch(/^95% of people 40 and over \(with vaccination, about \d+% of everyone immune at the start\)$/);
    expect((await run(deps, { past_infection: { share: 0.5, min_age: 0 } })).content).toMatch(/min_age is an age in years/);
    await run(deps, { past_infection: { share: 0 } });
    expect(deps.scenario.params!.disease).toMatchObject({ past_infection_frac: 0, past_infection_min_age: null });
  });

  it("with a country's pyramid the estimate follows the pyramid (the figures tests/test_immune_by_age.py pins)", () => {
    const at = (country: string, disease: Record<string, unknown>) => {
      const r = validateParams({ schema_version: 2, disease, demographics: { age_source: "un_wpp", country, age_pct_under18: 44, age_pct_18_64: 53, age_pct_over65: 3 } });
      if (!r.ok) throw new Error(r.error);
      return immuneAtStart(r.params);
    };
    expect(at("KEN", { initial_immune_frac: 0.88, vaccinated_under_age: 40 })).toBeCloseTo(0.705, 2);
    expect(at("JPN", { initial_immune_frac: 0.88, vaccinated_under_age: 40 })).toBeCloseTo(0.318, 2);
    expect(at("KEN", { past_infection_frac: 0.9, past_infection_min_age: 110 })).toBe(0);
  });

  it("the age limits go when the scenario moves to a library disease, and with their shares (review)", async () => {
    const { deps } = await fetched();
    await run(deps, { past_infection: { share: 0.9, min_age: 40 } });
    const again = JSON.parse((await run(deps, { past_infection: { share: 0.8 } })).content);       // without min_age: for everyone
    expect(deps.scenario.params!.disease).toMatchObject({ past_infection_frac: 0.8, past_infection_min_age: null });
    expect(again.config.past_infection.ages_from).toBeUndefined();
    await run(deps, { past_infection: { share: 0.9, min_age: 40 } });
    await run(deps, { advanced: { "disease.past_infection_frac": 0 } });
    expect(deps.scenario.params!.disease.past_infection_min_age).toBeNull();
    const library = await run(deps, { disease: "covid-19", library: "covid", r0: 3 });
    expect(library.isError).toBeFalsy();
    expect(deps.scenario.params!.disease).toMatchObject({ library: "covid", vaccinated_under_age: null, past_infection_min_age: null });
  });

  it("a library disease takes the shares for everyone", () => {
    const r = validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 3, initial_immune_frac: 0.5, vaccinated_under_age: 40 } });
    expect(r.ok).toBe(false);
  });
});
