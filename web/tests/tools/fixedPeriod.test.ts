import { describe, expect, it } from "vitest";
import { configureSimulation } from "@/lib/tools/configureSimulation";
import { makeDeps } from "./helpers";

/** Starsim 4.0.0 runs a fixed period of part days as set in a compartmental model (its issue 1651), so it is no longer refused. */
describe("a fixed period of part days", () => {
  const fixed = { "disease.dur_inf.mean_days": 1.5, "disease.dur_inf.dist": "constant" };
  it("is taken for a compartmental run and for a run as agents", async () => {
    for (const solver of ["ode", "abm"] as const) {
      const deps = makeDeps({});
      await configureSimulation({ disease: "influenza", model: "sir", r0: 2 } as never, deps);
      const out = await configureSimulation({ solver, advanced: fixed } as never, deps);
      expect(out.isError).toBeFalsy();
      expect(deps.scenario.params!.disease.dur_inf).toMatchObject({ mean_days: 1.5, dist: "constant" });
      expect(deps.scenario.params!.run.solver).toBe(solver);
    }
  });
});
