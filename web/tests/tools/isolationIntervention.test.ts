import { describe, expect, it } from "vitest";
import { InterventionSchema, validateParams } from "@/lib/sim/params";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { interventionLines } from "@/lib/client/format";
import { interventionSpans } from "@/lib/client/spans";
import { makeDeps } from "./helpers";
import { en } from "@/lib/i18n/catalogue/en";

const run = (deps: ReturnType<typeof makeDeps>, input: Record<string, unknown>) => configureSimulation(input as never, deps);

/**
 * An isolation intervention (retest of 2026-12-11: isolation beside a treatment became weekly tests of everyone): a share of cases
 * who pass on less or nothing until they recover, and are not cured (Starsim's ss.treat with a treatment held while infectious).
 */
describe("isolation of a share of cases", () => {
  it("parses with its defaults, takes its aliases and needs a coverage", () => {
    expect(InterventionSchema.parse({ type: "case_isolation", coverage: 0.4 })).toMatchObject({ type: "isolation", coverage: 0.4, delay_days: 0, efficacy: 1, symptomatic_only: false });
    expect(InterventionSchema.parse({ type: "isolate", coverage: 0.4 }).type).toBe("isolation");
    expect(InterventionSchema.safeParse({ type: "isolation" }).success).toBe(false);
  });

  it("is set through configure_simulation, summarised in one line, and needs agents only with a delay", async () => {
    const deps = makeDeps({});
    const out = JSON.parse((await run(deps, { interventions: [{ type: "isolation", coverage: 0.4 }] })).content);
    expect(out.config.interventions).toEqual(["isolation"]);
    expect(out.applied.treatment_delay_days).toBeUndefined();          // no delay is assumed for it, as one is for a treatment
    expect(interventionLines(en, deps.scenario.params!)).toEqual(["Isolation: 40% of cases, from when they become infectious, they pass on nothing while isolated"]);
    expect(out.solver.required).toBe(false);
    const delayed = JSON.parse((await run(deps, { interventions: [{ type: "isolation", coverage: 0.5, delay_days: 2, efficacy: 0.8, symptomatic_only: true, start_day: 10, end_day: 100 }] })).content);
    expect(interventionLines(en, deps.scenario.params!)).toEqual(["Isolation: 50% of cases, from 2 days after becoming infectious, cuts what they pass on by 80%, symptomatic only, days 10–100"]);
    expect(delayed.solver.required).toBe(true);
    expect(delayed.solver.reasons.map((r: { code: string }) => r.code)).toContain("isolation_delay");
    expect(interventionSpans(en, deps.scenario.params!, 180)).toEqual([{ start: 10, end: 100, label: "isolation, days 10 to 100" }]);
    await run(deps, { remove_interventions: ["isolation"] });
    expect(deps.scenario.params!.interventions).toEqual([]);
  });

  it("stands beside a treatment, and each keeps its own share", async () => {
    const deps = makeDeps({});
    const out = JSON.parse((await run(deps, { interventions: [{ type: "treatment", coverage: 0.5, delay_days: 0 }, { type: "isolation", coverage: 0.4 }] })).content);
    expect(out.config.interventions).toEqual(["treatment", "isolation"]);
    expect(deps.scenario.params!.interventions.map((i) => [i.type, i.coverage])).toEqual([["treatment", 0.5], ["isolation", 0.4]]);
    expect(out.solver.required).toBe(false);
    await run(deps, { interventions: [{ type: "isolation", coverage: 0.6 }] });                   // replaces the isolation, keeps the treatment
    expect(deps.scenario.params!.interventions.map((i) => [i.type, i.coverage])).toEqual([["treatment", 0.5], ["isolation", 0.6]]);
  });

  it("warns when it starts after most people have recovered", async () => {
    const deps = makeDeps({});
    const out = JSON.parse((await run(deps, { dur_inf_days: 5, interventions: [{ type: "isolation", coverage: 0.4, delay_days: 6 }] })).content);
    expect(JSON.stringify(out.warnings)).toMatch(/The isolation starts 6 days after a person becomes infectious/);
  });

  it("a library disease does not take it, and a calibration does not take its delay", () => {
    const r = validateParams({ schema_version: 2, disease: { library: "covid", r0_target: 3 }, interventions: [{ type: "isolation", coverage: 0.2 }] });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/does not take isolation/);
    const fitted = (delay: number) => validateParams({ schema_version: 2, run: { sim_dur_years: 0.5, calibration: { cases: [5, 9, 20, 44, 80, 130, 160, 140] } }, interventions: [{ type: "isolation", coverage: 0.2, delay_days: delay }] });
    expect(fitted(0).ok).toBe(true);
    expect(JSON.stringify(fitted(2))).toMatch(/cannot delay an isolation/);
  });
});
