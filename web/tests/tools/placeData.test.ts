import { describe, expect, it } from "vitest";

import { US_STATE_AGES, findUnit, unitKey } from "@/lib/data/adminUnits";
import { nationalNote } from "@/lib/client/format";
import { approxR0 } from "@/lib/sim/params";
import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { BUNDLED_PYRAMID, fetchDemographics } from "@/lib/tools/fetchDemographics";
import { populationView } from "@/lib/tools/population";
import { scenarioSources } from "@/lib/tools/sources";
import { makeDeps, rf } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const applied = (out: { content: string }) => (JSON.parse(out.content) as { applied: Record<string, unknown> }).applied;
const ages = (deps: ReturnType<typeof makeDeps>) => deps.scenario.dataSources.find((f) => f.field === "age_distribution_pct");
const USA = [rf("total_population", 345_000_000, "UN WPP 2024"), rf("birth_rate", 11, "UN WPP 2024"), rf("death_rate", 9, "UN WPP 2024")];

describe("place data from Starsim (2026-12-04)", () => {
  it("finds a first-level unit by name, whatever its accents and kind words, and never by the part after a comma", () => {
    expect(unitKey("Nairobi County")).toBe("nairobi");
    expect(unitKey("Île-de-France")).toBe("ile de france");
    expect(findUnit("Nairobi County", "KEN").unit).toMatchObject({ name: "Nairobi", code: "KE047", population: 5143866, year: 2020, iso3: "KEN", shares: null });
    expect(findUnit("Nairobi County, Kenya", "KEN").unit?.name).toBe("Nairobi");
    expect(findUnit("Maharashtra", "IND").unit?.name).toBe("Mahārāshtra");
    expect(findUnit("Atlanta, Georgia", "USA").unit).toBeNull();
    expect(findUnit("New York City", "USA").unit).toBeNull();
    expect(findUnit("Atlantis", "KEN")).toEqual({ unit: null, reason: "none" });
    // with no country, only a name one country has
    expect(findUnit("Nairobi", null).unit?.iso3).toBe("KEN");
    const northern = findUnit("Northern", null);
    expect(northern.unit).toBeNull();
    expect(northern).toMatchObject({ reason: "several" });
  });

  it("gives a US state the Census's population and ages", () => {
    const georgia = findUnit("Georgia", "USA").unit!;
    expect(georgia).toMatchObject({ population: 11029227, year: 2023, shares: [23, 61.6, 15.4] });
    expect(georgia.title).toContain("US Census Bureau 2023");
  });

  it("sets a unit's population from the table, with its source and year, from the name alone", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", country_iso3: "KEN", area: { name: "Nairobi County" } });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.area).toEqual({ name: "Nairobi", population: 5143866, countryIso3: "KEN", source: { kind: "table", title: "WorldPop 2020, UN-adjusted; from Starsim's place data", year: 2020, code: "KE047" } });
    expect(applied(out).area).toEqual({ name: "Nairobi", population: 5143866, source: "WorldPop 2020, UN-adjusted; from Starsim's place data", year: 2020 });
    const view = populationView(deps.scenario)!;
    expect(view).toMatchObject({ value: 5143866, place: "Nairobi, Kenya", national: false, url: null });
    expect(view.origin).toContain("WorldPop 2020");
    expect(nationalNote(en, view, "KEN")).toContain("Ages, contact patterns and vaccination coverage are Kenya's");
    expect(ages(deps)).toBeUndefined();
  });

  it("names the country from the unit when none is set", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", area: { name: "Nairobi" } });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.countryIso3).toBe("KEN");
    expect(applied(out).country).toBe("KEN");
  });

  it("keeps a number the user stated, and lets the table replace one found on the web", async () => {
    const user = makeDeps();
    const stated = await run(user, { disease: "measles", model: "sir", country_iso3: "KEN", area: { name: "Nairobi", population: 4_400_000 } });
    expect(user.scenario.area).toMatchObject({ population: 4_400_000, source: { kind: "user" } });
    expect(applied(stated).area).toMatchObject({ table_population: 5143866, table_year: 2020 });
    const web = makeDeps();
    const found = await run(web, { disease: "measles", model: "sir", country_iso3: "KEN", area: { name: "Nairobi", population: 4_397_073, source_title: "A census page", source_url: "https://example.org/census" } });
    expect(web.scenario.area).toMatchObject({ population: 5143866, source: { kind: "table" } });
    expect(applied(found).area).toMatchObject({ web_figure_not_used: 4_397_073 });
  });

  it("says why an area without a population is not in the table, and still takes a web figure for it", async () => {
    const deps = makeDeps();
    const city = await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Atlanta" } });
    expect(city.isError).toBe(true);
    expect(city.content).toContain("Atlanta is not among United States of America's first-level units");
    expect(city.content).toContain("web_search");
    const several = await run(makeDeps(), { disease: "measles", model: "sir", area: { name: "Northern" } });
    expect(several.content).toContain("pass country_iso3");
    const out = await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Atlanta", population: 529_101, source_title: "Social Explorer", source_url: "https://example.org/atlanta" } });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.area).toMatchObject({ name: "Atlanta", population: 529_101, source: { kind: "web" } });
  });

  it("runs a US state with its own ages, and says so", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    expect(out.isError, out.content).toBeFalsy();
    const g = deps.scenario.params!.demographics;
    expect([g.age_pct_under18, g.age_pct_18_64, g.age_pct_over65, g.age_source]).toEqual([23, 61.6, 15.4, "shares"]);
    expect(applied(out)).toMatchObject({ age_source: "us_census_state", age_structure_pct: { "0-17": 23, "18-64": 61.6, "65+": 15.4 } });
    expect(ages(deps)).toMatchObject({ citation: US_STATE_AGES, value: { "0-17": 23, "18-64": 61.6, "65+": 15.4 } });
    const view = populationView(deps.scenario)!;
    expect(view.ownAges).toBe(true);
    expect(nationalNote(en, view, "USA")).toBe("The ages are the area's own; contact patterns and vaccination coverage are United States of America's national figures.");
    const sources = scenarioSources(deps.scenario, deps);
    expect(sources["demographics.age_pct_under18"]).toBe("fetch");
    expect(sources["demographics.age_source"]).toBe("fetch");
  });

  it("keeps the state's ages when the country's data is fetched, and holds R0", async () => {
    const deps = makeDeps({ unWpp: USA });
    await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", r0: 12, area: { name: "Georgia" } });
    const out = await fetchDemographics({ country_iso3: "USA" }, deps);
    expect(out.isError, out.content).toBeFalsy();
    const g = deps.scenario.params!.demographics;
    expect([g.age_pct_under18, g.age_pct_over65, g.age_source]).toEqual([23, 15.4, "shares"]);
    expect(ages(deps)?.citation).toBe(US_STATE_AGES);
    expect(deps.scenario.params!.network.network_type).toBe("age_structured");
    expect(approxR0(deps.scenario.params!)).toBeCloseTo(12, 1);
    expect(deps.scenario.area?.population).toBe(11029227);
  });

  it("goes back to the country's ages when the state is left", async () => {
    const fetched = makeDeps({ unWpp: USA });
    await run(fetched, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await fetchDemographics({ country_iso3: "USA" }, fetched);
    const cleared = await run(fetched, { clear_area: true });
    expect(cleared.isError, cleared.content).toBeFalsy();
    expect(fetched.scenario.params!.demographics.age_source).toBe("un_wpp");
    expect(ages(fetched)?.citation).toBe(BUNDLED_PYRAMID);
    expect(fetched.scenario.params!.demographics.age_pct_under18).not.toBe(23);
    // without fetched data, the default ages
    const bare = makeDeps();
    await run(bare, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await run(bare, { clear_area: true });
    expect(bare.scenario.params!.demographics).toMatchObject({ age_source: "default", age_pct_under18: null });
    expect(ages(bare)).toBeUndefined();
    // from one state to another, the new state's ages
    const moved = makeDeps();
    await run(moved, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await run(moved, { area: { name: "Florida" } });
    expect(moved.scenario.params!.demographics.age_pct_over65).toBeGreaterThan(18);
  });

  it("tells the assistant to try the table first", () => {
    expect(SYSTEM_PROMPT).toContain("call configure_simulation with the area's name alone (and country_iso3) first");
    expect(SYSTEM_PROMPT).toContain("for a US state from the table the ages are the state's own");
  });
});

describe("review of the place data (2026-12-04)", () => {
  it("reads a name the most exact way first, and never takes a city for its state", () => {
    expect(findUnit("Washington, D.C.", "USA").unit).toBeNull();
    expect(findUnit("New York, NY", "USA").unit).toBeNull();
    expect(findUnit("New York, New York", "USA").unit).toBeNull();
    expect(findUnit("Columbia", "USA").unit).toBeNull();
    expect(findUnit("District of Columbia", "USA").unit?.name).toBe("District of Columbia");
    expect(findUnit("Georgia, USA", "USA").unit?.name).toBe("Georgia");
    expect(findUnit("State of Georgia", "USA").unit?.name).toBe("Georgia");
    expect(findUnit("Washington State", "USA").unit?.name).toBe("Washington");
    expect(findUnit("Moscow", "RUS").unit?.name).toBe("Moscow");
    expect(findUnit("Moscow Oblast", "RUS").unit?.name).toBe("Moscow Oblast");
    expect(findUnit("Lagos", "NGA").unit?.name).toBe(findUnit("Lagos State", "NGA").unit?.name);
    // with no country, a country's own name is not guessed at
    for (const name of ["Georgia", "Mexico", "Luxembourg", "Panama"]) expect(findUnit(name, null).unit).toBeNull();
  });

  it("leaves out the rows that are wrong upstream", () => {
    expect(findUnit("Guangzhou", "CHN").unit).toBeNull();
    expect(findUnit("Madeira", "PRT")).toEqual({ unit: null, reason: "none" });
  });

  it("keeps a state's ages when the user corrects its population", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    const out = await run(deps, { area: { name: "State of Georgia", population: 10_900_000 } });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.area).toMatchObject({ name: "Georgia", population: 10_900_000, source: { kind: "user" } });
    expect(deps.scenario.params!.demographics).toMatchObject({ age_pct_under18: 23, age_source: "shares" });
    expect(ages(deps)?.citation).toBe(US_STATE_AGES);
  });

  it("gives the ages one source after a fetch for another country", async () => {
    const deps = makeDeps({ unWpp: [rf("total_population", 3_700_000, "UN WPP 2024"), rf("birth_rate", 12, "UN WPP 2024"), rf("death_rate", 12, "UN WPP 2024")] });
    await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await fetchDemographics({ country_iso3: "GEO" }, deps);
    const entries = deps.scenario.dataSources.filter((f) => f.field === "age_distribution_pct");
    expect(entries).toHaveLength(1);
    expect(entries[0].citation).toBe(BUNDLED_PYRAMID);
    expect(deps.scenario.area).toBeNull();
    expect(scenarioSources(deps.scenario, deps)["demographics.age_pct_under18"]).toBe("fetch");
  });

  it("does not bring another country's ages when the country changes", async () => {
    const deps = makeDeps({ unWpp: USA });
    await run(deps, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await fetchDemographics({ country_iso3: "USA" }, deps);
    await run(deps, { country_iso3: "KEN" });
    expect(deps.scenario.area).toBeNull();
    expect(deps.scenario.params!.demographics).toMatchObject({ age_source: "default", age_pct_under18: null });
    expect(ages(deps)).toBeUndefined();
  });

  it("treats ages set by hand as the user's: before a state, and after one", async () => {
    const after = makeDeps();
    await run(after, { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia" } });
    await run(after, { advanced: { "demographics.age_pct_under18": 30, "demographics.age_pct_18_64": 60, "demographics.age_pct_over65": 10 } });
    expect(ages(after)).toBeUndefined();
    expect(populationView(after.scenario)!.ownAges).toBeUndefined();
    await run(after, { clear_area: true });
    expect(after.scenario.params!.demographics).toMatchObject({ age_pct_under18: 30, age_source: "shares" });
    const before = makeDeps();
    await run(before, { disease: "measles", model: "sir", country_iso3: "USA", advanced: { "demographics.age_pct_under18": 30, "demographics.age_pct_18_64": 60, "demographics.age_pct_over65": 10 } });
    await run(before, { area: { name: "Georgia" } });
    expect(before.scenario.params!.demographics.age_pct_under18).toBe(30);
    await run(before, { clear_area: true });
    expect(before.scenario.params!.demographics).toMatchObject({ age_pct_under18: 30, age_source: "shares" });
  });

  it("says a population below 1 is the problem, not the unit", async () => {
    const out = await run(makeDeps(), { disease: "measles", model: "sir", country_iso3: "USA", area: { name: "Georgia", population: 0 } });
    expect(out.content).toContain("population must be at least 1");
  });
});
