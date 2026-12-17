import { describe, expect, it } from "vitest";
import { InterventionSchema, validateParams } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { interventionLines } from "@/lib/client/format";
import { makeDeps } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);

/** A testing intervention (the owner, 2026-12-07): a share of everyone tested in rounds, the positives treated (Starsim's ss.screen). */
describe("testing with treatment of the positives", () => {
  it("parses with its defaults, takes its aliases and needs a coverage", () => {
    expect(InterventionSchema.parse({ type: "screening", coverage: 0.2 })).toMatchObject({ type: "testing", every_days: 7, sensitivity: 1, specificity: 1, efficacy: 1 });
    expect(InterventionSchema.safeParse({ type: "testing" }).success).toBe(false);
    expect(InterventionSchema.safeParse({ type: "testing", coverage: 0.2, every_days: 0 }).success).toBe(false);
  });

  it("is set through configure_simulation, summarised in one line, and does not need agents", async () => {
    const deps = makeDeps({});
    const out = JSON.parse((await run(deps, { interventions: [{ type: "testing", coverage: 0.2, every_days: 3, sensitivity: 0.9, specificity: 0.98, efficacy: 0.8, start_day: 10, end_day: 100 }] })).content);
    expect(out.config.interventions).toEqual(["testing"]);
    expect(interventionLines(en, deps.scenario.params!)).toEqual(["Testing: 20% of people every 3 days, positives treated (efficacy 80%), sensitivity 90%, specificity 98%, days 10–100"]);
    expect(out.solver.required).toBe(false);
    await run(deps, { interventions: [{ type: "testing", coverage: 0.1 }] });
    expect(interventionLines(en, deps.scenario.params!)).toEqual(["Testing: 10% of people every 7 days, positives treated"]);
    await run(deps, { remove_interventions: ["testing"] });
    expect(deps.scenario.params!.interventions).toEqual([]);
  });

  it("a library disease does not take it", () => {
    const r = validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 3 }, interventions: [{ type: "testing", coverage: 0.2 }] });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/does not take testing/);
  });
});
