import { describe, expect, it } from "vitest";
import { calibrateBeta, immuneAtStart, rStart, validateParams, type SimParams } from "@/lib/sim/params";
import { escapeRoot, recommendSolver } from "@/lib/sim/solver";

const at = (body: Record<string, unknown>, r0?: number): SimParams => {
  const r = validateParams({ schema_version: 2, ...body });
  if (!r.ok) throw new Error(r.error);
  return r0 === undefined ? r.params : { ...r.params, disease: { ...r.params.disease, beta: calibrateBeta(r.params, r0) } };
};
const codes = (p: SimParams) => recommendSolver(p).reasons.map((r) => r.code);

describe("the run-mode rule after the run audit (2026-12-07; tests/test_run_checks.py has the Python side)", () => {
  it("takes R at the start from the next-generation matrix when immunity differs by age", () => {
    const p = at({ network: { network_type: "age_structured" }, disease: { past_infection_frac: 0.8, past_infection_min_age: 18 } }, 2);
    expect(2 * (1 - immuneAtStart(p))).toBeCloseTo(0.864, 2);
    expect(rStart(p)).toBeCloseTo(1.316, 2);                  // Starsim's Rt() on day 0
    expect(rStart(at({ network: { network_type: "age_structured" }, disease: { past_infection_frac: 0.8 } }, 2))).toBeCloseTo(0.4, 6);
    const mixed = at({ disease: { past_infection_frac: 0.8, past_infection_min_age: 18 } }, 2);
    expect(rStart(mixed)).toBeCloseTo(2 * (1 - immuneAtStart(mixed)), 9);
  });
  it("makes an early die-out likelier with a widely varying infectious period", () => {
    expect(escapeRoot(2.5)).toBeCloseTo(0.107, 3);
    expect(escapeRoot(2.5, { mean_days: 7, sd_days: 7, dist: "gamma" })).toBeCloseTo(0.4, 3);
    expect(escapeRoot(2.5, { mean_days: 7, sd_days: 7, dist: "lognormal" })).toBeCloseTo(0.33, 2);          // simulated 34%: not the gamma of the same spread
    const three = at({ disease: { dur_inf: { mean_days: 7, sd_days: 7, dist: "gamma" }, seed: { mode: "count", value: 3 } } }, 2.5);
    expect(codes(three)).toContain("early_dieout");
    expect(codes(at({ disease: { dur_inf: { mean_days: 7, sd_days: null, dist: "constant" }, seed: { mode: "count", value: 3 } } }, 2.5))).not.toContain("early_dieout");
  });
  it("does not call the two modes the same with a measure on set days", () => {
    const closure = { type: "contact_reduction", scale: 0.3, start_day: 20, end_day: 60 };
    expect(codes(at({}))).toEqual(["same_answer"]);
    expect(codes(at({ interventions: [closure] }))).toEqual(["dated_measure"]);
    expect(codes(at({ interventions: [{ type: "contact_reduction", scale: 0.3 }] }))).toEqual(["same_answer"]);
    expect(recommendSolver(at({ interventions: [closure] })).recommended).toBe("ode");
    // review: a measure to the end of the run is not dated; a behaviour response on set days is
    expect(codes(at({ interventions: [{ type: "contact_reduction", scale: 0.3, start_day: 0, end_day: 365 }] }))).toEqual(["same_answer"]);
    expect(codes(at({ interventions: [{ type: "behavior_response", scale: 0.5, start_day: 30, end_day: 90 }] }))).toEqual(["dated_measure"]);
  });
  it("does not call the two modes the same for a treatment or an isolation with a latent period (review, 2026-12-11)", () => {
    const isolation = { type: "isolation", coverage: 0.5 };
    const treatment = { type: "treatment", coverage: 0.5 };
    const latent = { model: "seir", dur_exp: { mean_days: 3 } };
    expect(codes(at({ disease: latent, interventions: [isolation] }))).toEqual(["case_measure"]);
    expect(codes(at({ disease: latent, interventions: [treatment] }))).toEqual(["case_measure"]);
    expect(codes(at({ disease: { model: "sir" }, interventions: [isolation] }))).toEqual(["same_answer"]);
    expect(codes(at({ disease: latent, interventions: [{ type: "testing", coverage: 0.2 }] }))).toEqual(["same_answer"]);
    expect(codes(at({ disease: latent, interventions: [{ ...isolation, start_day: 30 }] }))).toEqual(["dated_measure", "case_measure"]);
    expect(recommendSolver(at({ disease: latent, interventions: [isolation] })).recommended).toBe("ode");
  });
  it("weighs each age group by its susceptibility on a well-mixed network (review)", () => {
    const p = at({ disease: { rel_sus_age: { children: 0.2, adults: 1, elderly: 2 }, past_infection_frac: 0.8, past_infection_min_age: 18 } }, 3);
    expect(3 * (1 - immuneAtStart(p))).toBeGreaterThan(1.2);
    expect(rStart(p)).toBeCloseTo(0.76, 1);                    // Starsim's Rt() on day 0
  });
});
