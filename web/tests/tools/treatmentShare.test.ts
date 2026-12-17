import { describe, expect, it } from "vitest";
import { assumedTreatmentDelay } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { interventionLines } from "@/lib/client/format";
import { makeDeps } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);
const treatment = (deps: ReturnType<typeof makeDeps>) => deps.scenario.params?.interventions.find((i) => i.type === "treatment");

/** A treatment's coverage is the share of cases treated, each once, delay_days after becoming infectious (the owner, 2026-12-07;
 * Starsim's event-triggered ss.treat). Before, it was a chance a day, so 50% treated nearly every case within days. */
describe("treatment as a share of cases", () => {
  it("a treatment with no delay given takes the assumed one, and the result says so", async () => {
    const deps = makeDeps({});
    const out = JSON.parse((await run(deps, { interventions: [{ type: "treatment", coverage: 0.5 }] })).content);
    expect(treatment(deps)).toMatchObject({ coverage: 0.5, delay_days: 2 });
    expect(out.applied.treatment_delay_days).toEqual({ days: 2, assumed: true });
    expect(interventionLines(en, deps.scenario.params!)).toEqual(["Treatment: 50% of cases, no capacity limit, from 2 days after becoming infectious"]);
    // a delay the user gives is kept, 0 included, and is not reported as assumed
    const given = JSON.parse((await run(deps, { interventions: [{ type: "treatment", coverage: 0.5, delay_days: 0 }] })).content);
    expect(treatment(deps)?.delay_days).toBe(0);
    expect(given.applied.treatment_delay_days).toBeUndefined();
  });

  it("the capacity shortcut adds a treatment at the assumed delay, and keeps an existing treatment's fields", async () => {
    const fresh = makeDeps({});
    const out = JSON.parse((await run(fresh, { treatment_capacity: 40 })).content);
    expect(treatment(fresh)).toMatchObject({ coverage: 1, delay_days: 2, capacity: 40 });
    expect(out.applied.treatment_delay_days).toEqual({ days: 2, assumed: true });
    const deps = makeDeps({});
    await run(deps, { interventions: [{ type: "treatment", coverage: 0.6, delay_days: 5, efficacy: 0.8 }] });
    await run(deps, { treatment_capacity: 40 });
    expect(treatment(deps)).toMatchObject({ coverage: 0.6, delay_days: 5, efficacy: 0.8, capacity: 40 });
  });

  it("a replacing entry keeps the earlier delay; the assumed delay is shorter for a short illness, and a late one is warned about (review)", async () => {
    const deps = makeDeps({});
    await run(deps, { interventions: [{ type: "treatment", coverage: 0.6, delay_days: 5 }] });
    const again = JSON.parse((await run(deps, { interventions: [{ type: "treatment", coverage: 0.7 }] })).content);
    expect(treatment(deps)).toMatchObject({ coverage: 0.7, delay_days: 5 });
    expect(again.applied.treatment_delay_days).toBeUndefined();
    // the shortcut and an entry in one call: the entry's delay stands, the capacity is kept, and nothing is reported as assumed
    const both = makeDeps({});
    const out = JSON.parse((await run(both, { treatment_capacity: 40, interventions: [{ type: "treatment", coverage: 0.5, delay_days: 5 }] })).content);
    expect(treatment(both)).toMatchObject({ coverage: 0.5, delay_days: 5, capacity: 40 });
    expect(out.applied.treatment_delay_days).toBeUndefined();
    expect([assumedTreatmentDelay(10), assumedTreatmentDelay(5), assumedTreatmentDelay(4), assumedTreatmentDelay(3), assumedTreatmentDelay(2)]).toEqual([2, 2, 1, 1, 0]);
    const short = makeDeps({});
    const quick = JSON.parse((await run(short, { dur_inf_days: 2, interventions: [{ type: "treatment", coverage: 0.5 }] })).content);
    expect(treatment(short)?.delay_days).toBe(0);
    expect(quick.warnings.join(" ")).not.toMatch(/recover first/);
    const late = JSON.parse((await run(short, { interventions: [{ type: "treatment", coverage: 0.5, delay_days: 3 }] })).content);
    expect(late.warnings.join(" ")).toMatch(/most people recover first/);
  });
});
