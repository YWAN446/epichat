import { describe, expect, it } from "vitest";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { makeDeps } from "./helpers";

/** Run audit, 2026-12-07 (starsim issue 1651): a compartmental model runs a fixed period as whole days, which changes R0. */
describe("a fixed period of part days", () => {
  const fixed = { "disease.dur_inf.mean_days": 1.5, "disease.dur_inf.dist": "constant" };
  it("is refused for a compartmental run, with the ways out", async () => {
    const deps = makeDeps({});
    await configureSimulation({ disease: "influenza", model: "sir", r0: 2 } as never, deps);
    const out = await configureSimulation({ advanced: fixed } as never, deps);
    expect(out.content).toMatch(/CONFIG ERROR: disease\.dur_inf is a fixed period of 1\.5 days, which a compartmental model runs as 1 day, changing R0 by a factor of 0\.67\. Use a whole number of days, give the period a spread/);
    expect(deps.scenario.params!.disease.dur_inf.dist).not.toBe("constant");
  });
  it("is taken with whole days, and as agents", async () => {
    const whole = makeDeps({});
    await configureSimulation({ disease: "influenza", model: "sir", r0: 2 } as never, whole);
    expect((await configureSimulation({ advanced: { ...fixed, "disease.dur_inf.mean_days": 2 } } as never, whole)).isError).toBeFalsy();
    const agents = makeDeps({});
    await configureSimulation({ disease: "influenza", model: "sir", r0: 2 } as never, agents);
    expect((await configureSimulation({ solver: "abm", advanced: fixed } as never, agents)).isError).toBeFalsy();
    expect(agents.scenario.params!.disease.dur_inf).toMatchObject({ mean_days: 1.5, dist: "constant" });
  });
});
