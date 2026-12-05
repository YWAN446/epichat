import { describe, expect, it } from "vitest";

import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { seriesFor, viewsFor } from "@/lib/client/chart";
import { parameterGroups } from "@/lib/client/parameters";
import { CHART_VIEWS } from "@/lib/enums";
import { headline } from "@/lib/sim/headline";
import { libraryFor, libraryModel } from "@/lib/sim/library";
import { approxR0, r0IsApproximate, validateParams, withR0 } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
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
    expect(refused.content).toContain("default model is seiar");              // the standard model needs its values in the same call
    expect(deps.scenario.params?.disease.library).toBe("covid");
    const back = JSON.parse((await run(deps, { library: "none", dur_exp_days: 5, p_asymp: 0.3 })).content);
    expect(back.applied).toMatchObject({ library: null, model: "seiar" });
    expect(back.approx_r0).toBe(2.8);
    expect(deps.scenario.params?.disease).toMatchObject({ library: null, r0_target: null, model: "seiar" });
  });

  it("shows its own values in the Parameters section and its hospital numbers after a run", () => {
    const ok = validateParams(COVID);
    if (!ok.ok) throw new Error(ok.error);
    const rows = parameterGroups(ok.params).find((g) => g.id === "disease")!.rows;
    const labels = rows.map((r) => r.label);
    expect(rows.find((r) => r.label === "Model")?.value).toBe("COVID-19 (Starsim library)");
    expect(labels).toContain("Fraction of symptomatic cases that become severe");
    expect(labels).not.toContain("Infectious period");
    expect(labels).not.toContain("Transmission rate (β)");
    const stats = { peak_infections: 900, peak_day: 60, total_infected: 8000, total_deaths: 30, n_agents: 10000, sim_days: 366, peak_hospital: 80, peak_hospital_day: 70, peak_icu: 25, peak_icu_day: 76 };
    expect(headline(stats, 80).cells.map((c) => c.label)).toEqual(["Peak day", "Peak infections", "Attack rate", "Disease deaths", "Peak in hospital", "Peak in intensive care"]);
    expect(headline({ ...stats, peak_hospital: undefined }, 80).cells).toHaveLength(4);
    const series = { day: [0, 1], n_infectious: [1, 2], n_hospital: [0, 1], n_icu: [0, 0.5] };
    expect(viewsFor(series, CHART_VIEWS)).toContain("hospital");
    expect(viewsFor({ day: [0, 1], n_infectious: [1, 2] }, CHART_VIEWS)).not.toContain("hospital");
    expect(seriesFor("hospital", series).map((l) => l.label)).toEqual(["In hospital", "In intensive care"]);
  });
});
