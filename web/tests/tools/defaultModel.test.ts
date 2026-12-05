import { describe, expect, it } from "vitest";

import db from "@/data/disease_db.json";
import { SYSTEM_PROMPT } from "@/lib/chat/prompt";
import { knownDiseases, lookup } from "@/lib/disease/db";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { lookupDisease } from "@/lib/tools/lookupDisease";
import { makeDeps } from "./helpers";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const NEEDS: Record<string, string[]> = { sir: [], sis: [], seir: ["incubation_days"], sirs: ["immunity_duration"], seirs: ["incubation_days", "immunity_duration"], seiar: ["incubation_days", "asymptomatic_fraction"] };

describe("a disease's default model (2026-12-05)", () => {
  it("gives every database disease a model, a reason and what the model needs", () => {
    for (const key of knownDiseases()) {
      const d = lookup(key)!.default_model!;
      expect(d, key).toBeDefined();
      expect(NEEDS[d.model], key).toEqual(d.needs);
      expect(d.reason.length, key).toBeGreaterThan(30);
    }
    const models = Object.fromEntries(Object.entries(db.diseases).map(([key, entry]) => [key, (entry as { default_model: { model: string } }).default_model.model]));
    // the owner's decisions of 2026-12-05
    expect(models).toEqual({
      measles: "seir", covid19: "seiar", mumps: "seir", rubella: "seir", varicella: "seir", pertussis: "seirs", influenza: "seirs", meningococcal: "seirs",
      hepatitis_a: "seir", ebola: "seir", dengue: "seir", rsv: "seirs", cholera: "seir", polio: "seir", tuberculosis: "seir", mpox: "seir",
    });
    // what follows Starsim's library, and what is EpiChat's own choice
    const library = knownDiseases().filter((key) => lookup(key)!.default_model!.follows_starsim_library).sort();
    expect(library).toEqual(["ebola", "influenza", "measles", "pertussis", "polio", "rsv"]);
  });

  it("is what lookup_disease reports, and what the prompt tells the assistant to use", async () => {
    const out = await lookupDisease({ disease_name: "whooping cough" }, makeDeps());
    expect(JSON.parse(out.content).default_model).toMatchObject({ model: "seirs", follows_starsim_library: true, needs: ["incubation_days", "immunity_duration"] });
    expect((out.payload as { default_model?: { model: string } }).default_model?.model).toBe("seirs");
    expect(SYSTEM_PROMPT).toContain("lookup_disease returns default_model");
    expect(SYSTEM_PROMPT).toContain("configure_simulation applies a database disease's default_model itself");
  });

  it("is the model of a new scenario when the call names none", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", r0: 15, dur_inf_days: 8, dur_exp_days: 12 });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("seir");
    const applied = JSON.parse(out.content).applied;
    expect(applied.model).toBe("seir");
    expect(applied.default_model).toMatchObject({ model: "seir", follows_starsim_library: true });
    expect(applied.default_model.reason).toContain("latent");
  });

  it("gives way to a model the call names, under either field", async () => {
    for (const field of ["model", "disease_type"]) {
      const deps = makeDeps();
      const out = await run(deps, { disease: "measles", [field]: "sir" });
      expect(deps.scenario.params!.disease.model).toBe("sir");
      expect(JSON.parse(out.content).applied).not.toHaveProperty("default_model");
    }
  });

  it("says whose model it is and what to pass when a value it needs is missing, and writes nothing", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "pertussis", r0: 14 });
    expect(out.isError).toBe(true);
    expect(out.content).toContain("Pertussis's default model is seirs");
    expect(out.content).toContain("dur_exp_days and dur_immune_days");
    expect(deps.scenario.params).toBeNull();
    expect(deps.scenario.disease).toBeNull();
    // only what is missing is asked for, and a share that has a generic default is asked for too
    const half = await run(makeDeps(), { disease: "pertussis", dur_exp_days: 8 });
    expect(half.content).toContain("which needs immunity_duration from lookup_disease: pass dur_immune_days in");
    const covid = await run(makeDeps(), { disease: "covid19", r0: 3, dur_exp_days: 5 });
    expect(covid.content).toContain("COVID-19's default model is seiar, which needs asymptomatic_fraction");
    const whole = makeDeps();
    expect((await run(whole, { disease: "covid19", r0: 3, dur_exp_days: 5, p_asymp: 0.35 })).isError).toBeFalsy();
    expect(whole.scenario.params!.disease).toMatchObject({ model: "seiar", p_asymp: 0.35 });
    // another problem in the call is reported as itself
    const other = await run(makeDeps(), { disease: "measles", dur_exp_days: 12, n_agents: -5 });
    expect(other.content).toContain("n_agents");
    expect(other.content).not.toContain("default model");
  });

  it("takes a needed value from a chosen reference or the advanced patch as well", async () => {
    const byReference = makeDeps();
    const out = await run(byReference, { disease: "measles", use_reference: { parameter: "incubation_days", index: 1 } });
    expect(out.isError, out.content).toBeFalsy();
    expect(byReference.scenario.params!.disease.model).toBe("seir");
    const byPatch = makeDeps();
    const patched = await run(byPatch, { disease: "covid19", dur_exp_days: 5, advanced: { "disease.p_asymp": 0.35 } });
    expect(patched.isError, patched.content).toBeFalsy();
    expect(byPatch.scenario.params!.disease.p_asymp).toBe(0.35);
  });

  it("treats a model set through the advanced patch as named", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "measles", advanced: { "disease.model": "sir" } });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("sir");
    expect(JSON.parse(out.content).applied).not.toHaveProperty("default_model");
  });

  it("does not touch the model of a scenario that keeps its disease", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", model: "sir" });
    const out = await run(deps, { disease: "measles", r0: 14 });
    expect(deps.scenario.params!.disease.model).toBe("sir");
    expect(JSON.parse(out.content).applied).not.toHaveProperty("model");
    await run(deps, { r0: 13 });
    expect(deps.scenario.params!.disease.model).toBe("sir");
  });

  it("follows the disease when the scenario was on the earlier disease's default, asking for the new disease's values", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", dur_exp_days: 12 });
    const kept = await run(deps, { disease: "influenza", dur_immune_days: 1825 });
    expect(kept.content).toContain("pass dur_exp_days in the same call");      // measles's latent period is not influenza's
    expect(deps.scenario.disease).toBe("measles");
    const out = await run(deps, { disease: "influenza", dur_exp_days: 2, dur_immune_days: 1825 });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("seirs");
    expect(JSON.parse(out.content).applied.default_model.model).toBe("seirs");
  });

  it("keeps a model the user chose when the disease changes, and the model of a scenario that had no disease", async () => {
    const chosen = makeDeps();
    await run(chosen, { disease: "measles", model: "sir" });
    const out = await run(chosen, { disease: "influenza", r0: 1.3 });
    expect(out.isError, out.content).toBeFalsy();
    expect(chosen.scenario.params!.disease.model).toBe("sir");
    const unnamed = makeDeps();
    await run(unnamed, { model: "sis", r0: 2 });
    const named = await run(unnamed, { disease: "measles" });
    expect(named.isError, named.content).toBeFalsy();
    expect(unnamed.scenario.params!.disease.model).toBe("sis");
    expect(unnamed.scenario.disease).toBe("measles");
  });

  it("leaves a disease outside the database on the model the call names, or sir", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "Zika", r0: 3, dur_inf_days: 6 });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("sir");
    expect(JSON.parse(out.content).applied).not.toHaveProperty("default_model");
  });
});
