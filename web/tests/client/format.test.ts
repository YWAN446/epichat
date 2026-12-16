import { describe, expect, it } from "vitest";

import { SOURCE_LABELS, configurationRows, countryName, describeField, formatQuantity, formatRange, importsText, interventionLines, nationalNote, populationText, parameterLabel, populationRow, scenarioRows, type ViewRow } from "@/lib/client/format";
import { defaultRows, parameterGroups } from "@/lib/client/parameters";
import type { SimParams } from "@/lib/sim/params";
import { params } from "../tools/helpers";

describe("country names", () => {
  it("turns ISO3 codes into names and leaves unknown codes alone", () => {
    expect(countryName("KEN")).toBe("Kenya");
    expect(countryName("bra")).toBe("Brazil");
    expect(countryName("COD")).toBe("Democratic Republic of the Congo");
    expect(countryName("XXX")).toBe("XXX");
    expect(countryName("")).toBe("");
  });
});

describe("literature parameters", () => {
  it("labels every parameter of the disease database in words", () => {
    expect(parameterLabel("r0")).toBe("R₀");
    expect(parameterLabel("incubation_days")).toBe("Incubation period");
    expect(parameterLabel("infectious_days")).toBe("Infectious period");
    expect(parameterLabel("fatality_rate")).toBe("Case fatality");
    expect(parameterLabel("average_contacts_daily")).toBe("Contacts per day");
    expect(parameterLabel("immunity_duration")).toBe("Immunity duration");
    expect(parameterLabel("asymptomatic_fraction")).toBe("Asymptomatic share");
    expect(parameterLabel("something_new")).toBe("Something new");
  });

  it("writes a value with its unit the way a reader expects", () => {
    expect(formatQuantity(15, "dimensionless")).toBe("15");
    expect(formatQuantity(2.5, undefined)).toBe("2.5");
    expect(formatQuantity(10, "days")).toBe("10 days");
    expect(formatQuantity(1, "days")).toBe("1 day");
    expect(formatQuantity(6, "months")).toBe("6 months");
    expect(formatQuantity(12, "contacts/day")).toBe("12 contacts/day");
    expect(formatQuantity(15, "percentage")).toBe("15%");
    expect(formatQuantity(0.001, "fraction")).toBe("0.1%");
    expect(formatQuantity(0.15, "fraction")).toBe("15%");
    expect(formatQuantity(0.0005, "fraction")).toBe("0.05%");
    expect(formatQuantity(1, "fraction")).toBe("100%");
    expect(formatQuantity(3, "weeks")).toBe("3 weeks");
  });

  it("writes a range once, with the unit at the end", () => {
    expect(formatRange(12, 18, "dimensionless")).toBe("12–18");
    expect(formatRange(7, 21, "days")).toBe("7–21 days");
    expect(formatRange(0.001, 0.003, "fraction")).toBe("0.1–0.3%");
    expect(formatRange(1, 1, "days")).toBe("1 day");
  });
});

describe("applied data fields", () => {
  it("names the demographic fields with their units", () => {
    expect(describeField("birth_rate", 28.3)).toEqual({ label: "Birth rate", value: "28.3 per 1,000 per year" });
    expect(describeField("death_rate", 7.9)).toEqual({ label: "Death rate", value: "7.9 per 1,000 per year" });
    expect(describeField("total_population", 55100586)).toEqual({ label: "Country population", value: "55,100,586" });   // final review 7
    expect(describeField("age_structure_pct", { "0-17": 42.13, "18-64": 53.4, "65+": 4.47 })).toEqual({ label: "Age structure", value: "0–17: 42%, 18–64: 53%, 65+: 4%" });
    expect(describeField("network_type", "age_structured")).toEqual({ label: "Contact network", value: "age-structured" });
    expect(describeField("beta_recalibrated_to_hold_r0", 14.9)).toEqual({ label: "Transmission rate recalibrated to hold R₀", value: "14.9" });
  });

  it("names the health-system and vaccination fields", () => {
    expect(describeField("treatment_capacity", 1.4)).toEqual({ label: "Treatment capacity", value: "1.4 per 1,000 people" });
    expect(describeField("applied_treatment_capacity", 14)).toEqual({ label: "Treatment capacity applied", value: "14 people a day" });
    expect(describeField("uhc_coverage", 56)).toEqual({ label: "UHC service coverage index", value: "56 of 100" });
    expect(describeField("mcv1_coverage", 89)).toEqual({ label: "Measles, first dose (MCV1) coverage", value: "89%" });
    expect(describeField("mcv2_coverage", 52)).toEqual({ label: "Measles, second dose (MCV2) coverage", value: "52%" });
    expect(describeField("bcg_coverage", 97)).toEqual({ label: "BCG coverage", value: "97%" });
    expect(describeField("yfv_coverage", 80)).toEqual({ label: "Yellow fever coverage", value: "80%" });
    expect(describeField("rcv1_coverage", 80)).toEqual({ label: "Rubella, first dose (RCV1) coverage", value: "80%" });
    expect(describeField("polio_coverage", 87)).toEqual({ label: "Polio (Pol3) coverage", value: "87%" });
    expect(describeField("applied_vaccine_coverage", 0.72)).toEqual({ label: "Vaccine coverage applied", value: "72%" });
    expect(describeField("tb_incidence", 233)).toEqual({ label: "TB incidence", value: "233 per 100,000 per year" });
    expect(describeField("malaria_incidence", 80.2)).toEqual({ label: "Malaria incidence", value: "80.2 per 1,000 at risk per year" });
  });

  it("falls back to the key in words and the raw value", () => {
    expect(describeField("hiv_prevalence", 4.2)).toEqual({ label: "HIV prevalence", value: "4.2" });
    expect(describeField("some_new_thing", true)).toEqual({ label: "Some new thing", value: "True" });
  });
});

/** Every row of the Parameters section that applies to the scenario, shown by default or not; the default view is tested in parameters.test.ts. */
const parameterRows = (p: SimParams): [string, string][] => parameterGroups(p).flatMap((group) => group.rows.map((row) => [row.label, row.value] as [string, string]));

describe("parameter rows", () => {
  it("adds the rows a model or a data step brings: immunity, the asymptomatic share, vital rates, the age structure, the seed", () => {
    const rows = parameterRows(params({
      disease_type: "seiar", dur_exp: 5, dur_immune: 180, p_asymp: 0.3, rel_trans_asymp: 0.5, use_demographics: true, birth_rate: 28.1, death_rate: 7.9,
      network_type: "age_structured", age_pct_under18: 38.6, age_pct_18_64: 57.6, age_pct_over65: 3.8, rand_seed: 42,
    }));
    expect(rows).toContainEqual(["Contact network", "age-structured"]);
    expect(rows.map(([label]) => label)).not.toContain("Immunity duration");               // not a parameter of the seiar model, whatever the scenario carries
    expect(parameterRows(params({ disease_type: "sirs", dur_immune: 180 }))).toContainEqual(["Immunity duration", "180 days"]);
    expect(rows).toContainEqual(["Asymptomatic share", "30%"]);
    expect(rows).toContainEqual(["Asymptomatic transmission", "50% of symptomatic"]);
    expect(rows).toContainEqual(["Births and deaths", "28.1 and 7.9 per 1,000 per year"]);
    expect(rows).toContainEqual(["Age structure", "0–17: 39%, 18–64: 58%, 65+: 4%"]);
    expect(rows).toContainEqual(["Random seed", "42"]);
    expect(parameterRows(params({ disease_type: "sir" })).map(([label]) => label)).not.toContain("Asymptomatic share");
    const v2 = params({ schema_version: 2, disease: { dur_inf: { mean_days: 8, dist: "gamma", sd_days: 2.4 }, seed: { mode: "count", value: 20, day: 5 }, initial_immune_frac: 0.4 }, run: { n_replicates: 3 } });
    // the default seeding, as a share: the row is also a run's, which started with what it shows (review, 2026-12-15: no word
    // here of the 10 people a compartmental run starts with; the run's own row shows them)
    expect(parameterRows(params({ schema_version: 2 }))).toContainEqual(["Initial infections", "0.05%"]);
    expect(parameterRows(params({ schema_version: 2, disease: { seed: { mode: "count", value: 10 } } }))).toContainEqual(["Initial infections", "10 people"]);
    // infections from outside (manual testing, 2026-12-15): none by default, a day's number, or one every so many days
    expect(importsText(0)).toBe("none");
    expect(importsText(5)).toBe("5 a day, from outside");
    expect(importsText(2.5)).toBe("2.5 a day, from outside");
    expect(importsText(0.1)).toBe("1 every 10 days, from outside");
    expect(importsText(0.3)).toBe("1 every 3.3 days, from outside");
    expect(parameterRows(v2)).toEqual(expect.arrayContaining([["Infectious period", "8 days, gamma (sd 2.4)"], ["Initial infections", "20 people on day 5"], ["Initially immune", "40%"], ["Replicates", "3"]]));
  });

  it("writes each intervention as one line", () => {
    expect(interventionLines(params({ interventions: [{ type: "vaccine", coverage: 0.72, start_day: 60 }, { type: "treatment", coverage: 1, capacity: 252 }, { type: "seasonality", scale: 0.3 }] }))).toEqual([
      "Vaccination campaign: 72% coverage from day 60",
      "Treatment: 100% of cases, capacity 252 people a day, from when they become infectious",
      "Seasonality: amplitude 0.3, shift 0",
    ]);
    // a vaccine from the start is initial immunity (spec 6.1): a Parameters row, not an intervention line
    const fromStart = params({ interventions: [{ type: "vaccine", coverage: 0.5 }, { type: "treatment", coverage: 0.8 }] });
    expect(interventionLines(fromStart)).toEqual(["Treatment: 80% of cases, no capacity limit, from when they become infectious"]);
    expect(parameterRows(fromStart)).toContainEqual(["Initially immune", "50%"]);
    expect(interventionLines(params({}))).toEqual([]);
    expect(interventionLines(params({ interventions: [{ type: "vaccine", coverage: 0.8, start_day: 60 }] }))).toEqual(["Vaccination campaign: 80% coverage from day 60"]);
    expect(interventionLines(params({ interventions: [{ type: "vaccine", coverage: 0.5, start_day: 0 }] }))).toEqual([]); // day 0 is initial immunity, never a line
  });
});

describe("configuration rows", () => {
  /** What a person reads of the rows. */
  const words = (rows: ViewRow[]): [string, string][] => rows.map((row) => [row.label, row.value]);

  it("writes the configuration in words, the same rows the panel shows", () => {
    const config = { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] as string[] };
    expect(words(configurationRows(config, 14.9, "Measles"))).toEqual([
      ["Disease", "Measles"], ["Model", "SIR"], ["Country", "Kenya"], ["Agents", "10,000"], ["Duration", "1 year"], ["R₀ (approx.)", "14.9"], ["Infectious period", "8 days"], ["Interventions", "none"],
    ]);
    expect(words(configurationRows({ ...config, dur_exp: 10, interventions: ["vaccine"] }, 12, "Measles"))).toContainEqual(["Exposed period", "10 days"]);
    expect(words(configurationRows({ ...config, interventions: ["vaccine", "treatment"] }, 12, "Measles"))).toContainEqual(["Interventions", "vaccine, treatment"]);
    expect(words(configurationRows({ ...config, country: null }, 12, "Measles"))).toContainEqual(["Country", "—"]);
  });

  it("keeps the panel's Scenario to what is modelled: the values live in Parameters", () => {
    const config = { disease: "measles", disease_type: "seir", country: "KEN", n_agents: 10000, sim_dur_years: 2, dur_inf: 8, dur_exp: 10, interventions: ["vaccine", "treatment"] };
    expect(words(scenarioRows(config, "Measles"))).toEqual([["Disease", "Measles"], ["Model", "SEIR"], ["Country", "Kenya"], ["Duration", "2 years"], ["Interventions", "vaccine, treatment"]]);
    expect(words(scenarioRows({ ...config, country: null, interventions: [] }, "Measles"))).toEqual([["Disease", "Measles"], ["Model", "SEIR"], ["Country", "—"], ["Duration", "2 years"], ["Interventions", "none"]]);
  });

  it("identifies scenario rows and configuration rows by id", () => {
    const config = { disease: "measles", disease_type: "seir", country: "KEN", n_agents: 10000, sim_dur_years: 2, dur_inf: 8, dur_exp: 10, interventions: ["vaccine"] };
    expect(scenarioRows(config, "Measles").map((r) => r.id)).toEqual(["disease", "model", "country", "duration", "interventions"]);
    expect(configurationRows(config, 12, "Measles").map((r) => r.id)).toEqual(["disease", "model", "country", "agents", "duration", "r0", "infectious_period", "exposed_period", "interventions"]);
    expect(configurationRows(config, 12, "Measles").find((r) => r.id === "r0")).toEqual({ id: "r0", label: "R₀ (approx.)", value: "12.0" });
    expect(populationRow({ value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false }).id).toBe("population");
  });
});

describe("parameter rows for the age-specific values", () => {
  it("shows the age multipliers, the fatality by age and the presymptomatic share only when set", () => {
    const plain = defaultRows(params({ schema_version: 2 })).map(([label]) => label);
    expect(plain).not.toContain("Susceptibility by age");
    expect(plain).not.toContain("Fatality by age");
    expect(plain).not.toContain("Presymptomatic transmission");
    const rows = parameterRows(params({ schema_version: 2, disease: { model: "seir", dur_exp: { mean_days: 5 }, p_death: 0.01, rel_sus_age: { children: 1.5, elderly: 0.7 }, p_death_age: { elderly: 0.1 }, rel_trans_exposed: 0.5 } }));
    expect(rows).toContainEqual(["Susceptibility by age", "children ×1.5, adults ×1, elderly ×0.7"]);
    expect(rows).toContainEqual(["Fatality by age", "children 1%, adults 1%, elderly 10%"]);
    expect(rows).toContainEqual(["Presymptomatic transmission", "50% of the infectious value"]);
  });
});

describe("network rows and field labels (Part 2, section 5)", () => {
  it("names the network, its household size, matrix source and contact options", () => {
    const hybrid = params({ disease_type: "sir" });
    hybrid.network = { ...hybrid.network, network_type: "hybrid", household_size: 4.2 };
    const rows = parameterRows(hybrid);
    expect(rows).toContainEqual(["Contact network", "hybrid (households, schools, workplaces, community)"]);
    expect(rows).toContainEqual(["Household size", "4.2 people"]);
    expect(rows.map(([label]) => label)).not.toContain("Contacts per day");
    const aged = params({ disease_type: "sir" });
    aged.network = { ...aged.network, network_type: "age_structured", contacts_source: "prem_2021:KEN" };
    expect(parameterRows(aged)).toContainEqual(["Contact matrix", "Prem 2021, Kenya"]);
    aged.network.contacts_source = "polymod_default";
    expect(parameterRows(aged)).toContainEqual(["Contact matrix", "illustrative default (not a country's)"]);
    const lasting = params({ disease_type: "sir" });
    lasting.network = { ...lasting.network, contact_duration_days: 7, contacts_dist: "poisson" };
    expect(parameterRows(lasting)).toContainEqual(["Contact duration", "7 days"]);
    expect(parameterRows(lasting)).toContainEqual(["Contacts distribution", "Poisson"]);
    expect(describeField("household_size", 4.2)).toEqual({ label: "Household size", value: "4.2 people" });
    expect(describeField("contact_matrix", "prem_2021:KEN")).toEqual({ label: "Contact matrix", value: "Prem 2021, Kenya" });
    expect(describeField("age_source", "un_wpp")).toEqual({ label: "Age source", value: "UN WPP 2024 pyramid" });
  });
});

describe("intervention lines, the fit row and the applied-field labels (Part 2, section 7)", () => {
  it("writes every intervention type as one line", () => {
    const hybrid = params({ schema_version: 2, network: { network_type: "hybrid" }, interventions: [
      { type: "vaccine", kind: "campaign", coverage: 0.7, start_day: 10, end_day: 40, efficacy: 0.8, age_min: 5, age_max: 17, protection_days: 180 },
      { type: "treatment", coverage: 1, capacity: 20, delay_days: 3, efficacy: 0.7, rel_trans_treated: 0.5, symptomatic_only: true },
      { type: "contact_reduction", layer: "school", scale: 1, start_day: 30, end_day: 72 },
      { type: "transmission_reduction", scale: 0.3, start_day: 0, end_day: 90 },
      { type: "seasonality", scale: 0.3 },
    ] });
    expect(interventionLines(hybrid)).toEqual([
      "Vaccination campaign: 70% coverage, days 10\u201340, efficacy 80%, ages 5\u201317, protection 180 days",
      "Treatment: 100% of cases, capacity 20 people a day, from 3 days after becoming infectious, efficacy 70%, half transmissibility while waiting, symptomatic only",
      "School contacts reduced by 100% from day 30 to day 72",
      "Transmission reduced by 30% from day 0 to day 90",
      "Seasonality: amplitude 0.3, shift 0",
    ]);
    const more = params({ schema_version: 2, network: { network_type: "hybrid" }, interventions: [
      { type: "vaccine", coverage: 0.5, start_day: 30, end_day: 120 },
      { type: "vaccine", kind: "campaign", coverage: 0.88, start_day: 0, end_day: 0, efficacy: 0.93 },   // the database efficacy path
      { type: "treatment", coverage: 0.8, rel_trans_treated: 0.3, start_day: 20 },
      { type: "contact_reduction", layer: "community", scale: 0.5, start_day: 10 },
      { type: "contact_reduction", scale: 0.4, start_day: 0, end_day: 60 },
    ] });
    expect(interventionLines(more)).toEqual([
      "Vaccination campaign: 50% coverage, days 30\u2013120",
      "Vaccination campaign: 88% coverage on day 0, efficacy 93%",
      "Treatment: 80% of cases, no capacity limit, from when they become infectious, \u00d70.3 transmissibility while waiting, from day 20",
      "Community contacts reduced by 50% from day 10",
      "All contacts reduced by 40% from day 0 to day 60",
    ]);
  });

  it("shows the fit as a row and labels the applied fields", () => {
    const fitted = params({ schema_version: 2, run: { fit: { target: "attack_rate", value: 0.3 } } });
    const rows = parameterRows(fitted);
    expect(rows).toContainEqual(["Fitted to", "attack rate 30% by moving the transmission rate"]);
    expect(parameterRows(params({ schema_version: 2, run: { fit: { target: "peak_day", value: 60, lever: "network.network_beta" } } }))).toContainEqual(["Fitted to", "peak day 60 by moving the network multiplier"]);
    expect(parameterRows(params({ schema_version: 2, run: { fit: { target: "peak_infections", value: 500 } } }))).toContainEqual(["Fitted to", "peak infected 500 people by moving the transmission rate"]);
    expect(defaultRows(params({})).map(([label]) => label)).not.toContain("Fitted to");
    expect(describeField("applied_vaccine_efficacy", 0.93)).toEqual({ label: "Vaccine efficacy applied", value: "93%" });
    expect(describeField("fit", { target: "attack_rate", value: 0.3 })).toEqual({ label: "Fit", value: "attack rate 30%" });
    expect(describeField("fit", { target: "peak_infections", value: 50000, value_in_agents: 500 })).toEqual({ label: "Fit", value: "peak infected 50,000 people (500 agents)" });
    expect(describeField("fit", null)).toEqual({ label: "Fit", value: "cleared" });
    expect(describeField("remove_interventions", ["transmission_reduction", "contact_reduction:school"])).toEqual({ label: "Interventions removed", value: "transmission reduction, contact reduction (school)" });
    expect(describeField("interventions", [{ type: "contact_reduction", layer: "school", scale: 1 }, { type: "vaccine", coverage: 0.7 }])).toEqual({ label: "Interventions set", value: "contact reduction (school), vaccine" });
    expect(describeField("beta_fitted_to_attack_rate", 9.5)).toEqual({ label: "Transmission rate fitted to attack rate", value: "9.5" });
    expect(describeField("network_beta_fitted_to_peak_day", 1.3)).toEqual({ label: "Network multiplier fitted to peak day", value: "1.3" });
  });
});

describe("the limits on spread in the panel (follow-up spec 4.5, 5.5, 6)", () => {
  it("writes the behaviour response as a line and the variation as a row", () => {
    const p = params({ schema_version: 2, disease: { rel_sus_cv: 1 }, interventions: [{ type: "behavior_response", scale: 0.5 }, { type: "seasonality", scale: 0.2 }] });
    expect(interventionLines(p)).toEqual([
      "Behaviour response: transmission falls by up to 50% as infections rise (half of that at 1% infectious, 7-day memory)",
      "Seasonality: amplitude 0.2, shift 0",
    ]);
    expect(parameterRows(p)).toContainEqual(["Variation in susceptibility", "CV 1"]);
    expect(defaultRows(params({})).map(([label]) => label)).not.toContain("Variation in susceptibility");
    const windowed = params({ schema_version: 2, interventions: [{ type: "behavior_response", scale: 0.6, half_prevalence: 0.005, memory_days: 14, start_day: 20, end_day: 80 }] });
    expect(interventionLines(windowed)).toEqual(["Behaviour response: transmission falls by up to 60% as infections rise (half of that at 0.5% infectious, 14-day memory), days 20\u201380"]);
  });

  it("names the new fit levers and the applied notes", () => {
    expect(parameterRows(params({ schema_version: 2, disease: { rel_sus_cv: 0.5 }, run: { fit: { target: "attack_rate", value: 0.3, lever: "disease.rel_sus_cv" } } }))).toContainEqual(["Fitted to", "attack rate 30% by moving the variation in susceptibility"]);
    expect(parameterRows(params({ schema_version: 2, interventions: [{ type: "behavior_response" }], run: { fit: { target: "attack_rate", value: 0.3, lever: "behavior_response.scale" } } }))).toContainEqual(["Fitted to", "attack rate 30% by moving the behaviour response"]);
    expect(describeField("rel_sus_cv_fitted_to_attack_rate", 0.92)).toEqual({ label: "Variation in susceptibility fitted to attack rate", value: "0.92" });
    expect(describeField("behavior_response_fitted_to_attack_rate", 0.61)).toEqual({ label: "Behaviour response fitted to attack rate", value: "61%" });
    expect(describeField("behavior_response_min_factor", 0.53)).toEqual({ label: "Strongest reduction by the behaviour response", value: "47%" });
    expect(describeField("beta_fitted_to_attack_rate", 9.5)).toEqual({ label: "Transmission rate fitted to attack rate", value: "9.5" });
  });
});

describe("a chosen reference among the data sources (follow-up spec 9.4)", () => {
  it("is named by its parameter, with the value in the unit it was applied in", () => {
    expect(describeField("ref:fatality_rate", 0.015)).toEqual({ label: "Case fatality (literature)", value: "1.5%" });
    expect(describeField("ref:asymptomatic_fraction", 0.441)).toEqual({ label: "Asymptomatic share (literature)", value: "44.1%" });
    expect(describeField("ref:r0", 14)).toEqual({ label: "R₀ (literature)", value: "14" });
    expect(describeField("ref:incubation_days", 12)).toEqual({ label: "Incubation period (literature)", value: "12 days" });
    expect(describeField("ref:immunity_duration", 7300)).toEqual({ label: "Immunity duration (literature)", value: "7,300 days" });
    expect(describeField("ref:average_contacts_daily", 9)).toEqual({ label: "Contacts per day (literature)", value: "9" });
  });
});

describe("the data sources' names", () => {
  it("name UNICEF's WHO/UNICEF estimates and keep WHO's for conversations stored before its API was retired", () => {
    expect(SOURCE_LABELS.unicef).toBe("WHO/UNICEF immunization estimates");
    expect(SOURCE_LABELS.who_gho).toBe("WHO Global Health Observatory");
  });
});

describe("the population line (round-1 spec 1)", () => {
  const area = { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false };
  const country = { value: 55_100_000, place: "Kenya", origin: "UN World Population Prospects", url: null, national: true };
  it("populationRow", () => {
    expect(populationRow(area)).toEqual({ id: "population", label: "Population", value: "2,000,000, Example County, Kenya (you set it)" });
    expect(populationRow(country)).toEqual({ id: "population", label: "Population", value: "55,100,000, Kenya (UN World Population Prospects)" });
  });
  it("writes the population without nesting brackets (round-1 UI cleanup)", () => {
    expect(populationText(2000000, "Example County, Kenya", "you set it")).toBe("2,000,000, Example County, Kenya (you set it)");
    expect(populationText(3271616, "Utah", "Census Bureau QuickFacts (2020 census)")).toBe("3,271,616, Utah; source: Census Bureau QuickFacts (2020 census)");
    expect(populationRow({ value: 3271616, place: "Utah, United States", origin: "QuickFacts (2020)", url: "https://example.org", national: false }).value).toBe("3,271,616, Utah, United States; source: QuickFacts (2020)");
  });
  it("nationalNote", () => {
    expect(nationalNote(area, "KEN")).toBe("Ages, contact patterns and vaccination coverage are Kenya's national figures.");
    expect(nationalNote(country, "KEN")).toBeNull();
  });
});
