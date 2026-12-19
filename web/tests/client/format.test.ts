import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import indicators from "@/data/vaccine_indicators.json";
import stateCoverage from "@/data/us_state_vaccination.json";
import { UNICEF_INDICATOR_MAP } from "@/lib/data/unicef";
import { WB_INDICATOR_MAP } from "@/lib/data/wbData360";
import { HEALTH_CODES } from "@/lib/tools/fetchHealthSystem";
import {
  FIELD_KEYS, ageStructure, configurationRows, contactsSourceLabel, countryName, describeField, durationText, fitText, fitValueText, formatQuantity, formatRange, importsText, interventionLines, nationalNote,
  networkLabel, populationText, parameterLabel, populationRow, runDuration, scenarioRows, seedText, sourceLabel, sourceOfCitation, type ViewRow,
} from "@/lib/client/format";
import { defaultRows, parameterGroups } from "@/lib/client/parameters";
import { catalogueFor } from "@/lib/i18n/catalogue";
import { en } from "@/lib/i18n/catalogue/en";
import { InterventionSchema, type Duration, type Intervention, type SimParams } from "@/lib/sim/params";
import { SAME_AS_ENGLISH, englishOf, englishShown } from "../helpers/i18n";
import { params } from "../tools/helpers";

describe("country names", () => {
  it("turns ISO3 codes into names and leaves unknown codes alone", () => {
    expect(countryName(en, "KEN")).toBe("Kenya");
    expect(countryName(en, "bra")).toBe("Brazil");
    expect(countryName(en, "COD")).toBe("Democratic Republic of the Congo");
    expect(countryName(en, "XXX")).toBe("XXX");
    expect(countryName(en, "")).toBe("");
  });
});

describe("literature parameters", () => {
  it("labels every parameter of the disease database in words", () => {
    expect(parameterLabel(en, "r0")).toBe("R₀");
    expect(parameterLabel(en, "incubation_days")).toBe("Incubation period");
    expect(parameterLabel(en, "infectious_days")).toBe("Infectious period");
    expect(parameterLabel(en, "fatality_rate")).toBe("Case fatality");
    expect(parameterLabel(en, "average_contacts_daily")).toBe("Contacts per day");
    expect(parameterLabel(en, "immunity_duration")).toBe("Immunity duration");
    expect(parameterLabel(en, "asymptomatic_fraction")).toBe("Asymptomatic share");
    expect(parameterLabel(en, "something_new")).toBe("Something new");
  });

  it("writes a value with its unit the way a reader expects", () => {
    expect(formatQuantity(en, 15, "dimensionless")).toBe("15");
    expect(formatQuantity(en, 2.5, undefined)).toBe("2.5");
    expect(formatQuantity(en, 10, "days")).toBe("10 days");
    expect(formatQuantity(en, 1, "days")).toBe("1 day");
    expect(formatQuantity(en, 6, "months")).toBe("6 months");
    expect(formatQuantity(en, 12, "contacts/day")).toBe("12 contacts/day");
    expect(formatQuantity(en, 15, "percentage")).toBe("15%");
    expect(formatQuantity(en, 0.001, "fraction")).toBe("0.1%");
    expect(formatQuantity(en, 0.15, "fraction")).toBe("15%");
    expect(formatQuantity(en, 0.0005, "fraction")).toBe("0.05%");
    expect(formatQuantity(en, 1, "fraction")).toBe("100%");
    expect(formatQuantity(en, 3, "weeks")).toBe("3 weeks");
  });

  it("writes a range once, with the unit at the end", () => {
    expect(formatRange(en, 12, 18, "dimensionless")).toBe("12–18");
    expect(formatRange(en, 7, 21, "days")).toBe("7–21 days");
    expect(formatRange(en, 0.001, 0.003, "fraction")).toBe("0.1–0.3%");
    expect(formatRange(en, 1, 1, "days")).toBe("1 day");
  });
});

describe("applied data fields", () => {
  it("names the demographic fields with their units", () => {
    expect(describeField(en, "birth_rate", 28.3)).toEqual({ label: "Birth rate", value: "28.3 per 1,000 per year" });
    expect(describeField(en, "death_rate", 7.9)).toEqual({ label: "Death rate", value: "7.9 per 1,000 per year" });
    expect(describeField(en, "total_population", 55100586)).toEqual({ label: "Country population", value: "55,100,586" });   // final review 7
    expect(describeField(en, "age_structure_pct", { "0-17": 42.13, "18-64": 53.4, "65+": 4.47 })).toEqual({ label: "Age structure", value: "0–17: 42%, 18–64: 53%, 65+: 4%" });
    expect(describeField(en, "network_type", "age_structured")).toEqual({ label: "Contact network", value: "age-structured" });
    expect(describeField(en, "beta_recalibrated_to_hold_r0", 14.9)).toEqual({ label: "Transmission rate recalibrated to hold R₀", value: "14.9" });
  });

  it("names the health-system and vaccination fields", () => {
    expect(describeField(en, "treatment_capacity", 1.4)).toEqual({ label: "Treatment capacity", value: "1.4 per 1,000 people" });
    expect(describeField(en, "applied_treatment_capacity", 14)).toEqual({ label: "Treatment capacity applied", value: "14 people a day" });
    expect(describeField(en, "uhc_coverage", 56)).toEqual({ label: "UHC service coverage index", value: "56 of 100" });
    expect(describeField(en, "mcv1_coverage", 89)).toEqual({ label: "Measles, first dose (MCV1) coverage", value: "89%" });
    expect(describeField(en, "mcv2_coverage", 52)).toEqual({ label: "Measles, second dose (MCV2) coverage", value: "52%" });
    expect(describeField(en, "bcg_coverage", 97)).toEqual({ label: "BCG coverage", value: "97%" });
    expect(describeField(en, "yfv_coverage", 80)).toEqual({ label: "Yellow fever coverage", value: "80%" });
    expect(describeField(en, "rcv1_coverage", 80)).toEqual({ label: "Rubella, first dose (RCV1) coverage", value: "80%" });
    expect(describeField(en, "polio_coverage", 87)).toEqual({ label: "Polio (Pol3) coverage", value: "87%" });
    expect(describeField(en, "applied_vaccine_coverage", 0.72)).toEqual({ label: "Vaccine coverage applied", value: "72%" });
    expect(describeField(en, "tb_incidence", 233)).toEqual({ label: "TB incidence", value: "233 per 100,000 per year" });
    expect(describeField(en, "malaria_incidence", 80.2)).toEqual({ label: "Malaria incidence", value: "80.2 per 1,000 at risk per year" });
  });

  it("falls back to the key in words and the raw value", () => {
    expect(describeField(en, "hiv_prevalence", 4.2)).toEqual({ label: "HIV prevalence", value: "4.2" });
    expect(describeField(en, "some_new_thing", true)).toEqual({ label: "Some new thing", value: "True" });
  });
});

/** Every row of the Parameters section that applies to the scenario, shown by default or not; the default view is tested in parameters.test.ts. */
const parameterRows = (p: SimParams): [string, string][] => parameterGroups(en, p).flatMap((group) => group.rows.map((row) => [row.label, row.value] as [string, string]));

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
    expect(importsText(en, 0)).toBe("none");
    expect(importsText(en, 5)).toBe("5 a day, from outside");
    expect(importsText(en, 2.5)).toBe("2.5 a day, from outside");
    expect(importsText(en, 0.1)).toBe("1 every 10 days, from outside");
    expect(importsText(en, 0.3)).toBe("1 every 3.3 days, from outside");
    expect(parameterRows(v2)).toEqual(expect.arrayContaining([["Infectious period", "8 days, gamma (sd 2.4)"], ["Initial infections", "20 people on day 5"], ["Initially immune", "40%"], ["Replicates", "3"]]));
  });

  it("writes each intervention as one line", () => {
    expect(interventionLines(en, params({ interventions: [{ type: "vaccine", coverage: 0.72, start_day: 60 }, { type: "treatment", coverage: 1, capacity: 252 }, { type: "seasonality", scale: 0.3 }] }))).toEqual([
      "Vaccination campaign: 72% coverage from day 60",
      "Treatment: 100% of cases, capacity 252 people a day, from when they become infectious",
      "Seasonality: amplitude 0.3, shift 0",
    ]);
    // a vaccine from the start is initial immunity (spec 6.1): a Parameters row, not an intervention line
    const fromStart = params({ interventions: [{ type: "vaccine", coverage: 0.5 }, { type: "treatment", coverage: 0.8 }] });
    expect(interventionLines(en, fromStart)).toEqual(["Treatment: 80% of cases, no capacity limit, from when they become infectious"]);
    expect(parameterRows(fromStart)).toContainEqual(["Initially immune", "50%"]);
    expect(interventionLines(en, params({}))).toEqual([]);
    expect(interventionLines(en, params({ interventions: [{ type: "vaccine", coverage: 0.8, start_day: 60 }] }))).toEqual(["Vaccination campaign: 80% coverage from day 60"]);
    expect(interventionLines(en, params({ interventions: [{ type: "vaccine", coverage: 0.5, start_day: 0 }] }))).toEqual([]); // day 0 is initial immunity, never a line
  });
});

describe("configuration rows", () => {
  /** What a person reads of the rows. */
  const words = (rows: ViewRow[]): [string, string][] => rows.map((row) => [row.label, row.value]);

  it("writes the configuration in words, the same rows the panel shows", () => {
    const config = { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 1, dur_inf: 8, dur_exp: null, interventions: [] as string[] };
    expect(words(configurationRows(en, config, 14.9, "Measles"))).toEqual([
      ["Disease", "Measles"], ["Model", "SIR"], ["Country", "Kenya"], ["Agents", "10,000"], ["Duration", "1 year"], ["R₀ (approx.)", "14.9"], ["Infectious period", "8 days"], ["Interventions", "none"],
    ]);
    expect(words(configurationRows(en, { ...config, dur_exp: 10, interventions: ["vaccine"] }, 12, "Measles"))).toContainEqual(["Exposed period", "10 days"]);
    expect(words(configurationRows(en, { ...config, interventions: ["vaccine", "treatment"] }, 12, "Measles"))).toContainEqual(["Interventions", "vaccine, treatment"]);
    expect(words(configurationRows(en, { ...config, country: null }, 12, "Measles"))).toContainEqual(["Country", "—"]);
  });

  it("keeps the panel's Scenario to what is modelled: the values live in Parameters", () => {
    const config = { disease: "measles", disease_type: "seir", country: "KEN", n_agents: 10000, sim_dur_years: 2, dur_inf: 8, dur_exp: 10, interventions: ["vaccine", "treatment"] };
    expect(words(scenarioRows(en, config, "Measles"))).toEqual([["Disease", "Measles"], ["Model", "SEIR"], ["Country", "Kenya"], ["Duration", "2 years"], ["Interventions", "vaccine, treatment"]]);
    expect(words(scenarioRows(en, { ...config, country: null, interventions: [] }, "Measles"))).toEqual([["Disease", "Measles"], ["Model", "SEIR"], ["Country", "—"], ["Duration", "2 years"], ["Interventions", "none"]]);
  });

  it("identifies scenario rows and configuration rows by id", () => {
    const config = { disease: "measles", disease_type: "seir", country: "KEN", n_agents: 10000, sim_dur_years: 2, dur_inf: 8, dur_exp: 10, interventions: ["vaccine"] };
    expect(scenarioRows(en, config, "Measles").map((r) => r.id)).toEqual(["disease", "model", "country", "duration", "interventions"]);
    expect(configurationRows(en, config, 12, "Measles").map((r) => r.id)).toEqual(["disease", "model", "country", "agents", "duration", "r0", "infectious_period", "exposed_period", "interventions"]);
    expect(configurationRows(en, config, 12, "Measles").find((r) => r.id === "r0")).toEqual({ id: "r0", label: "R₀ (approx.)", value: "12.0" });
    expect(populationRow(en, { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false }, "KEN").id).toBe("population");
  });
});

describe("parameter rows for the age-specific values", () => {
  it("shows the age multipliers, the fatality by age and the presymptomatic share only when set", () => {
    const plain = defaultRows(en, params({ schema_version: 2 })).map((row) => row.label);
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
    expect(describeField(en, "household_size", 4.2)).toEqual({ label: "Household size", value: "4.2 people" });
    expect(describeField(en, "contact_matrix", "prem_2021:KEN")).toEqual({ label: "Contact matrix", value: "Prem 2021, Kenya" });
    expect(describeField(en, "age_source", "un_wpp")).toEqual({ label: "Age source", value: "UN WPP 2024 pyramid" });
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
    expect(interventionLines(en, hybrid)).toEqual([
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
    expect(interventionLines(en, more)).toEqual([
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
    expect(defaultRows(en, params({})).map((row) => row.label)).not.toContain("Fitted to");
    expect(describeField(en, "applied_vaccine_efficacy", 0.93)).toEqual({ label: "Vaccine efficacy applied", value: "93%" });
    expect(describeField(en, "fit", { target: "attack_rate", value: 0.3 })).toEqual({ label: "Fit", value: "attack rate 30%" });
    expect(describeField(en, "fit", { target: "peak_infections", value: 50000, value_in_agents: 500 })).toEqual({ label: "Fit", value: "peak infected 50,000 people (500 agents)" });
    expect(describeField(en, "fit", null)).toEqual({ label: "Fit", value: "cleared" });
    expect(describeField(en, "remove_interventions", ["transmission_reduction", "contact_reduction:school"])).toEqual({ label: "Interventions removed", value: "transmission reduction, contact reduction (school)" });
    expect(describeField(en, "interventions", [{ type: "contact_reduction", layer: "school", scale: 1 }, { type: "vaccine", coverage: 0.7 }])).toEqual({ label: "Interventions set", value: "contact reduction (school), vaccine" });
    expect(describeField(en, "beta_fitted_to_attack_rate", 9.5)).toEqual({ label: "Transmission rate fitted to attack rate", value: "9.5" });
    expect(describeField(en, "network_beta_fitted_to_peak_day", 1.3)).toEqual({ label: "Network multiplier fitted to peak day", value: "1.3" });
  });
});

describe("the limits on spread in the panel (follow-up spec 4.5, 5.5, 6)", () => {
  it("writes the behaviour response as a line and the variation as a row", () => {
    const p = params({ schema_version: 2, disease: { rel_sus_cv: 1 }, interventions: [{ type: "behavior_response", scale: 0.5 }, { type: "seasonality", scale: 0.2 }] });
    expect(interventionLines(en, p)).toEqual([
      "Behaviour response: transmission falls by up to 50% as infections rise (half of that at 1% infectious, 7-day memory)",
      "Seasonality: amplitude 0.2, shift 0",
    ]);
    expect(parameterRows(p)).toContainEqual(["Variation in susceptibility", "CV 1"]);
    expect(defaultRows(en, params({})).map((row) => row.label)).not.toContain("Variation in susceptibility");
    const windowed = params({ schema_version: 2, interventions: [{ type: "behavior_response", scale: 0.6, half_prevalence: 0.005, memory_days: 14, start_day: 20, end_day: 80 }] });
    expect(interventionLines(en, windowed)).toEqual(["Behaviour response: transmission falls by up to 60% as infections rise (half of that at 0.5% infectious, 14-day memory), days 20\u201380"]);
  });

  it("names the new fit levers and the applied notes", () => {
    expect(parameterRows(params({ schema_version: 2, disease: { rel_sus_cv: 0.5 }, run: { fit: { target: "attack_rate", value: 0.3, lever: "disease.rel_sus_cv" } } }))).toContainEqual(["Fitted to", "attack rate 30% by moving the variation in susceptibility"]);
    expect(parameterRows(params({ schema_version: 2, interventions: [{ type: "behavior_response" }], run: { fit: { target: "attack_rate", value: 0.3, lever: "behavior_response.scale" } } }))).toContainEqual(["Fitted to", "attack rate 30% by moving the behaviour response"]);
    expect(describeField(en, "rel_sus_cv_fitted_to_attack_rate", 0.92)).toEqual({ label: "Variation in susceptibility fitted to attack rate", value: "0.92" });
    expect(describeField(en, "behavior_response_fitted_to_attack_rate", 0.61)).toEqual({ label: "Behaviour response fitted to attack rate", value: "61%" });
    expect(describeField(en, "behavior_response_min_factor", 0.53)).toEqual({ label: "Strongest reduction by the behaviour response", value: "47%" });
    expect(describeField(en, "beta_fitted_to_attack_rate", 9.5)).toEqual({ label: "Transmission rate fitted to attack rate", value: "9.5" });
  });
});

describe("a chosen reference among the data sources (follow-up spec 9.4)", () => {
  it("is named by its parameter, with the value in the unit it was applied in", () => {
    expect(describeField(en, "ref:fatality_rate", 0.015)).toEqual({ label: "Case fatality (literature)", value: "1.5%" });
    expect(describeField(en, "ref:asymptomatic_fraction", 0.441)).toEqual({ label: "Asymptomatic share (literature)", value: "44.1%" });
    expect(describeField(en, "ref:r0", 14)).toEqual({ label: "R₀ (literature)", value: "14" });
    expect(describeField(en, "ref:incubation_days", 12)).toEqual({ label: "Incubation period (literature)", value: "12 days" });
    expect(describeField(en, "ref:immunity_duration", 7300)).toEqual({ label: "Immunity duration (literature)", value: "7,300 days" });
    expect(describeField(en, "ref:average_contacts_daily", 9)).toEqual({ label: "Contacts per day (literature)", value: "9" });
  });
});

describe("the data sources' names", () => {
  it("name UNICEF's WHO/UNICEF estimates and keep WHO's for conversations stored before its API was retired", () => {
    expect(sourceLabel(en, "unicef")).toBe("WHO/UNICEF immunization estimates");
    expect(sourceLabel(en, "who_gho")).toBe("WHO Global Health Observatory");
  });

  it("name a source in each language, one they do not know by its code, and a citation's source in English for the report", () => {
    for (const locale of ["es", "fr", "zh"] as const) {
      const t = catalogueFor(locale);
      for (const [source, name] of Object.entries(en.data.sources)) expect(sourceLabel(t, source), `${locale} ${source}`).not.toBe(name);
      expect(sourceLabel(t, "new_source")).toBe("new_source");
      expect(sourceLabel(t, "constructor")).toBe("constructor");
    }
    expect(sourceOfCitation("https://population.un.org/wpp/")).toBe("UN World Population Prospects");
    expect(sourceOfCitation("WHO GHO, KEN, 2023 https://www.who.int/data/gho")).toBe("WHO Global Health Observatory");
  });
});

describe("the population line (round-1 spec 1)", () => {
  const area = { value: 2_000_000, place: "Example County, Kenya", origin: "you set it", url: null, national: false };
  const country = { value: 55_100_000, place: "Kenya", origin: "UN World Population Prospects", url: null, national: true };
  it("populationRow", () => {
    expect(populationRow(en, area, "KEN")).toEqual({ id: "population", label: "Population", value: "2,000,000, Example County, Kenya (you set it)" });
    expect(populationRow(en, country, "KEN")).toEqual({ id: "population", label: "Population", value: "55,100,000, Kenya (UN World Population Prospects)" });
  });
  it("writes the population without nesting brackets (round-1 UI cleanup)", () => {
    expect(populationText(en, 2000000, "Example County, Kenya", "you set it")).toBe("2,000,000, Example County, Kenya (you set it)");
    expect(populationText(en, 3271616, "Utah", "Census Bureau QuickFacts (2020 census)")).toBe("3,271,616, Utah; source: Census Bureau QuickFacts (2020 census)");
    expect(populationRow(en, { value: 3271616, place: "Utah, United States", origin: "QuickFacts (2020)", url: "https://example.org", national: false }, "USA").value).toBe("3,271,616, Utah, United States; source: QuickFacts (2020)");
  });
  it("nationalNote", () => {
    expect(nationalNote(en, area, "KEN")).toBe("Ages, contact patterns and vaccination coverage are Kenya's national figures.");
    expect(nationalNote(en, country, "KEN")).toBeNull();
  });
});

describe("the window of a testing, an isolation and a treatment line, last", () => {
  const line = (intervention: Record<string, unknown>) => interventionLines(en, params({ schema_version: 2, interventions: [intervention] }))[0];
  it.each<[string, Record<string, unknown>, string]>([
    ["an open window", { start_day: 20 }, ", from day 20"],
    ["a closed one", { start_day: 10, end_day: 40 }, ", days 10\u201340"],
    ["a single day", { start_day: 15, end_day: 15 }, ", on day 15"],
    ["none", {}, ""],
  ])("%s", (_, window, written) => {
    expect(line({ type: "testing", coverage: 0.2, every_days: 3, ...window })).toBe(`Testing: 20% of people every 3 days, positives treated${written}`);
    expect(line({ type: "isolation", coverage: 0.4, ...window })).toBe(`Isolation: 40% of cases, from when they become infectious, they pass on nothing while isolated${written}`);
    expect(line({ type: "treatment", coverage: 0.5, ...window })).toBe(`Treatment: 50% of cases, no capacity limit, from when they become infectious${written}`);
  });

  it("and of a routine vaccination and a behaviour response, after the head when it is a day or an open start", () => {
    const lines = (interventions: unknown[]) => interventionLines(en, params({ schema_version: 2, demographics: { use_demographics: true }, interventions }));
    expect(lines([{ type: "vaccine", coverage: 0.9, at_age_months: 0 }, { type: "vaccine", coverage: 0.9, at_age_months: 12, start_day: 30 }, { type: "vaccine", coverage: 0.9, at_age_months: 60, start_day: 30, end_day: 90 }])).toEqual([
      "Routine vaccination: 90% of each birth cohort at birth from day 0",
      "Routine vaccination: 90% of each birth cohort at 1 year from day 30",
      "Routine vaccination: 90% of each birth cohort at 5 years, days 30\u201390",
    ]);
    // English writes "months" for every count, one included: kept as it is
    expect(lines([{ type: "vaccine", coverage: 0.9, at_age_months: 1 }, { type: "vaccine", coverage: 0.9, at_age_months: 18 }])).toEqual([
      "Routine vaccination: 90% of each birth cohort at 1 months from day 0",
      "Routine vaccination: 90% of each birth cohort at 18 months from day 0",
    ]);
    expect(lines([{ type: "behavior_response", scale: 0.5, start_day: 20 }])).toEqual([
      "Behaviour response: transmission falls by up to 50% as infections rise (half of that at 1% infectious, 7-day memory) from day 20",
    ]);
    expect(lines([{ type: "behavior_response", scale: 0.5, start_day: 30, end_day: 30 }])).toEqual([
      "Behaviour response: transmission falls by up to 50% as infections rise (half of that at 1% infectious, 7-day memory) on day 30",
    ]);
    expect(lines([{ type: "vaccine", kind: "campaign", coverage: 0.5, start_day: 5, age_min: 60 }, { type: "vaccine", kind: "campaign", coverage: 0.5, start_day: 5, age_max: 5 }])).toEqual([
      "Vaccination campaign: 50% coverage from day 5, ages 60 and over",
      "Vaccination campaign: 50% coverage from day 5, ages under 5",
    ]);
  });
});

const OTHERS = ["es", "fr", "zh"] as const;
type Other = (typeof OTHERS)[number];
const COUNTED = [0, 1, 1.5, 2, 1_000_000];

describe("quantities and periods in each language", () => {
  const written: Record<"en" | Other, { days: string[]; people: string[]; gamma: string }> = {
    // English writes "people" for every count, one included: kept as it is
    en: { days: ["0 days", "1 day", "1.5 days", "2 days", "1,000,000 days"], people: ["0 people", "1 people", "1.5 people", "2 people", "1,000,000 people"], gamma: "8 days, gamma (sd 2.4)" },
    es: {
      days: ["0 días", "1 día", "1.5 días", "2 días", "1,000,000 de días"],
      people: ["0 personas", "1 persona", "1.5 personas", "2 personas", "1,000,000 de personas"],
      gamma: "8 días, distribución gamma (DE 2.4)",
    },
    fr: {
      days: ["0\u00a0jour", "1\u00a0jour", "1.5\u00a0jour", "2\u00a0jours", "1,000,000\u00a0de jours"],
      people: ["0\u00a0personne", "1\u00a0personne", "1.5\u00a0personne", "2\u00a0personnes", "1,000,000\u00a0de personnes"],
      gamma: "8\u00a0jours, loi gamma (ET 2.4)",
    },
    zh: { days: ["0 天", "1 天", "1.5 天", "2 天", "1,000,000 天"], people: ["0 人", "1 人", "1.5 人", "2 人", "1,000,000 人"], gamma: "8 天，伽马分布（标准差 2.4）" },
  };
  const gamma = { mean_days: 8, dist: "gamma", sd_days: 2.4 } as Duration;

  it.each(["en", ...OTHERS] as const)("%s: 0, 1, 1.5, 2 and 1,000,000 days and people; a distributed period", (locale) => {
    const t = catalogueFor(locale);
    expect(COUNTED.map((n) => formatQuantity(t, n, "days"))).toEqual(written[locale].days);
    expect(COUNTED.map((n) => formatQuantity(t, n, "people"))).toEqual(written[locale].people);
    expect(durationText(t, gamma)).toBe(written[locale].gamma);
  });

  it("show a unit the catalogue does not name as it is, after the number", () => {
    for (const locale of ["en", ...OTHERS] as const) {
      expect(formatQuantity(catalogueFor(locale), 12, "furlongs")).toBe("12 furlongs");
      expect(formatRange(catalogueFor(locale), 3, 12, "furlongs")).toBe("3\u201312 furlongs");
      expect(formatQuantity(catalogueFor(locale), 3, "dimensionless")).toBe("3");
      expect(formatQuantity(catalogueFor(locale), 12, "toString")).toBe("12 toString");
    }
  });

  it("write a peak size whole, as English wrote it", () => {
    expect(fitValueText(en, "peak_infections", 1234.7)).toBe("1,234 people");
    expect(fitValueText(catalogueFor("es"), "peak_infections", 1234.7)).toBe("1,234 personas");
    expect(fitText(catalogueFor("zh"), "unknown_target", 300)).toBe("unknown target 300 人"); // a target of a later version: its key in words
  });

  it("name the units a value reaches the screen in; any other is shown as it is", () => {
    // the literature's (disease_db.json), the run's, people, and the rates of the Parameters and Data sections
    expect(Object.keys(en.quantities.units).sort()).toEqual(["contacts/day", "days", "months", "people", "per 1,000 per year", "per year", "percentage", "years"]);
    expect(formatQuantity(catalogueFor("es"), 1.3, "multiplier")).toBe("1.3 multiplier");
  });

  it("write a percentage as each language does: es and fr with a no-break space", () => {
    expect(formatQuantity(catalogueFor("es"), 0.15, "fraction")).toBe("15\u00a0%");
    expect(formatRange(catalogueFor("es"), 0.1, 0.3, "fraction")).toBe("10\u201330\u00a0%");
    expect(ageStructure(catalogueFor("es"), { "0-17": 40, "65+": 8 })).toBe("0\u201317: 40\u00a0%, 65+: 8\u00a0%");
    expect(formatQuantity(catalogueFor("fr"), 0.15, "fraction")).toBe("15\u00a0%");
    expect(formatQuantity(catalogueFor("zh"), 0.15, "fraction")).toBe("15%");
  });

  it("agree with the number of imported cases, and place a later start day after the seed", () => {
    expect(importsText(catalogueFor("fr"), 1)).toBe("1\u00a0par jour, venu de l'extérieur");
    expect(importsText(catalogueFor("fr"), 2.5)).toBe("2.5\u00a0par jour, venus de l'extérieur");
    expect(seedText(catalogueFor("zh"), { mode: "count", value: 20, day: 5 })).toBe("20 人，于第 5 天");
    expect(seedText(catalogueFor("es"), { mode: "count", value: 20, day: 5 })).toBe("20 personas el día 5");
  });

  it("zh: a behaviour response at the half-way share has half its largest reduction, not half the transmission", () => {
    const [line] = interventionLines(catalogueFor("zh"), { interventions: [InterventionSchema.parse({ type: "behavior_response", scale: 0.6, half_prevalence: 0.005, memory_days: 14 })] } as SimParams);
    expect(line).toBe("行为反应：随着感染增加，传播最多减少 60%（传染期感染者占 0.5% 时降幅为最大值的一半，记忆 14 天）");
  });

  it("write a range's unit once, agreeing with its highest number", () => {
    expect(formatRange(catalogueFor("es"), 0.5, 1, "days")).toBe("0.5\u20131 día");
    expect(formatRange(catalogueFor("fr"), 7, 21, "days")).toBe("7\u201321\u00a0jours");
    expect(formatRange(catalogueFor("zh"), 0.1, 0.3, "fraction")).toBe("10%\u201330%");
    expect(formatRange(catalogueFor("fr"), 0.1, 0.3, "fraction")).toBe("10\u201330\u00a0%");
  });
});

describe("a run's duration (multi-language stage 3)", () => {
  // the run's days, a year, a year and a half, and 1,000 days, which two decimals of a year do not hold
  const YEARS = [0.4932, 0.0027, 1, 1.5, 2.7397];
  const written: Record<"en" | Other, string[]> = {
    en: ["180 days", "1 day", "1 year", "1.5 years", "1,000 days"],
    es: ["180 días", "1 día", "1 año", "1.5 años", "1,000 días"],
    fr: ["180\u00a0jours", "1\u00a0jour", "1\u00a0an", "1.5\u00a0an", "1,000\u00a0jours"],
    zh: ["180 天", "1 天", "1 年", "1.5 年", "1,000 天"],
  };

  it.each(["en", ...OTHERS] as const)("%s: days below a year, years from a year up when two decimals hold them, else days", (locale) => {
    expect(YEARS.map((years) => runDuration(catalogueFor(locale), years))).toEqual(written[locale]);
  });

  it("counts the days as the simulation does (half a day to the even day), and a round quarter below a year is days too", () => {
    expect([0.5, 0.25, 1.1, 2, 1.005].map((years) => runDuration(en, years))).toEqual(["182 days", "91 days", "1.1 years", "2 years", "367 days"]);
  });

  it("reads a stored value through a float's noise: years that two decimals hold, and the simulation's days below a year", () => {
    // 365 × 0.30000000000000004 is 109.50000000000001, which the simulation rounds to 110 days (round(365 * years))
    expect([1.2000000000000002, 0.30000000000000004, 1.1999999999999997].map((years) => runDuration(en, years))).toEqual(["1.2 years", "110 days", "1.2 years"]);
  });

  it("is what the Scenario and Parameters sections show, in the page's language", () => {
    const config = { disease: "measles", disease_type: "sir", country: "KEN", n_agents: 10000, sim_dur_years: 0.4932, dur_inf: 8, dur_exp: null, interventions: [] as string[] };
    const p = params({ sim_dur_years: 0.4932 });
    for (const locale of ["en", ...OTHERS] as const) {
      const t = catalogueFor(locale);
      const duration = (rows: { id: string; value: string }[]) => rows.find((row) => row.id === "duration")?.value;
      expect([duration(scenarioRows(t, config, "Measles")), duration(configurationRows(t, config, 12, "Measles")), duration(defaultRows(t, p))]).toEqual(Array(3).fill(written[locale][0]));
    }
  });
});

describe("intervention lines in each language", () => {
  const parsed = (input: Record<string, unknown>): Intervention => InterventionSchema.parse(input);
  /** One line of every type of intervention, with every optional part; and the forms a part can take. */
  const EVERY: Intervention[] = [
    parsed({ type: "vaccine", kind: "campaign", coverage: 0.7, start_day: 10, end_day: 40, efficacy: 0.8, age_min: 5, age_max: 17, protection_days: 180, leaky: false }),
    parsed({ type: "vaccine", kind: "campaign", coverage: null, start_day: 5, end_day: 5, age_min: 60 }),
    parsed({ type: "vaccine", kind: "campaign", coverage: 0.5, start_day: 20, age_max: 5 }),
    parsed({ type: "vaccine", coverage: 0.9, at_age_months: 18, start_day: 20, efficacy: 0.95, protection_days: 3650 }),
    parsed({ type: "vaccine", coverage: null, at_age_months: 0 }),
    parsed({ type: "vaccine", coverage: 0.9, at_age_months: 1, start_day: 30, end_day: 90 }),
    parsed({ type: "vaccine", coverage: 0.9, at_age_months: 60 }),
    // a vaccination of no kind, as the panel could be given it before validation settles the kind
    { ...parsed({ type: "vaccine", kind: "campaign", coverage: 0.6, start_day: 0, end_day: 30 }), kind: "routine", at_age_months: null } as Intervention,
    parsed({ type: "treatment", coverage: 0.5, capacity: 20, delay_days: 3, efficacy: 0.7, rel_trans_treated: 0.5, symptomatic_only: true, start_day: 10, end_day: 40 }),
    parsed({ type: "treatment", coverage: null, capacity: 1, delay_days: 1, rel_trans_treated: 0.3, start_day: 20 }),
    parsed({ type: "treatment", coverage: 0.8, capacity: null }),
    parsed({ type: "testing", coverage: 0.2, every_days: 3, efficacy: 0.8, sensitivity: 0.9, specificity: 0.98, start_day: 10, end_day: 100 }),
    parsed({ type: "testing", coverage: 0.1, every_days: 1, start_day: 15, end_day: 15 }),
    parsed({ type: "isolation", coverage: 0.5, delay_days: 2, efficacy: 0.8, symptomatic_only: true, start_day: 10 }),
    parsed({ type: "isolation", coverage: 0.4 }),
    ...["all", "household", "school", "work", "community"].map((layer) => parsed({ type: "contact_reduction", layer, scale: 0.4, start_day: 30, end_day: 72 })),
    parsed({ type: "contact_reduction", layer: "school", scale: 1, start_day: 10 }),
    parsed({ type: "transmission_reduction", scale: 0.3, start_day: 0, end_day: 90 }),
    parsed({ type: "behavior_response", scale: 0.6, half_prevalence: 0.005, memory_days: 14, start_day: 20, end_day: 80 }),
    parsed({ type: "behavior_response", scale: 0.5, memory_days: 1, start_day: 30 }),
    parsed({ type: "seasonality", scale: 0.3, shift: 0.25 }),
  ];
  const p = { ...params({ schema_version: 2 }), interventions: EVERY } as SimParams;
  const FIRST: Record<Other, [string, string]> = {
    es: [
      "Campaña de vacunación: cobertura del 70\u00a0%, días 10\u201340, eficacia del 80\u00a0%, de 5 a 17 años, protección de 180 días, todo o nada",
      "Tratamiento: 50\u00a0% de los casos, capacidad de 20 personas al día, a partir de 3 días después de volverse infecciosos, eficacia del 70\u00a0%, transmisibilidad reducida a la mitad mientras esperan el tratamiento, solo sintomáticos, días 10\u201340",
    ],
    fr: [
      "Campagne de vaccination\u00a0: couverture de 70\u00a0%, jours 10 à 40, efficacité de 80\u00a0%, de 5 à 17\u00a0ans, protection de 180\u00a0jours, tout ou rien",
      "Traitement\u00a0: 50\u00a0% des cas, capacité de 20\u00a0personnes par jour, à partir de 3\u00a0jours après être devenus infectieux, efficacité de 70\u00a0%, transmissibilité réduite de moitié en attendant le traitement, symptomatiques uniquement, jours 10 à 40",
    ],
    zh: [
      "集中接种：接种率 70%，第 10\u201340 天，效力 80%，5\u201317 岁，保护期 180 天，全或无保护",
      "治疗：50% 的病例，每天最多治疗 20 人，具有传染性 3 天后开始，疗效 70%，等待治疗期间传染性减半，仅限有症状者，第 10\u201340 天",
    ],
  };

  it("English: one line for each", () => {
    const lines = interventionLines(en, p);
    expect(lines).toHaveLength(EVERY.length);
    expect(lines[0]).toBe("Vaccination campaign: 70% coverage, days 10\u201340, efficacy 80%, ages 5\u201317, protection 180 days, all-or-nothing");
    expect(lines[7]).toBe("Vaccination: 60% coverage, days 0\u201330");
    expect(lines[8]).toBe("Treatment: 50% of cases, capacity 20 people a day, from 3 days after becoming infectious, efficacy 70%, half transmissibility while waiting, symptomatic only, days 10\u201340");
  });

  it.each(OTHERS)("%s: one line for each, with no English word and nothing undefined", (locale) => {
    const lines = interventionLines(catalogueFor(locale), p);
    expect(lines).toHaveLength(EVERY.length);
    expect([lines[0], lines[8]]).toEqual(FIRST[locale]);
    const english = englishOf(locale, { quantities: en.quantities, interventions: en.interventions });
    for (const line of lines) {
      expect(englishShown(line, english), line).toEqual([]);
      expect(line).not.toMatch(/undefined|NaN|null|None|\[object/);
    }
    expect(new Set(lines).size).toBe(lines.length);
  });

  it.each(OTHERS)("%s: the rows built from the same words, with no English word", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOf(locale, { quantities: en.quantities });
    const texts = [
      importsText(t, 0), importsText(t, 2.5), importsText(t, 0.2), seedText(t, { mode: "count", value: 20, day: 5 }), seedText(t, { mode: "fraction", value: 0.001, day: 0 }),
      networkLabel(t, { ...params({}).network, network_type: "hybrid" }), networkLabel(t, { ...params({}).network, network_type: "age_structured" }),
      contactsSourceLabel(t, "polymod_default"), contactsSourceLabel(t, "user"), fitText(t, "attack_rate", 0.3), fitText(t, "peak_day", 60), fitText(t, "peak_infections", 500),
      ageStructure(t, { "0-17": 40, "18-64": 52, "65+": 8 }), parameterLabel(t, "infectious_days"), populationText(t, 2_000_000, "Example County, Kenya", "KNBS"),
      nationalNote(t, { value: 1, place: "Nairobi", origin: "KNBS", url: null, national: false, ownAges: true, ownCoverage: true }, "KEN") ?? "",
      formatQuantity(t, 3.2, "contacts/day"), formatQuantity(t, 12, "per 1,000 per year"), formatRange(t, 2, 4, "weeks"),
    ];
    for (const text of texts) {
      expect(englishShown(text, english), text).toEqual([]);
      expect(text).not.toMatch(/undefined|NaN|null|None|\[object/);
    }
  });
});

describe("the Data section's fields in every language (multi-language stage 2)", () => {
  type FieldKey = (typeof FIELD_KEYS)[number];
  /** A note fetch_demographics writes, in English (lib/tools/fetchDemographics.ts). */
  const NOTE = "No contact matrix exists for this place: the contacts by age stay the illustrative default, with the place's own ages.";
  /** A value of every field a data tool can apply, as the tools store it. */
  const SAMPLE: Record<FieldKey, unknown> = {
    birth_rate: 28.1, death_rate: 7.9, total_population: 55_100_586, age_structure_pct: { "0-17": 42.13, "18-64": 53.4, "65+": 4.47 }, network_type: "age_structured",
    beta_recalibrated_to_hold_r0: 14.9, household_size: 3.9, contact_matrix: "prem_2021:KEN", age_source: "un_wpp", treatment_capacity: 1.4, applied_treatment_capacity: 14,
    uhc_coverage: 56, applied_vaccine_coverage: 0.72, applied_vaccine_efficacy: 0.97, applied_to_ages_under: 5, behavior_response_min_factor: 0.53,
    fit: { target: "peak_infections", value: 5000, value_in_agents: 500 },
    calibration: { cases: "12 counts", deaths: "12 counts", period_days: 7, reporting_rate: 0.3, fit_seed: true, fit_start: false },
    interventions: [{ type: "contact_reduction", layer: "school" }, { type: "vaccine", layer: "all" }], remove_interventions: ["contact_reduction:work", "isolation"],
    tb_incidence: 233, malaria_incidence: 80.2, hiv_prevalence: 4.2, diabetes_prevalence: 4.5, hepb_prevalence: 6.1,
    age_distribution_pct: { "0-14": 40, "65+": 3 }, household_size_kept: 4.5, contact_matrix_note: NOTE, r0_unreachable_on_new_network: 14.9, area_cleared: true, vaccine_efficacy_not_applied: 0.97, pab_coverage: 85,
  };
  /** The English the Data section wrote before the languages, word for word: it must not change. */
  const ENGLISH: Record<FieldKey, [string, string]> = {
    birth_rate: ["Birth rate", "28.1 per 1,000 per year"],
    death_rate: ["Death rate", "7.9 per 1,000 per year"],
    total_population: ["Country population", "55,100,586"],
    age_structure_pct: ["Age structure", "0–17: 42%, 18–64: 53%, 65+: 4%"],
    network_type: ["Contact network", "age-structured"],
    beta_recalibrated_to_hold_r0: ["Transmission rate recalibrated to hold R₀", "14.9"],
    household_size: ["Household size", "3.9 people"],
    contact_matrix: ["Contact matrix", "Prem 2021, Kenya"],
    age_source: ["Age source", "UN WPP 2024 pyramid"],
    treatment_capacity: ["Treatment capacity", "1.4 per 1,000 people"],
    applied_treatment_capacity: ["Treatment capacity applied", "14 people a day"],
    uhc_coverage: ["UHC service coverage index", "56 of 100"],
    applied_vaccine_coverage: ["Vaccine coverage applied", "72%"],
    applied_vaccine_efficacy: ["Vaccine efficacy applied", "97%"],
    applied_to_ages_under: ["Coverage applied to people under", "5 years"],
    behavior_response_min_factor: ["Strongest reduction by the behaviour response", "47%"],
    fit: ["Fit", "peak infected 5,000 people (500 agents)"],
    calibration: ["Calibration", "12 counts of cases, 12 counts of deaths, weekly, 30% of infections reported, fitting the seed, not fitting the start day"],
    interventions: ["Interventions set", "contact reduction (school), vaccine"],
    remove_interventions: ["Interventions removed", "contact reduction (work), isolation"],
    tb_incidence: ["TB incidence", "233 per 100,000 per year"],
    malaria_incidence: ["Malaria incidence", "80.2 per 1,000 at risk per year"],
    hiv_prevalence: ["HIV prevalence", "4.2"],
    diabetes_prevalence: ["Diabetes prevalence", "4.5% of adults"],
    hepb_prevalence: ["Hepatitis B prevalence", "6.1%"],
    age_distribution_pct: ["Age distribution pct", "0-14: 40, 65+: 3"],
    household_size_kept: ["Household size kept", "4.5"],
    contact_matrix_note: ["Contact matrix note", NOTE],
    r0_unreachable_on_new_network: ["R0 unreachable on new network", "14.9"],
    area_cleared: ["Area cleared", "True"],
    vaccine_efficacy_not_applied: ["Vaccine efficacy not applied", "0.97"],
    pab_coverage: ["Tetanus, protected at birth (PAB) coverage", "85%"],
  };
  /** The fields named since the languages came; English wrote each before, its key in words (a vaccine's coverage for PAB). */
  const ADDED: FieldKey[] = ["age_distribution_pct", "household_size_kept", "contact_matrix_note", "r0_unreachable_on_new_network", "area_cleared", "vaccine_efficacy_not_applied", "pab_coverage"];
  /** Values a tool stores in English, which every page shows as they are, marked English: a tool's note. */
  const KEPT: FieldKey[] = ["contact_matrix_note"];
  const AREAS = { data: en.data, quantities: en.quantities, parameters: en.parameters, interventions: en.interventions };
  const englishOfAreas = (locale: Other) => englishOf(locale, AREAS);
  const sameAllowed = (locale: Other, key: string) => SAME_AS_ENGLISH[locale]?.includes(key) ?? false;
  /** Values the same in every language: a published contact matrix, named as cited. */
  const SAME_VALUES: FieldKey[] = ["contact_matrix"];

  it("writes every field in English as before", () => {
    expect(FIELD_KEYS).toHaveLength(32);
    for (const key of FIELD_KEYS) {
      const { label, value } = describeField(en, key, SAMPLE[key]);
      expect({ label, value }, key).toEqual({ label: ENGLISH[key][0], value: ENGLISH[key][1] });
    }
  });

  it("writes the fields named since the languages came in English word for word as it did before", () => {
    // this test passes on the code before they were named: English shows them as it always has
    for (const key of ADDED) {
      const { label, value } = describeField(en, key, SAMPLE[key]);
      expect({ label, value }, key).toEqual({ label: ENGLISH[key][0], value: ENGLISH[key][1] });
    }
  });

  it.each(["en", ...OTHERS] as const)("in %s, says which values are shown in the language they were stored in: a tool's note alone", (locale) => {
    const t = locale === "en" ? en : catalogueFor(locale);
    for (const key of FIELD_KEYS) expect(describeField(t, key, SAMPLE[key]).stored, key).toBe(KEPT.includes(key) ? true : undefined);
    expect(describeField(t, "contact_matrix_note", NOTE)).toEqual({ label: t.data.fields.contact_matrix_note, value: NOTE, stored: true });
  });

  it.each(OTHERS)("in %s, names every field and writes its value in the language, with no English word and nothing undefined", (locale) => {
    const t = catalogueFor(locale);
    const english = englishOfAreas(locale);
    for (const key of FIELD_KEYS) {
      const field = describeField(t, key, SAMPLE[key]);
      expect(field.label, key).toBe(t.data.fields[key]);
      if (!sameAllowed(locale, `data.fields.${key}`)) expect(field.label, key).not.toBe(ENGLISH[key][0]);
      // a value of numbers alone ("55,100,586", "14.9") is the same in every language; a value kept in English is English's
      if (KEPT.includes(key)) expect(field.value, key).toBe(ENGLISH[key][1]);
      else if (/\p{L}/u.test(field.value) && !SAME_VALUES.includes(key)) expect(field.value, key).not.toBe(ENGLISH[key][1]);
      expect(`${field.label} ${field.value}`, key).not.toMatch(/undefined|NaN|null|None|\[object/);
      const shown = KEPT.includes(key) ? field.label : `${field.label}\n${field.value}`;
      expect(englishShown(shown, english), `${key}: ${field.label} ${field.value}`).toEqual([]);
    }
  });

  /** Every key a data tool can write into what it applied (the Data section lists them): by an assignment, or an adapter's field. */
  function keysTheToolsWrite(): { written: Set<string>; dynamic: number } {
    const written = new Set<string>();
    let dynamic = 0;
    for (const tool of ["fetchDemographics", "fetchHealthSystem", "fetchVaccinationCoverage"]) {
      const source = readFileSync(path.join(process.cwd(), "lib", "tools", `${tool}.ts`), "utf8");
      for (const match of source.matchAll(/\bapplied(?:\.(\w+)|\["(\w+)"\])\s*=(?!=)/g)) written.add(match[1] ?? match[2]);
      // a key that is not written out: an adapter's field
      dynamic += [...source.matchAll(/\bapplied\[(?!")|Object\.fromEntries\(fields\.map/g)].length;
    }
    // fetch_demographics: the birth and the death rate under their own keys (the other fields of the UN's table it renames)
    for (const key of ["birth_rate", "death_rate"]) written.add(key);
    // fetch_health_system: the World Bank's fields of its codes
    for (const code of HEALTH_CODES) written.add(WB_INDICATOR_MAP[code][0]);
    // fetch_vaccination_coverage: each disease's codes, from UNICEF or the World Bank (any UNICEF code may be added), or a US state's own figure
    for (const [field] of Object.values(UNICEF_INDICATOR_MAP)) written.add(field);
    for (const code of Object.values(indicators.indicators).flat()) written.add((UNICEF_INDICATOR_MAP[code] ?? WB_INDICATOR_MAP[code])[0]);
    for (const measure of Object.values(stateCoverage.measures)) written.add(measure.field);
    return { written, dynamic };
  }

  it("names every key a data tool can write, so none shows in English on another page", () => {
    const { written, dynamic } = keysTheToolsWrite();
    // the adapters' fields are counted above: a new place that writes one needs a line there
    expect(dynamic).toBe(3);
    expect(readFileSync(path.join(process.cwd(), "lib", "tools", "fetchDemographics.ts"), "utf8")).toContain('f.field === "birth_rate" || f.field === "death_rate"');
    for (const key of ["household_size_kept", "contact_matrix_note", "r0_unreachable_on_new_network", "area_cleared", "vaccine_efficacy_not_applied", "applied_to_ages_under"]) expect(written).toContain(key);
    const named = (key: string) => (FIELD_KEYS as string[]).includes(key) || Object.hasOwn(en.data.vaccines, /^([a-z0-9]+)_coverage$/.exec(key)?.[1] ?? "");
    expect([...written].filter((key) => !named(key))).toEqual([]);
  });

  it.each(OTHERS)("in %s, names each vaccine's coverage in the language", (locale) => {
    const t = catalogueFor(locale);
    for (const [vaccine, name] of Object.entries(t.data.vaccines)) {
      const field = describeField(t, `${vaccine}_coverage`, 80);
      expect(field).toEqual({ label: t.data.vaccineCoverage(name), value: t.quantities.units.percentage(80) });
      expect(field.label, vaccine).not.toBe(describeField(en, `${vaccine}_coverage`, 80).label);
      expect(englishShown(field.label, englishOfAreas(locale)), field.label).toEqual([]);
    }
  });

  /** A field of each other kind, as each language writes it, word for word. */
  const KINDS: [string, unknown][] = [
    ["mcv1_coverage", 89],
    ["beta_fitted_to_attack_rate", 0.031],
    ["behavior_response_fitted_to_peak_day", 0.4],
    ["ref:infectious_days", 8],
    ["web:r0", 3],
    ["fit", { target: "peak_infections", value: 5000, value_in_agents: 500 }],
    ["fit", { target: "attack_rate", value: 0.3 }],
    ["fit", null],
    ["calibration", { cases: "12 counts", reporting_rate: 0.3, fit_seed: true }],
    ["calibration", { case_delay_days: 6, case_delay_sd_days: 2, death_delay_days: 0, period_days: 3, start_day: 14, interval: false }],
    ["calibration", {}],
    ["calibration", null],
    ["interventions", [{ type: "contact_reduction", layer: "school" }, { type: "vaccine", layer: "all" }]],
    ["remove_interventions", ["contact_reduction:work", "isolation"]],
    ["pab_coverage", 85],
    ["area_cleared", true],
    ["area_cleared", false],
    ["calibration", { cases: "12 counts", deaths: "12 counts", death_delay_days: 10 }],
    ["calibration", { deaths: "12 counts", death_delay_days: 10, death_delay_sd_days: 3 }],
  ];
  const WRITTEN: Record<"en" | Other, [string, string][]> = {
    en: [
      ["Measles, first dose (MCV1) coverage", "89%"],
      ["Transmission rate fitted to attack rate", "0.031"],
      ["Behaviour response fitted to peak day", "40%"],
      ["Infectious period (literature)", "8 days"],
      ["R₀ (web source)", "3"],
      ["Fit", "peak infected 5,000 people (500 agents)"],
      ["Fit", "attack rate 30%"],
      ["Fit", "cleared"],
      ["Calibration", "12 counts, 30% of infections reported, fitting the seed"],
      ["Calibration", "cases reported 6 days after infection (sd 2), no death delay, every 3 days, from day 14, no interval"],
      ["Calibration", "set"],
      ["Calibration", "ended"],
      ["Interventions set", "contact reduction (school), vaccine"],
      ["Interventions removed", "contact reduction (work), isolation"],
      ["Tetanus, protected at birth (PAB) coverage", "85%"],
      ["Area cleared", "True"],
      ["Area cleared", "False"],
      ["Calibration", "12 counts of cases, 12 counts of deaths, deaths 10 days after the infectious period"],
      ["Calibration", "12 counts of deaths, deaths 10 days after the infectious period (sd 3)"],
    ],
    es: [
      ["Cobertura de vacunación: sarampión, primera dosis (MCV1)", "89\u00a0%"],
      ["Tasa de transmisión (ajuste: tasa de ataque)", "0.031"],
      ["Respuesta conductual (ajuste: día del pico)", "40\u00a0%"],
      ["Período infeccioso (bibliografía)", "8 días"],
      ["R₀ (fuente web)", "3"],
      ["Ajuste", "pico de infectados de 5,000 personas (500 agentes)"],
      ["Ajuste", "tasa de ataque del 30\u00a0%"],
      ["Ajuste", "eliminado"],
      ["Calibración", "12 recuentos, se notifica el 30\u00a0% de las infecciones, con ajuste de las infecciones iniciales"],
      ["Calibración", "casos notificados 6 días después de la infección (DE 2), sin retraso de las defunciones notificadas, cada 3 días, desde el día 14, sin intervalo"],
      ["Calibración", "definida"],
      ["Calibración", "eliminada"],
      ["Intervenciones definidas", "reducción de contactos (escuela), vacunación"],
      ["Intervenciones eliminadas", "reducción de contactos (trabajo), aislamiento"],
      ["Cobertura de protección al nacer contra el tétanos (PAB)", "85\u00a0%"],
      ["Zona eliminada", "Sí"],
      ["Zona eliminada", "No"],
      ["Calibración", "12 recuentos de casos, 12 recuentos de defunciones, defunciones 10 días después del período infeccioso"],
      ["Calibración", "12 recuentos de defunciones, defunciones 10 días después del período infeccioso (DE 3)"],
    ],
    fr: [
      ["Couverture vaccinale\u00a0: rougeole, première dose (MCV1)", "89\u00a0%"],
      ["Taux de transmission (ajustement\u00a0: taux d'attaque)", "0.031"],
      ["Réponse comportementale (ajustement\u00a0: jour du pic)", "40\u00a0%"],
      ["Période de contagiosité (littérature)", "8\u00a0jours"],
      ["R₀ (source web)", "3"],
      ["Ajustement", "pic d'infectés de 5,000\u00a0personnes (500\u00a0agents)"],
      ["Ajustement", "taux d'attaque de 30\u00a0%"],
      ["Ajustement", "supprimé"],
      ["Calibration", "12\u00a0décomptes, 30\u00a0% des infections sont déclarées, avec ajustement des infections initiales"],
      ["Calibration", "cas déclarés 6\u00a0jours après l'infection (écart-type 2), aucun délai des décès déclarés, tous les 3\u00a0jours, à partir du jour 14, sans intervalle"],
      ["Calibration", "définie"],
      ["Calibration", "supprimée"],
      ["Interventions définies", "réduction des contacts (école), vaccination"],
      ["Interventions supprimées", "réduction des contacts (travail), isolement"],
      ["Couverture de la protection à la naissance contre le tétanos (PAB)", "85\u00a0%"],
      ["Zone supprimée", "Oui"],
      ["Zone supprimée", "Non"],
      ["Calibration", "12\u00a0décomptes de cas, 12\u00a0décomptes de décès, décès 10\u00a0jours après la période de contagiosité"],
      ["Calibration", "12\u00a0décomptes de décès, décès 10\u00a0jours après la période de contagiosité (écart-type 3)"],
    ],
    zh: [
      ["含麻疹成分疫苗第一剂（MCV1）接种率", "89%"],
      ["按罹患率拟合的传播率", "0.031"],
      ["按高峰日拟合的行为反应", "40%"],
      ["传染期（文献）", "8 天"],
      ["R₀（网络来源）", "3"],
      ["拟合", "高峰感染人数 5,000 人（模拟中 500 个个体）"],
      ["拟合", "罹患率 30%"],
      ["拟合", "已清除"],
      ["校准", "12 个计数，30% 的感染得到报告，拟合初始感染"],
      ["校准", "病例在感染后 6 天报告（标准差 2），死亡无延迟，每 3 天，从第 14 天起，不计算区间"],
      ["校准", "已设定"],
      ["校准", "已清除"],
      ["设定的干预措施", "减少接触（学校）、疫苗接种"],
      ["移除的干预措施", "减少接触（工作场所）、隔离"],
      ["破伤风出生时保护率（PAB）", "85%"],
      ["地区已移除", "是"],
      ["地区已移除", "否"],
      ["校准", "12 个病例计数，12 个死亡计数，传染期结束后 10 天死亡"],
      ["校准", "12 个死亡计数，传染期结束后 10 天死亡（标准差 3）"],
    ],
  };

  it.each(["en", ...OTHERS] as const)("in %s, writes a vaccine, a fitted lever, a chosen value, a fit, a calibration, interventions and a flag word for word", (locale) => {
    const t = locale === "en" ? en : catalogueFor(locale);
    expect(KINDS.map(([key, value]) => describeField(t, key, value)).map(({ label, value }) => [label, value])).toEqual(WRITTEN[locale]);
  });

  it.each(["en", ...OTHERS] as const)("in %s, shows a field and a source it does not know by their own names, the field's in words", (locale) => {
    const t = locale === "en" ? en : catalogueFor(locale);
    expect(describeField(t, "some_new_thing", true)).toEqual({ label: "Some new thing", value: "True" });
    expect(describeField(t, "constructor", 2)).toEqual({ label: "Constructor", value: "2" });
    expect(describeField(t, "xyz_coverage", 50)).toEqual({ label: "Xyz coverage", value: "50" });
    expect(describeField(t, "rel_sus_fitted_to_new_target", 2).label).toBe(t.data.fittedTo("Rel sus", "new target"));
    expect(describeField(t, "interventions", [{ type: "new_measure", layer: "market" }]).value).toBe(locale === "zh" ? "new measure（market）" : "new measure (market)");
    expect(describeField(t, "network_type", "small_world").value).toBe("small-world");
    expect(sourceLabel(t, "new_source")).toBe("new_source");
  });
});
