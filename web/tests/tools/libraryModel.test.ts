import { describe, expect, it } from "vitest";

import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { seriesFor, viewsFor } from "@/lib/client/chart";
import { configurationRows, scenarioRows } from "@/lib/client/format";
import { parameterGroups, parameterTable } from "@/lib/client/parameters";
import { en } from "@/lib/i18n/catalogue/en";
import { scenarioTitle } from "@/lib/report/compose";
import { CHART_VIEWS } from "@/lib/enums";
import { headline } from "@/lib/sim/headline";
import { libraryFor, libraryModel } from "@/lib/sim/library";
import { approxR0, r0IsApproximate, validateParams, withR0 } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { describeParameters } from "@/lib/tools/describeParameters";
import { fetchDemographics } from "@/lib/tools/fetchDemographics";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { makeDeps } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const COVID = { schema_version: 2, disease: { library: "covid", r0_target: 2.5 } };

describe("Starsim's library model for COVID-19 (the trial of 2026-12-05)", () => {
  it("is described from the Starsim class: its values, by age, and its source", () => {
    const model = libraryModel("covid")!;
    expect(libraryFor("covid19")?.key).toBe("covid");
    expect(libraryFor("measles")).toBeNull();
    expect(model.age_groups).toHaveLength(6);
    expect(model.citation).toContain("10.1016/j.mbs.2021.108648");
    const severe = model.parameters.find((p) => p.name === "p_sev")!;
    expect(severe.by_age && severe.values.length).toBe(6);
    expect(severe.values[5]).toBeGreaterThan(20 * severe.values[0]);          // severity rises steeply with age
    expect(model.parameters.map((p) => p.name)).not.toContain("beta");        // the rate is set from the target R0
  });

  it("validates like the Python schema: a target R0, and only what the library model takes", () => {
    const ok = validateParams(COVID);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(approxR0(ok.params)).toBe(2.5);
    expect(r0IsApproximate(ok.params)).toBe(false);
    expect(withR0(ok.params, 4).disease.r0_target).toBe(4);
    const refused = (body: Record<string, unknown>) => { const r = validateParams(body); return r.ok ? "" : r.error; };
    expect(refused({ schema_version: 2, disease: { library: "covid" } })).toContain("r0_target is required");
    expect(refused({ schema_version: 2, disease: { r0_target: 2 } })).toContain("only for a library disease");
    expect(refused({ ...COVID, network: { network_type: "hybrid" } })).toContain("random network");
    expect(refused({ ...COVID, interventions: [{ type: "treatment", efficacy: 0.5, start_day: 0 }] })).toContain("does not take treatment");
    expect(validateParams({ ...COVID, interventions: [{ type: "transmission_reduction", scale: 0.3, start_day: 10 }] }).ok).toBe(true);
  });

  it("is offered by lookup_disease for COVID-19 only, and explained in the prompt", async () => {
    const covid = JSON.parse((await lookupDisease({ disease_name: "covid" }, makeDeps())).content);
    expect(covid.library_model).toMatchObject({ key: "covid" });
    expect(covid.library_model.adds.join(" ")).toContain("hospital");
    expect(covid.library_model.limits.join(" ")).toContain("treatment");
    expect(JSON.parse((await lookupDisease({ disease_name: "measles" }, makeDeps())).content).library_model).toBeUndefined();
    expect(SYSTEM_PROMPT).toContain("## Starsim's library model (COVID-19)");
    expect(SYSTEM_PROMPT).toContain("Do not switch on your own");
    expect(SYSTEM_PROMPT).toContain("use the database's R0 from lookup_disease");   // the owner's decision, 2026-12-05: our data first
  });

  it("is set by configure_simulation on the user's choice, with the R0, and keeps its own values", async () => {
    const deps = makeDeps();
    const first = JSON.parse((await run(deps, { disease: "covid19", library: "covid", r0: 2.8, n_agents: 10000 })).content);
    expect(first.applied).toMatchObject({ library: "covid", r0: 2.8 });
    expect(first.applied.default_model).toBeUndefined();                      // the default SEIAR model is not applied on top
    expect(first.approx_r0).toBe(2.8);
    expect(deps.scenario.params?.disease).toMatchObject({ library: "covid", r0_target: 2.8 });
    const changed = JSON.parse((await run(deps, { r0: 3.5 })).content);
    expect(changed.approx_r0).toBe(3.5);
    expect(deps.scenario.params?.disease.r0_target).toBe(3.5);
    const treated = await run(deps, { interventions: [{ type: "treatment", efficacy: 0.5, start_day: 0 }] });
    expect(treated.content).toContain("does not take treatment");
    expect(deps.scenario.params?.interventions).toEqual([]);
  });

  it("needs its disease and an R0, and gives the R0 back to the standard model on leaving", async () => {
    const wrong = await run(makeDeps(), { disease: "measles", library: "covid", r0: 15 });
    expect(wrong.content).toContain("is for covid19");
    const noR0 = await run(makeDeps(), { disease: "covid19", library: "covid" });
    expect(noR0.content).toContain("needs an R0");
    const deps = makeDeps();
    await run(deps, { disease: "covid19", library: "covid", r0: 2.8 });
    const refused = await run(deps, { library: "none" });
    expect(refused.content).toContain("needs the disease's values from lookup_disease");   // not generic ones (review)
    const partly = await run(deps, { library: "none", dur_inf_days: 8 });
    expect(partly.content).toContain("default model is seiar");               // and what its default model needs
    expect(deps.scenario.params?.disease.library).toBe("covid");
    const back = JSON.parse((await run(deps, { library: "none", dur_inf_days: 8, p_death: 0.01, dur_exp_days: 5, p_asymp: 0.3 })).content);
    expect(back.applied).toMatchObject({ library: null, model: "seiar" });
    expect(back.approx_r0).toBe(2.8);
    expect(deps.scenario.params?.disease).toMatchObject({ library: null, r0_target: null, model: "seiar", p_death: 0.01 });
    expect(deps.scenario.params?.disease.dur_inf.mean_days).toBe(8);
  });

  it("shows its own values in the Parameters section and its hospital numbers after a run", () => {
    const ok = validateParams(COVID);
    if (!ok.ok) throw new Error(ok.error);
    const rows = parameterGroups(en, ok.params).find((g) => g.id === "disease")!.rows;
    const labels = rows.map((r) => r.label);
    expect(rows.find((r) => r.label === "Model")?.value).toBe("COVID-19 (Starsim library)");
    expect(labels).toContain("Fraction of symptomatic cases that become severe");
    expect(labels).not.toContain("Infectious period");
    expect(labels).not.toContain("Transmission rate (β)");
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 8000, total_deaths: 30, n_agents: 10000, sim_days: 366, peak_hospital: 80, peak_hospital_day: 70, peak_icu: 25, peak_icu_day: 76 };
    expect(headline(en, stats, 80).cells.map((c) => c.label)).toEqual(["Peak day", "Peak infected", "Attack rate", "Disease deaths", "Peak in hospital", "Peak in intensive care"]);
    expect(headline(en, { ...stats, peak_hospital: undefined }, 80).cells).toHaveLength(4);
    const series = { day: [0, 1], n_infectious: [1, 2], n_hospital: [0, 1], n_icu: [0, 0.5] };
    expect(viewsFor(series, CHART_VIEWS)).toContain("hospital");
    expect(viewsFor({ day: [0, 1], n_infectious: [1, 2] }, CHART_VIEWS)).not.toContain("hospital");
    expect(seriesFor(en, "hospital", series).map((l) => l.label)).toEqual(["In hospital", "In intensive care"]);
  });
  it("refuses what it would not use, and the paths that would go around the library field (review)", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "covid19", library: "covid", r0: 2.8 });
    for (const [input, named] of [
      [{ model: "seir", dur_exp_days: 4 }, "model, dur_exp_days"], [{ p_death: 0.02 }, "p_death"],
      [{ advanced: { "disease.rel_sus_age.children": 0.5 } }, 'advanced["disease.rel_sus_age.children"]'],
      [{ use_reference: { parameter: "fatality_rate", index: 0 } }, "use_reference for fatality_rate"],
    ] as const) {
      const out = await run(deps, input);
      expect(out.content, named).toContain("keeps its own durations and severity");
      expect(out.content, named).toContain(named);
    }
    expect((await run(deps, { advanced: { "disease.seed.value": 0.001 } })).content).not.toContain("CONFIG ERROR");
    expect((await run(deps, { advanced: { "disease.library": null, "disease.r0_target": null } })).content).toContain("with the library field");
    const around = await run(makeDeps(), { disease: "measles", r0: 15, dur_exp_days: 10, advanced: { "disease.library": "covid", "disease.r0_target": 3 } });
    expect(around.content).toContain("with the library field");
    expect(deps.scenario.params?.disease).toMatchObject({ library: "covid", r0_target: 2.8 });
  });

  it("takes its R0 from a chosen reference on a new scenario, and a vaccine by its own age groups only (review)", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "covid19", library: "covid", use_reference: { parameter: "r0", index: 1 } })).content);
    expect(out.applied.library).toBe("covid");
    expect(deps.scenario.params?.disease.r0_target).toBeGreaterThan(1);
    const off = await run(deps, { interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.8, efficacy: 0.9, start_day: 0, end_day: 30, age_min: 65 }] });
    expect(off.content).toContain("must be one of 0, 5, 15, 35, 60, 80, not 65");
    const on = await run(deps, { interventions: [{ type: "vaccine", kind: "campaign", coverage: 0.8, efficacy: 0.9, start_day: 0, end_day: 30, age_min: 60 }] });
    expect(on.content).not.toContain("CONFIG ERROR");
  });

  it("keeps the random network when a country is fetched, and returns to it when entered after a fetch (review)", async () => {
    const kenya = [
      { field: "age_distribution_pct", value: { "0-17": 38.6, "18-64": 57.6, "65+": 3.8 }, citation: "UN WPP", status: "ok" },
      { field: "total_population", value: 55_000_000, citation: "UN WPP", status: "ok" },
      { field: "birth_rate", value: 27.3, citation: "UN WPP", status: "ok" }, { field: "death_rate", value: 7.2, citation: "UN WPP", status: "ok" },
    ] as never;
    const deps = makeDeps({ unWpp: kenya });
    await run(deps, { disease: "covid19", library: "covid", r0: 2.8, country_iso3: "KEN" });
    const fetched = await fetchDemographics({ country_iso3: "KEN" }, deps);
    expect(fetched.content).not.toContain("ERROR");
    expect(deps.scenario.params?.network.network_type).toBe("random");
    expect(deps.scenario.params?.demographics.age_source).toBe("un_wpp");
    const later = makeDeps({ unWpp: kenya });
    await run(later, { disease: "covid19", r0: 3, dur_inf_days: 8, dur_exp_days: 5, p_asymp: 0.3, country_iso3: "KEN" });
    await fetchDemographics({ country_iso3: "KEN" }, later);
    expect(later.scenario.params?.network.network_type).toBe("age_structured");
    const entered = JSON.parse((await run(later, { library: "covid" })).content);
    expect(entered.applied).toMatchObject({ library: "covid", network_type: "random" });
    expect(later.scenario.params?.disease.r0_target).toBe(3);
  });

  it("is named, not the leftover standard model, in the scenario summary, the report and describe_parameters (review)", async () => {
    const deps = makeDeps();
    const out = JSON.parse((await run(deps, { disease: "covid19", library: "covid", r0: 2.8 })).content);
    expect(out.config.library).toBe("covid");
    expect(scenarioRows(en, out.config, "COVID-19").find((row) => row.id === "model")?.value).toBe("COVID-19 (Starsim library)");
    expect(configurationRows(en, out.config, 2.8, "COVID-19").map((row) => row.label)).not.toContain("Infectious period");
    expect(scenarioTitle(en, deps.scenario, "COVID-19")).toContain("Starsim library model");
    const table = parameterTable(en, [deps.scenario.params!]);
    expect(table.map((row) => row.label)).toContain("Fraction of critical cases who die");
    expect(table.map((row) => row.label)).not.toContain("Infectious period");
    const described = JSON.parse((await describeParameters({}, deps)).content);
    const paths = described.parameters.map((p: { path: string }) => p.path);
    expect(described.model).toBe("starsim library covid");
    expect(paths).toContain("disease.seed.value");
    expect(paths).toContain("disease.imports_per_day");            // imported cases go with any model (manual testing, 2026-12-15)
    const imports = await run(deps, { advanced: { "disease.imports_per_day": 2 } });
    expect(imports.content).not.toContain("ERROR");
    expect(deps.scenario.params?.disease.imports_per_day).toBe(2);
    // and the Parameters section shows them for a library disease too (review, 2026-12-15)
    expect(parameterTable(en, [deps.scenario.params!]).find((row) => row.label === "Imported cases")?.values).toEqual(["2 a day, from outside"]);
    expect(paths).not.toContain("disease.beta");
    expect(paths).not.toContain("disease.dur_inf.mean_days");
  });
});
