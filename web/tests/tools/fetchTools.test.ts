import stateAges from "@/data/us_state_ages.json";
import { nationalNote } from "@/lib/client/format";
import { populationView } from "@/lib/tools/population";
import { describe, expect, it } from "vitest";

import { approxR0, getTreatment, getVaccine } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { BUNDLED_HOUSEHOLDS, BUNDLED_MATRICES, BUNDLED_PYRAMID, fetchDemographics } from "@/lib/tools/fetchDemographics";
import { fetchHealthSystem } from "@/lib/tools/fetchHealthSystem";
import indicators from "@/data/vaccine_indicators.json";
import { VACCINE_CODES, fetchVaccinationCoverage, stateCoverageField } from "@/lib/tools/fetchVaccinationCoverage";
import { sourceOfCitation } from "@/lib/client/format";
import { makeDeps, rf } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";
import { catalogueFor } from "@/lib/i18n/catalogue";

async function configured(deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) {
  await configureSimulation({ model: "sir", ...input } as never, deps);                // these tests are not about the disease's default model
  return deps;
}

describe("fetch_demographics", () => {
  const kenya = [
    rf("age_distribution_pct", { "0-17": 38.6, "18-64": 57.6, "65+": 3.8 }, "UN WPP 2024, Kenya (KEN), 2024"),
    rf("total_population", 213_000_000, "UN WPP 2024"),
    rf("birth_rate", 12.3, "UN WPP 2024"),
    rf("death_rate", 7.1, "UN WPP 2024"),
  ];

  it("says the 10 infected people a compartmental run will start with, once the population it sets makes the default share more (review, 2026-12-15)", async () => {
    const deps = makeDeps({ unWpp: kenya });
    const before = JSON.parse((await configureSimulation({ disease: "influenza", model: "sir", solver: "ode" } as never, deps)).content);
    expect(before.default_start).toBeUndefined();                                                    // no population yet: five of the 10,000
    const out = JSON.parse((await fetchDemographics({ country_iso3: "ken" }, deps)).content);
    expect(out.default_start).toEqual({ infected_people: 10, default_share_would_be: 106_500 });
    const agents = makeDeps({ unWpp: kenya });
    await configureSimulation({ disease: "influenza", model: "sir", solver: "abm" } as never, agents);
    expect(JSON.parse((await fetchDemographics({ country_iso3: "ken" }, agents)).content).default_start).toBeUndefined();
  });

  it("applies age structure, population, and vital rates", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "dengue", n_agents: 50000 });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "ken" }, deps)).content);
    const p = deps.scenario.params!;
    expect(p.demographics.age_pct_under18).toBe(43.9);                  // the bundled WPP 2024 share overrides the API's broad groups
    expect(p.network.network_type).toBe("age_structured");
    expect(deps.scenario.totalPopulation).toBe(213_000_000);
    expect(p.demographics.birth_rate).toBe(12.3);
    expect(p.demographics.use_demographics).toBe(true);
    expect(p.demographics.country).toBe("KEN");
    expect(deps.scenario.dataSources).toHaveLength(6);                   // the API's four, the pyramid replacing its age groups, plus the household size and the matrix
    expect(out.citations[0]).toContain("UN WPP");
    expect(out.applied.total_population).toBe(213_000_000);
    expect(deps.queries[0]).toEqual({ source: "un_wpp", indicators: [55, 59, 71, 49], locationId: 404 });
  });

  it("tags the matrix with its study, says when a place has none, and then takes a school closure only with one (network audit)", async () => {
    const closure = { interventions: [{ type: "contact_reduction", layer: "school", scale: 1, start_day: 30, end_day: 72 }] };
    const japan = await configured(makeDeps({ unWpp: kenya }), { disease: "influenza" });
    const jp = JSON.parse((await fetchDemographics({ country_iso3: "JPN" }, japan)).content);
    expect(jp.applied.contact_matrix).toBe("prem_2017:JPN");                 // Prem 2021 has no Japan: Starsim's data gives the 2017 one
    expect(japan.scenario.params!.network.contacts_source).toBe("prem_2017:JPN");
    expect((await configureSimulation(closure as never, japan)).isError).toBeFalsy();
    expect(japan.scenario.params!.network.network_type).toBe("age_structured");
    const somalia = await configured(makeDeps({ unWpp: kenya }), { disease: "influenza" });
    const so = JSON.parse((await fetchDemographics({ country_iso3: "SOM" }, somalia)).content);
    expect(so.applied.contact_matrix).toBeUndefined();
    expect(so.applied.contact_matrix_note).toMatch(/No contact matrix exists for this place/);
    expect((await configureSimulation(closure as never, somalia)).content).toMatch(/needs contacts by setting/);
    // review: Kenya's settings do not stay under another country's name
    const moved = await configured(makeDeps({ unWpp: kenya }), { disease: "influenza" });
    await fetchDemographics({ country_iso3: "KEN" }, moved);
    expect((await configureSimulation(closure as never, moved)).isError).toBeFalsy();
    const refused = await fetchDemographics({ country_iso3: "SOM" }, moved);
    expect(refused.content).toMatch(/nothing was applied\. The scenario reduces school contacts.*none exists for SOM/);
    expect(moved.scenario.params!.demographics.country).toBe("KEN");
    expect((await configureSimulation({ country_iso3: "TZA" } as never, moved)).content).toMatch(/still Kenya's while its country is /);
    await configureSimulation({ remove_interventions: ["contact_reduction"] } as never, moved);
    const reset = JSON.parse((await fetchDemographics({ country_iso3: "SOM" }, moved)).content);
    expect(reset.applied.contact_matrix_note).toMatch(/back to the illustrative default \(they were KEN's\)/);
    expect(moved.scenario.params!.network).toMatchObject({ contacts_source: "polymod_default", contacts: { children_children: 7 } });
  });

  it("falls back to the sim service when the UN call returns nothing", async () => {
    const deps = await configured(makeDeps({ unWpp: [], fallback: { birth_rate: 27.3, death_rate: 7.2, source: "UN WPP 2024 — KEN (2022)" } }), { disease: "dengue" });
    const out = await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(deps.scenario.params?.demographics.birth_rate).toBe(27.3);
    expect(JSON.parse(out.content).citations).toEqual(["UN WPP 2024 — KEN (2022)", "UN WPP 2024 — KEN (2022)", BUNDLED_PYRAMID, BUNDLED_HOUSEHOLDS, BUNDLED_MATRICES]);
    expect(out.payload).toMatchObject({ kind: "data", source: "sim_fallback", iso3: "KEN" });
  });

  it("falls back when the country is not in the UN table, and reports when both fail", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya, fallback: null }), { disease: "dengue" });
    // Antarctica has no UN WPP population series, so the table has no row for it.
    const out = await fetchDemographics({ country_iso3: "ATA" }, deps);
    expect(deps.queries).toEqual([]);
    expect(out.content).toBe("FETCH ERROR: No demographic data found for ATA in UN WPP, WHO Mortality Database, or World Bank Data360");
    expect(out.isError).toBe(true);
  });

  it("requires configuration first", async () => {
    const out = await fetchDemographics({ country_iso3: "BRA" }, makeDeps({ unWpp: kenya }));
    expect(out.content).toBe("Call configure_simulation first to establish the simulation before fetching data.");
    expect(out.isError).toBe(true);
  });

  it("holds the R0 across the network switch", async () => {
    const deps = makeDeps({ unWpp: [kenya[0], kenya[2], kenya[3]] });
    const configured0 = JSON.parse((await configureSimulation({ disease: "measles", disease_type: "seir", dur_exp_days: 11, dur_inf_days: 8, r0: 15, n_agents: 5000 } as never, deps)).content);
    expect(configured0.approx_r0).toBe(15);
    const betaBefore = deps.scenario.params!.disease.beta;
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    expect(deps.scenario.params!.network.network_type).toBe("age_structured");
    expect(deps.scenario.params!.disease.beta).not.toBe(betaBefore);
    expect(out.approx_r0).toBe(15);
    expect(out.applied.beta_recalibrated_to_hold_r0).toBe(15);
    expect(out.warnings).toEqual([]);
  });

  it("flags an out-of-range R0 after the fetch even without a switch", async () => {
    const deps = await configured(makeDeps({ unWpp: [kenya[2], kenya[3]] }), { disease: "measles", r0: 15, dur_inf_days: 30 });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    expect(out.warnings.some((w: string) => w.includes("outside the literature range"))).toBe(true);
  });

  it("applies partial API fields; the bundled pyramid still switches the network and the R0 is held", async () => {
    const deps = await configured(makeDeps({ unWpp: [kenya[2], kenya[3]] }), { disease: "dengue", r0: 3 });
    const beta = deps.scenario.params!.disease.beta;
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    const p = deps.scenario.params!;
    expect(p.network.network_type).toBe("age_structured");
    expect(p.disease.beta).not.toBe(beta);
    expect(approxR0(p)).toBeCloseTo(3, 6);
    expect(p.demographics.use_demographics).toBe(true);
    expect(Object.keys(out.applied).sort()).toEqual(["age_source", "age_structure_pct", "beta_recalibrated_to_hold_r0", "birth_rate", "contact_matrix", "death_rate", "household_size", "network_type"]);
    expect(out.applied.birth_rate).toBe(12.3);
    expect(deps.scenario.totalPopulation).toBeNull();
  });

  it("carries the parameters after the fetch for the Parameters section", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "dengue", n_agents: 50000 });
    const out = await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(out.payload).toMatchObject({ kind: "data", params: deps.scenario.params });
    expect((out.payload as { params: { network: { network_type: string } } }).params.network.network_type).toBe("age_structured");
    expect(JSON.parse(out.content).params).toBeUndefined();
  });

  it("reports an adapter failure as a FETCH ERROR", async () => {
    const deps = await configured(makeDeps({ unWpp: new Error("UN is down"), fallback: null }), { disease: "dengue" });
    const out = await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(out.content).toBe("FETCH ERROR: UN is down");
    expect(out.isError).toBe(true);
  });
});

describe("an area and the health-system data (final review 4)", () => {
  it("an area change rescales a capacity from the health-system data, not one the user typed", async () => {
    const deps = await configured(makeDeps({ wbData360: [rf("treatment_capacity", 2.0, "WB WDI, KEN, 2021")] }), { disease: "measles", country_iso3: "KEN", n_agents: 10000, treatment_capacity: 10 });
    deps.scenario.totalPopulation = 55_000_000;
    await fetchHealthSystem({ country_iso3: "KEN" }, deps);
    expect(getTreatment(deps.scenario.params!)?.capacity).toBe(110_000);
    const out = JSON.parse((await configureSimulation({ area: { name: "Example County", population: 2_000_000 } } as never, deps)).content);
    expect(getTreatment(deps.scenario.params!)?.capacity).toBe(4_000);
    expect(out.applied.treatment_capacity_rescaled_to_area).toBe(4_000);
    await configureSimulation({ treatment_capacity: 300 } as never, deps);
    await configureSimulation({ area: { name: "Other County", population: 1_000_000 } } as never, deps);
    expect(getTreatment(deps.scenario.params!)?.capacity).toBe(300);
  });
});

describe("fetch_health_system", () => {
  const fields = [
    { ...rf("treatment_capacity", 2.52, "WB WDI, KEN, 2021"), description: "hospital beds/1,000", alternatives: [{ ...rf("treatment_capacity", 0.2, "WB WDI, KEN, 2021"), description: "physicians/1,000" }] },
    { ...rf("uhc_coverage", 56, "WB WDI, KEN, 2022"), description: "UHC service coverage index 0–100" },
  ];

  it("applies capacity to an existing treatment", async () => {
    const deps = await configured(makeDeps({ wbData360: fields }), { disease: "measles", n_agents: 100000, treatment_capacity: 10 });
    const out = JSON.parse((await fetchHealthSystem({ country_iso3: "KEN" }, deps)).content);
    expect(getTreatment(deps.scenario.params!)?.capacity).toBe(252);
    expect(out.applied).toEqual({ treatment_capacity: 2.52, uhc_coverage: 56, applied_treatment_capacity: 252 });
    expect(out.citations).toEqual(["WB WDI, KEN, 2021", "WB WDI, KEN, 2022"]);
    expect(deps.queries[0]).toEqual({ source: "wb_data360", indicatorCodes: ["WB_WDI_SH_MED_BEDS_ZS", "WB_WDI_SH_MED_PHYS_ZS", "WB_WDI_SH_MED_NUMW_P3", "WB_WDI_SH_UHC_SRVS_CV_XD"], locationCode: "KEN" });
  });

  it("health-system capacity uses the population (round-1 spec 3: people a day)", async () => {
    const deps = await configured(makeDeps({ wbData360: [rf("treatment_capacity", 2.0, "WB WDI, KEN, 2021")] }), { disease: "measles", n_agents: 10000, treatment_capacity: 10 });
    deps.scenario.totalPopulation = 2_000_000;
    await fetchHealthSystem({ country_iso3: "KEN" }, deps);
    expect(getTreatment(deps.scenario.params!)?.capacity).toBe(4000);
  });

  it("records only when there is no treatment intervention", async () => {
    const deps = await configured(makeDeps({ wbData360: fields }), { disease: "measles" });
    const out = await fetchHealthSystem({ country_iso3: "KEN" }, deps);
    expect(getTreatment(deps.scenario.params!)).toBeNull();
    expect(deps.scenario.dataSources).toHaveLength(2);
    expect(out.payload).toMatchObject({ kind: "data", params: deps.scenario.params });
  });

  it("carries the parameters with the applied capacity", async () => {
    const deps = await configured(makeDeps({ wbData360: fields }), { disease: "measles", n_agents: 100000, treatment_capacity: 10 });
    const out = await fetchHealthSystem({ country_iso3: "KEN" }, deps);
    expect(out.payload).toMatchObject({ kind: "data", params: { interventions: [{ type: "treatment", capacity: 252 }] } });
  });

  it("reports empty and failed fetches", async () => {
    const empty = await configured(makeDeps({ wbData360: [] }), { disease: "measles" });
    expect((await fetchHealthSystem({ country_iso3: "KEN" }, empty)).content).toBe("FETCH ERROR: no health-system data returned for KEN");
    const down = await configured(makeDeps({ wbData360: new Error("timeout") }), { disease: "measles" });
    expect((await fetchHealthSystem({ country_iso3: "KEN" }, down)).content).toBe("FETCH ERROR: timeout");
    expect((await fetchHealthSystem({ country_iso3: "KEN" }, makeDeps())).content).toMatch(/^Call configure_simulation first/);
  });
});

describe("fetch_vaccination_coverage", () => {
  it("applies the coverage at the start beside routine vaccination, and a refetch leaves the routine entry (review, 2026-12-07)", async () => {
    const routine = { type: "vaccine", coverage: 0.8, start_day: 0, at_age_months: 9 };
    const deps = await configured(makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")] }), { disease: "measles", advanced: { "demographics.use_demographics": true }, interventions: [routine] });
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps);
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.88);
    expect(deps.scenario.params!.interventions).toEqual([expect.objectContaining({ kind: "routine", at_age_months: 9, coverage: 0.8 })]);
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps);
    expect(deps.scenario.params!.interventions).toEqual([expect.objectContaining({ kind: "routine", at_age_months: 9, coverage: 0.8 })]);
  });

  it("applies the coverage at the start beside a campaign of the run; a vaccine on day 0 is the scenario's own figure (test run, 2026-12-11)", async () => {
    const unicef = [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")];
    // a campaign for the under-fives from day 30 to 60: a measure of the run, so the country's coverage still holds at the start
    const later = { type: "vaccine", kind: "campaign", coverage: 0.6, age_min: 0, age_max: 5, start_day: 30, end_day: 60 };
    const deps = await configured(makeDeps({ unicef }), { disease: "measles", interventions: [later] });
    const out = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
    expect(out.applied).toEqual({ mcv1_coverage: 88, applied_vaccine_coverage: 0.88, applied_to_ages_under: 40 });
    expect(deps.scenario.params!.disease).toMatchObject({ initial_immune_frac: 0.88, vaccinated_under_age: 40 });
    expect(deps.scenario.params!.interventions).toEqual([expect.objectContaining({ kind: "campaign", coverage: 0.6, age_max: 5, start_day: 30, end_day: 60 })]);
    // so does a campaign over a window that opens on day 0
    const window = await configured(makeDeps({ unicef }), { disease: "measles", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.3, start_day: 0, end_day: 30 }] });
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, window);
    expect(window.scenario.params!.disease.initial_immune_frac).toBe(0.88);
    expect(window.scenario.params!.interventions).toEqual([expect.objectContaining({ coverage: 0.3, start_day: 0, end_day: 30 })]);
    // and one from day 0 with no end day, which is spread to the end of the run (review)
    const open = await configured(makeDeps({ unicef }), { disease: "measles", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.6, age_max: 5 }] });
    expect(open.scenario.params!.interventions).toEqual([expect.objectContaining({ kind: "campaign", start_day: 0, end_day: null })]);
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, open);
    expect(open.scenario.params!.disease.initial_immune_frac).toBe(0.88);
    expect(open.scenario.params!.interventions).toEqual([expect.objectContaining({ kind: "campaign", coverage: 0.6, age_max: 5, end_day: null })]);
    // a vaccine given on day 0 alone is the user's figure for the start: the fetch records the source and leaves it
    const own = await configured(makeDeps({ unicef }), { disease: "measles", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.6, efficacy: 0.9, start_day: 0, end_day: 0 }] });
    const kept = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, own)).content);
    expect(kept.applied).toEqual({ mcv1_coverage: 88 });
    expect(own.scenario.params!.disease.initial_immune_frac).toBe(0);
    expect(own.scenario.params!.interventions).toEqual([expect.objectContaining({ coverage: 0.6, efficacy: 0.9, start_day: 0, end_day: 0 })]);
    expect(own.scenario.dataSources.some((f) => f.field === "mcv1_coverage")).toBe(true);
  });

  it("reads the disease in the page's language: \"gripe\" is influenza on a Spanish page", async () => {
    const spanish = await configured(makeDeps({ texts: catalogueFor("es") }), { disease: "influenza" });
    expect((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "gripe" }, spanish)).content).toBe("NO VACCINE INDICATOR: no routine-immunization coverage indicator is available for influenza.");
    // and rubella's Spanish name without its accent, which is the database's English alias of measles
    const rubella = await configured(makeDeps({ texts: catalogueFor("es"), unicef: [rf("rcv1_coverage", 80, "WHO/UNICEF estimates, KEN, 2025")] }), { disease: "rubella" });
    await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "rubeola" }, rubella);
    expect(rubella.queries[0]).toEqual({ source: "unicef", indicatorCodes: ["IM_RCV1"], locationCode: "KEN" });
    // an English page as before
    const english = await configured(makeDeps(), { disease: "influenza" });
    expect((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "gripe" }, english)).content).toBe("NO VACCINE INDICATOR: no routine-immunization coverage indicator is available for gripe.");
  });

  it("adds a vaccine intervention once", async () => {
    const deps = await configured(makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")] }), { disease: "measles" });
    const first = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.88); // routine coverage is pre-existing immunity at the start
    expect(getVaccine(deps.scenario.params!)).toBeNull();
    expect(first.applied).toEqual({ mcv1_coverage: 88, applied_vaccine_coverage: 0.88, applied_to_ages_under: 40 });   // recent birth cohorts: the people under 40
    expect(deps.queries[0]).toEqual({ source: "unicef", indicatorCodes: ["IM_MCV1", "IM_MCV2"], locationCode: "KEN" });
    expect(first.citations).toEqual(["WHO/UNICEF estimates, KEN, 2025"]);
    const second = await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps);
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.88);
    expect(second.payload).toMatchObject({ kind: "data", params: { disease: { initial_immune_frac: 0.88 } } });
  });

  it("uses a US state's own coverage from CDC's survey, and the country's everywhere else (the owner's decision, 2026-12-05)", async () => {
    const national = [rf("mcv1_coverage", 91, "WHO/UNICEF estimates, USA, 2025")];
    const deps = await configured(makeDeps({ unicef: national }), { disease: "measles", country_iso3: "USA", area: { name: "Georgia" } });
    expect(deps.scenario.area?.name).toBe("Georgia");
    const out = await fetchVaccinationCoverage({ country_iso3: "usa", disease: "measles" }, deps);
    const body = JSON.parse(out.content);
    expect(body.applied).toMatchObject({ mcv1_coverage: 92.8, applied_vaccine_coverage: expect.closeTo(0.928, 9) });
    expect(body.citations).toEqual(["Source: CDC, National Immunization Survey-Child (ChildVaxView), Georgia, children born 2021 to 2022. https://data.cdc.gov/d/fhky-rtsk"]);
    expect(out.payload).toMatchObject({ kind: "data", source: "cdc_nis", iso3: "USA" });
    expect(deps.queries).toEqual([]);                                    // nothing fetched
    expect(deps.scenario.dataSources.find((f) => f.field === "mcv1_coverage")?.description).toContain("at least one dose of MMR by the age of 35 months");
    expect(sourceOfCitation(body.citations[0])).toBe("CDC National Immunization Survey");
    // every state of the place table has the four diseases, within 0 to 100
    const states = Object.keys((stateAges as unknown as { states: Record<string, unknown> }).states);
    expect(states).toHaveLength(51);
    for (const disease of ["measles", "rubella", "pertussis", "polio"]) {
      for (const name of states) {
        const value = Number(stateCoverageField({ area: { name, countryIso3: "USA" } }, "USA", disease)?.value);
        expect(value, `${name} ${disease}`).toBeGreaterThan(50);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
    // a disease the survey does not cover, a city, another country's unit and the country itself take the national figure
    expect(stateCoverageField({ area: { name: "Georgia", countryIso3: "USA" } }, "USA", "meningococcal")).toBeNull();
    expect(stateCoverageField({ area: { name: "Atlanta", countryIso3: "USA" } }, "USA", "measles")).toBeNull();
    expect(stateCoverageField({ area: { name: "Georgia", countryIso3: "GEO" } }, "GEO", "measles")).toBeNull();
    expect(stateCoverageField({ area: null }, "USA", "measles")).toBeNull();
    expect(stateCoverageField({ area: { name: "Georgia", countryIso3: null } }, "USA", "measles")).toBeNull();      // no country: not taken for a US state
    // the Data section and the report say the coverage is the area's own
    const view = populationView(deps.scenario)!;
    expect(view.ownCoverage).toBe(true);
    expect(nationalNote(en, view, "USA")).toBe("The ages and vaccination coverage are the area's own; contact patterns are United States of America's national figures.");
    const country = await configured(makeDeps({ unicef: national }), { disease: "measles", country_iso3: "USA" });
    expect(JSON.parse((await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, country)).content).applied.mcv1_coverage).toBe(91);
  });

  it("a figure fetched for another area gives way to the new area's; one the user set stays (review)", async () => {
    const national = [rf("mcv1_coverage", 91, "WHO/UNICEF estimates, USA, 2025")];
    const immune = (deps: Awaited<ReturnType<typeof configured>>) => deps.scenario.params!.disease.initial_immune_frac || Number(getVaccine(deps.scenario.params!)?.coverage);
    const coverageRows = (deps: Awaited<ReturnType<typeof configured>>) => deps.scenario.dataSources.filter((f) => f.field.endsWith("_coverage")).map((f) => f.value);
    // the country first, then a state
    const deps = await configured(makeDeps({ unicef: national }), { disease: "measles", country_iso3: "USA" });
    await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, deps);
    expect(immune(deps)).toBeCloseTo(0.91, 9);
    const moved = JSON.parse((await configureSimulation({ area: { name: "Georgia" } } as never, deps)).content);
    expect(moved.applied.vaccination_coverage_note).toContain("call fetch_vaccination_coverage again");
    const state = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, deps)).content);
    expect(state.applied.applied_vaccine_coverage).toBeCloseTo(0.928, 9);
    expect(immune(deps)).toBeCloseTo(0.928, 9);
    expect(coverageRows(deps)).toEqual([92.8]);                           // the country's row is gone
    // another state, then the country again
    await configureSimulation({ area: { name: "Alaska" } } as never, deps);
    await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, deps);
    expect(immune(deps)).toBeCloseTo(0.848, 9);
    expect(coverageRows(deps)).toEqual([84.8]);
    await configureSimulation({ clear_area: true } as never, deps);
    await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, deps);
    expect(immune(deps)).toBeCloseTo(0.91, 9);
    expect(coverageRows(deps)).toEqual([91]);
    // a coverage the user set is not replaced
    await configureSimulation({ vaccine_coverage: 0.7 } as never, deps);
    const kept = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "USA", disease: "measles" }, deps)).content);
    expect(kept.applied.applied_vaccine_coverage).toBeUndefined();
    expect(immune(deps)).toBeCloseTo(0.7, 9);
  });

  it("says when no indicator exists and when the source is down", async () => {
    const deps = await configured(makeDeps({ unicef: new Error("UNICEF data service unavailable (HTTP 500)") }), { disease: "dengue" });
    const none = await fetchVaccinationCoverage({ country_iso3: "BRA", disease: "dengue fever" }, deps);
    expect(none.content).toBe("NO VACCINE INDICATOR: no routine-immunization coverage indicator is available for dengue.");
    expect(none.isError).toBeUndefined();
    const hepatitisA = await fetchVaccinationCoverage({ country_iso3: "BRA", disease: "hepatitis A" }, deps);   // its old code was hepatitis B dose 3
    expect(hepatitisA.content).toBe("NO VACCINE INDICATOR: no routine-immunization coverage indicator is available for hepatitis_a.");
    expect(deps.queries).toEqual([]);
    const failed = await fetchVaccinationCoverage({ country_iso3: "BRA", disease: "measles" }, deps);
    expect(failed.content).toBe("FETCH ERROR: UNICEF data service unavailable (HTTP 500)");
    const empty = await configured(makeDeps({ unicef: [] }), { disease: "measles" });
    expect((await fetchVaccinationCoverage({ country_iso3: "BRA", disease: "measles" }, empty)).content).toBe("FETCH ERROR: no vaccination data returned for BRA");
  });
});

describe("fetch_vaccination_coverage's sources (WHO's GHO API is retired)", () => {
  it("asks UNICEF for the WHO/UNICEF estimates, rubella by its own vaccine", async () => {
    const deps = await configured(makeDeps({ unicef: [rf("rcv1_coverage", 80, "WHO/UNICEF estimates, KEN, 2025")] }), { disease: "rubella" });
    const out = await fetchVaccinationCoverage({ country_iso3: "ken", disease: "rubella" }, deps);
    expect(deps.queries).toEqual([{ source: "unicef", indicatorCodes: ["IM_RCV1"], locationCode: "KEN" }]);
    expect(out.payload).toMatchObject({ kind: "data", source: "unicef", iso3: "KEN", applied: { rcv1_coverage: 80, applied_vaccine_coverage: 0.8 } });
  });

  it("asks the World Bank for polio's Pol3, which UNICEF does not publish", async () => {
    const deps = await configured(makeDeps({ wbData360: [rf("polio_coverage", 87, "WB HNP, KEN, 2022")], unicef: new Error("must not be asked") }), { disease: "polio" });
    const out = await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "polio" }, deps);
    expect(deps.queries).toEqual([{ source: "wb_data360", indicatorCodes: ["WB_HNP_SH_IMM_POL3"], locationCode: "KEN", databaseId: "WB_HNP", startYear: 2015 }]);
    expect(out.payload).toMatchObject({ kind: "data", source: "wb_data360", citations: ["WB HNP, KEN, 2022"], applied: { polio_coverage: 87, applied_vaccine_coverage: 0.87 } });
  });
});

describe("fetch_demographics with the bundled tables (Part 2, 5.3, 5.4, 6.1)", () => {
  const kenya = [
    rf("age_distribution_pct", { "0-17": 38.6, "18-64": 57.6, "65+": 3.8 }, "UN WPP 2024, Kenya (KEN), 2024"),
    rf("birth_rate", 12.3, "UN WPP 2024"),
    rf("death_rate", 7.1, "UN WPP 2024"),
  ];

  it("applies the bundled pyramid shares, household size and contact matrix, holding the confirmed R0", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "dengue", r0: 2.5 });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    const p = deps.scenario.params!;
    expect(p.demographics.age_source).toBe("un_wpp");
    expect(p.demographics.age_pct_under18).not.toBe(38.6);                                  // the bundled WPP 2024 share, not the API's
    expect(p.demographics.age_pct_under18! + p.demographics.age_pct_18_64! + p.demographics.age_pct_over65!).toBeCloseTo(100, 0);
    expect(p.network.network_type).toBe("age_structured");
    expect(p.network.household_size).toBeGreaterThan(3);
    expect(p.network.contacts_source).toBe("prem_2021:KEN");
    expect(p.network.contacts.adults_adults).not.toBe(9);
    expect(out.applied.contact_matrix).toBe("prem_2021:KEN");
    expect(out.applied.household_size).toBe(p.network.household_size);
    expect(out.applied.age_source).toBe("un_wpp");
    expect(out.applied.beta_recalibrated_to_hold_r0).toBe(2.5);
    expect(approxR0(p)).toBeCloseTo(2.5, 6);
  });

  it("keeps a hybrid network and leaves the matrix alone for a country without a bundled matrix", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "dengue", network_type: "hybrid" });
    await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(deps.scenario.params!.network.network_type).toBe("hybrid");
    const tiny = [rf("birth_rate", 9.1, "UN WPP 2024"), rf("death_rate", 8.2, "UN WPP 2024")];
    const other = await configured(makeDeps({ unWpp: tiny }), { disease: "dengue" });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "AIA" }, other)).content);    // Anguilla: a pyramid, no Prem matrix or household row
    expect(other.scenario.params!.network.contacts_source).toBe("polymod_default");
    expect(other.scenario.params!.network.network_type).toBe("age_structured");
    expect(other.scenario.params!.demographics.birth_rate).toBe(9.1);
    expect(out.applied.contact_matrix).toBeUndefined();
    expect(out.applied.household_size).toBeUndefined();
  });
});

describe("fetch_vaccination_coverage with a database efficacy (Part 2, 7.4)", () => {
  it("writes a day-0 campaign with the database's vaccine efficacy when the database carries one", async () => {
    const deps = await configured(makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")], lookup: { measles: { vaccine_efficacy: { status: "ok", typical: 0.93, n_estimates: 2 } } } }), { disease: "measles" });
    const out = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
    const p = deps.scenario.params!;
    expect(p.disease.initial_immune_frac).toBe(0);
    expect(p.interventions.find((i) => i.type === "vaccine")).toMatchObject({ kind: "campaign", coverage: 0.88, start_day: 0, end_day: 0, efficacy: 0.93 });
    expect(out.applied).toMatchObject({ applied_vaccine_coverage: 0.88, applied_vaccine_efficacy: 0.93 });
    const again = await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps);
    expect(deps.scenario.params!.interventions.filter((i) => i.type === "vaccine")).toHaveLength(1);
    expect(again.isError).toBeFalsy();
  });

  it("beside a campaign of the run the coverage is plain immunity at the start, and the result says the efficacy was left out", async () => {
    const lookup = { measles: { vaccine_efficacy: { status: "ok" as const, typical: 0.93, n_estimates: 2 } } };
    const deps = await configured(makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")], lookup }), { disease: "measles", interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.6, age_min: 0, age_max: 5, start_day: 30, end_day: 60 }] });
    const out = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
    expect(out.applied).toEqual({ mcv1_coverage: 88, vaccine_efficacy_not_applied: 0.93, applied_vaccine_coverage: 0.88, applied_to_ages_under: 40 });
    expect(deps.scenario.params!.disease.initial_immune_frac).toBe(0.88);
    expect(deps.scenario.params!.interventions.filter((i) => i.type === "vaccine")).toEqual([expect.objectContaining({ coverage: 0.6, start_day: 30, end_day: 60 })]);   // the user's campaign is not replaced
    // a refetch stands on the earlier figure and leaves the campaign again
    const again = JSON.parse((await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" }, deps)).content);
    expect(again.applied.applied_vaccine_coverage).toBe(0.88);
    expect(deps.scenario.params!.interventions.filter((i) => i.type === "vaccine")).toHaveLength(1);
  });
});

describe("the routine-immunization indicators (follow-up spec 7.2)", () => {
  it("come from the list the service shares", () => {
    expect(VACCINE_CODES).toEqual(indicators.indicators);
    expect(Object.keys(VACCINE_CODES)).toContain("measles");
  });
});

describe("the fetch tools send where each value came from (follow-up spec 8.4)", () => {
  it("tags what a fetch wrote as fetched, on the payload that carries the parameters", async () => {
    const deps = await configured(makeDeps({ unWpp: [rf("birth_rate", 28.1), rf("death_rate", 7.9), rf("total_population", 55_000_000)] }), { disease: "measles", dur_inf_days: 8, country_iso3: "KEN" });
    const out = await fetchDemographics({ country_iso3: "KEN" } as never, deps);
    const payload = out.payload as { sources?: Record<string, string>; params?: unknown };
    expect(payload.params).toBeDefined();
    expect(payload.sources).toMatchObject({ "demographics.birth_rate": "fetch", "demographics.death_rate": "fetch", "disease.dur_inf.mean_days": "database" });
  });

  it("does so for the vaccination and the health-system fetches too", async () => {
    const vaccinated = await configured(makeDeps({ unicef: [rf("mcv1_coverage", 88, "WHO/UNICEF estimates, KEN, 2025")] }), { disease: "measles" });
    const coverage = (await fetchVaccinationCoverage({ country_iso3: "KEN", disease: "measles" } as never, vaccinated)).payload as { sources?: Record<string, string> };
    expect(coverage.sources).toMatchObject({ "disease.initial_immune_frac": "fetch" });
    const beds = [{ ...rf("treatment_capacity", 2.52, "WB WDI, KEN, 2021"), description: "hospital beds/1,000", alternatives: [] }];
    const treated = await configured(makeDeps({ wbData360: beds }), { disease: "measles", n_agents: 5000, treatment_capacity: 10 });
    const health = (await fetchHealthSystem({ country_iso3: "KEN" } as never, treated)).payload as { sources?: Record<string, string> };
    expect(health.sources).toMatchObject({ "run.n_agents": "user" });
  });
});

describe("fetch_demographics keeps what was set in chat (round-1 spec 1)", () => {
  const kenya = [rf("total_population", 55_000_000, "UN WPP 2024"), rf("birth_rate", 12.3, "UN WPP 2024"), rf("death_rate", 7.1, "UN WPP 2024")];

  it("fetch keeps an area", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "measles", country_iso3: "KEN", n_agents: 10000, area: { name: "Example County", population: 2_000_000 } });
    const out = await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(deps.scenario.area?.population).toBe(2_000_000);
    expect(deps.scenario.params!.run.n_agents).toBe(10000);
    expect(deps.scenario.totalPopulation).toBe(55_000_000);
    expect(out.content).toContain("Area population kept: 2,000,000 (Example County)");
    expect(out.payload).toMatchObject({ kind: "data", population: { value: 2_000_000, national: false } });
  });

  it("a fetch for another country clears the area, carrying the scenario over after a run (final review 6)", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "measles", country_iso3: "KEN", n_agents: 10000, area: { name: "Example County", population: 2_000_000 } });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "UGA" }, deps)).content);
    expect(deps.scenario.area).toBeNull();
    expect(out.applied.area_cleared).toBe(true);
    expect(deps.scenario.seq).toBe(1);
    const ran = await configured(makeDeps({ unWpp: kenya }), { disease: "measles", country_iso3: "KEN", n_agents: 10000, area: { name: "Example County", population: 2_000_000 } });
    ran.scenario.hasRun = true;
    await fetchDemographics({ country_iso3: "UGA" }, ran);
    expect([ran.scenario.area, ran.scenario.seq, ran.starts]).toEqual([null, 2, 1]);
    expect(ran.scenario.disease).toBe("measles");
    // a disease the scenario took from what the person wrote is written down when it is carried over
    const fromText = await configured(makeDeps({ unWpp: kenya, contextText: "please model whooping cough in Kenya" }), { country_iso3: "KEN", n_agents: 10000, area: { name: "Example County", population: 2_000_000 } });
    expect(fromText.scenario.disease).toBeNull();
    fromText.scenario.hasRun = true;
    await fetchDemographics({ country_iso3: "UGA" }, fromText);
    expect([fromText.scenario.seq, fromText.scenario.disease]).toEqual([2, "pertussis"]);
  });

  it("warns when an area set before the fetch is larger than the country (final review 6)", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "measles", country_iso3: "KEN", n_agents: 10000, area: { name: "Example County", population: 60_000_000 } });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    expect(out.warnings).toContain("Example County's population (60,000,000) is larger than Kenya's (55,000,000); check the figure.");
  });

  it("fetch keeps a user-set household size", async () => {
    const deps = await configured(makeDeps({ unWpp: kenya }), { disease: "measles", household_size: 6 });
    const out = JSON.parse((await fetchDemographics({ country_iso3: "KEN" }, deps)).content);
    expect(deps.scenario.params!.network.household_size).toBe(6);
    expect(out.applied.household_size_kept).toBe(6);
    expect(out.applied.household_size).toBeUndefined();
  });
});
