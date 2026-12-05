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
    expect(library).toEqual(["covid19", "ebola", "influenza", "measles", "pertussis", "polio", "rsv"]);
  });

  it("is what lookup_disease reports, and what the prompt tells the assistant to use", async () => {
    const out = await lookupDisease({ disease_name: "whooping cough" }, makeDeps());
    expect(JSON.parse(out.content).default_model).toMatchObject({ model: "seirs", follows_starsim_library: true, needs: ["incubation_days", "immunity_duration"] });
    expect((out.payload as { default_model?: { model: string } }).default_model?.model).toBe("seirs");
    expect(SYSTEM_PROMPT).toContain("lookup_disease returns default_model");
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
    const covid = await run(makeDeps(), { disease: "covid19", r0: 3, dur_exp_days: 5 });
    expect(covid.isError, covid.content).toBeFalsy();                  // the asymptomatic share has a default of its own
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

  it("follows the disease when the scenario is given another database disease", async () => {
    const deps = makeDeps();
    await run(deps, { disease: "measles", dur_exp_days: 12 });
    const out = await run(deps, { disease: "influenza", dur_exp_days: 2, dur_immune_days: 1825 });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("seirs");
    expect(JSON.parse(out.content).applied.default_model.model).toBe("seirs");
  });

  it("leaves a disease outside the database on the model the call names, or sir", async () => {
    const deps = makeDeps();
    const out = await run(deps, { disease: "Zika", r0: 3, dur_inf_days: 6 });
    expect(out.isError, out.content).toBeFalsy();
    expect(deps.scenario.params!.disease.model).toBe("sir");
    expect(JSON.parse(out.content).applied).not.toHaveProperty("default_model");
  });
});
