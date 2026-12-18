import { describe, expect, it } from "vitest";

import { checkParams } from "@/lib/disease/checkParams";
import { en } from "@/lib/i18n/catalogue/en";
import { approxR0, calibrateBeta, calibrationSkipped, clampBeta, maxR0, r0IsApproximate, R0UnreachableError, recalibrateBeta, validateParams, weightedCfr } from "@/lib/sim/params";
import { recommendSolver } from "@/lib/sim/solver";
import parity from "../fixtures/parity.json";

function must(input: unknown) {
  const r = validateParams(input);
  if (!r.ok) throw new Error(r.error);
  return r.params;
}

function calibrateOrNull(p: ReturnType<typeof must>, target: number): number | null {
  try {
    return clampBeta(calibrateBeta(p, target));
  } catch (e) {
    if (e instanceof R0UnreachableError) return null;
    throw e;
  }
}

describe("parity with the Python package", () => {
  it("has enough cases", () => {
    expect(parity.version).toBe(9);
    expect(parity.calibration.length).toBeGreaterThanOrEqual(35);
    expect(parity.params.length).toBeGreaterThanOrEqual(200);
    expect(parity.migration.length).toBeGreaterThanOrEqual(12);
    expect(parity.warnings.length).toBeGreaterThanOrEqual(300);
  });

  // run.calibration: the two validators take and refuse the same settings, give a rule's refusal the same words, fill the same
  // defaults, and leave the same periods out of a fit for a delay (review of the deaths series, 2026-12-08)
  it("validates a calibration as the Python schema does", () => {
    type Case = { input: unknown; ok: boolean; message?: string | null; calibration?: Record<string, unknown>; skipped?: Record<string, number> };
    let taken = 0, rules = 0;
    for (const c of parity.calibration as Case[]) {
      const r = validateParams(c.input);
      expect(r.ok, JSON.stringify((c.input as { run: { calibration: unknown } }).run.calibration) + (r.ok ? "" : ` ${r.error}`)).toBe(c.ok);
      if (r.ok) {
        taken += 1;
        const calibration = r.params.run.calibration!;
        expect(calibration).toEqual(c.calibration);
        for (const [name, skipped] of Object.entries(c.skipped ?? {})) expect(calibrationSkipped(calibration, name as "cases" | "deaths", r.params.disease.seed.day)).toBe(skipped);
      } else if (c.message) {
        rules += 1;
        expect(r.error).toContain(c.message);
      }
    }
    expect(taken).toBeGreaterThanOrEqual(12);
    expect(rules).toBeGreaterThanOrEqual(15);
  });

  // a beta solved by halving (the hybrid network, Poisson contacts) sits where the R0 is nearly flat near its ceiling, so the
  // last bit of an exp() moves the sixth decimal of a beta in the hundreds: the two agree to a part in ten million
  const SAME = 1e-7;
  it("approx_r0, max_r0, calibrate_beta and recalibrate_beta agree within 1e-6", () => {
    for (const c of parity.params) {
      const p = must(c.input);
      expect(approxR0(p)).toBeCloseTo(c.approx_r0, 6);
      expect(maxR0(p)).toBeCloseTo(c.max_r0, 6);
      expect(weightedCfr(p)).toBeCloseTo((c as { weighted_cfr: number }).weighted_cfr, 6);
      expect(r0IsApproximate(p)).toBe((c as { approximate: boolean }).approximate);
      expect(p.interventions.length).toBe((c as { n_interventions: number }).n_interventions);
      for (const k of c.calibrate) {
        const beta = calibrateOrNull(p, k.target_r0);
        if (k.beta === null) expect(beta).toBeNull();
        else expect(Math.abs(beta! - k.beta) / Math.max(1, k.beta)).toBeLessThan(SAME);
      }
      for (const r of c.recalibrate) expect(Math.abs(recalibrateBeta(must(r.after_input), r.r0_before, must(r.before)).disease.beta - r.beta) / Math.max(1, r.beta)).toBeLessThan(SAME);
    }
  });

  it("recommend_solver agrees, codes and texts", () => {
    for (const c of parity.params) expect(recommendSolver(must(c.input)), JSON.stringify(c.input)).toEqual((c as { solver: unknown }).solver);
    for (const c of parity.solver) expect(recommendSolver(must(c.input)), JSON.stringify(c.input)).toEqual(c.advice);
    expect(new Set(parity.solver.flatMap((c) => c.advice.reasons.map((r) => r.code))).size).toBe(13);          // isolation_delay and case_measure since 2026-12-11
  });

  it("reads a saved scenario without run.solver as not chosen", () => {
    const saved = structuredClone(parity.solver[0].input) as { run: Record<string, unknown> };
    delete saved.run.solver;
    expect(must(saved).run.solver).toBeNull();
  });

  it("migrates every v1 fixture to the same v2 document", () => {
    for (const c of parity.migration) expect(must(c.input), JSON.stringify(c.input)).toEqual(c.expected);
  });

  it("check_params warnings are identical strings", () => {
    for (const w of parity.warnings) {
      expect(checkParams(en, w.disease, w.r0, w.dur_inf, w.dur_exp, { pDeath: w.p_death, nContacts: w.n_contacts, durImmune: w.dur_immune, pAsymp: w.p_asymp }), JSON.stringify(w)).toEqual(w.warnings);
    }
  });
});
