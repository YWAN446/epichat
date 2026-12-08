"""Calibration (design of 2026-12-08): the scenario's R0 fitted to reported cases over time with Starsim's own sim.fit(), before the
run. The fit is always of a compartmental model on the people the counts are of: it takes about a second where agents would take
minutes, and has no chance in it. A scenario that runs as agents is fitted as its compartmental stand-in (a hybrid network, lasting
contacts and Poisson contacts become well-mixed contact at the same R0), and then runs as agents at the fitted R0.

What is fitted: the transmission rate (reported as the R0) and the spread of the counts around the model (a negative binomial's
dispersion), and on request the share of infections reported, and the share infected on day 0 or the day of the run the counts
start on. The search is Starsim's Nelder-Mead; the 95% interval is of Starsim's MCMC with the model's exact likelihood."""
from __future__ import annotations

import warnings

import numpy as np
import pandas as pd
import sciris as sc
import starsim as ss

from epichat.params.r0 import BETA_MAX, R0Unreachable, approx_r0, clamp_beta, with_r0
from epichat.params.schema_v2 import SimParamsV2, sim_days
from epichat.params.solver import needs_agents

from .builder import build_sim, runs_as_agents

R0_BOUNDS = (0.2, 30.0)             # the R0 the search stays within
RATE_BOUNDS = (0.001, 1.0)          # the share of infections reported, when fitted
SEED_MAX = 0.05                     # the largest share infected on day 0 the search tries
DISPERSION = (10.0, (0.5, 1000.0))  # the negative binomial's size: where it starts and its bounds
START_GRID = 12                     # the start days tried first, evenly spaced; then the gaps around the best are halved
AT_BOUND = 0.01                     # a value within this share of a bound's distance is reported as at the bound
MCMC = dict(draws=1000, warmup=500, chains=4, parallel=False)


def stand_in(p: SimParamsV2) -> SimParamsV2:
    """The compartmental model the fit is made on: the scenario on the people the counts are of, with its seed as a share; a
    network only agents can run becomes well-mixed contact at the same R0."""
    c = p.run.calibration
    body = p.model_dump()
    seed = body["disease"]["seed"]
    if seed["mode"] == "count":
        seed.update(mode="fraction", value=min(seed["value"] / p.run.n_agents, 0.999999))
    body["run"].update(calibration=None, fit=None, solver="ode", n_replicates=1, n_agents=int(c.population or p.run.n_agents))
    if not needs_agents(p):
        return SimParamsV2.model_validate(body)
    body["network"] = {"network_type": "random", "n_contacts": p.network.n_contacts, "network_beta": p.network.network_beta}
    return with_r0(SimParamsV2.model_validate(body), approx_r0(p))


def _table(c, start_day: int) -> pd.DataFrame:
    return pd.DataFrame({"time": start_day + np.arange(len(c.cases), dtype=float) * c.period_days, "cases": np.asarray(c.cases, dtype=float)})


def _problem(q: SimParamsV2, c, start_day: int, start: dict):
    """The stand-in's sim with the counts and its free parameters, started at the values in start, and the transmission rate
    Starsim holds at the stand-in's own beta (the fitted rate over it is the factor the beta moved by)."""
    r0_now = approx_r0(q)
    scale = lambda r: max(0.001, min(BETA_MAX, q.disease.beta * r / r0_now)) / q.disease.beta      # as a multiple of the stand-in's beta
    people = q.run.n_agents
    observe = dict(rate=ss.par(start["rate"], bounds=list(RATE_BOUNDS) if c.fit_reporting_rate else None, name="reporting_rate"),
                   likelihood=ss.nbinom(n=ss.par(start["dispersion"], bounds=list(DISPERSION[1]), name="dispersion")),
                   seed=ss.par(start["seed"], bounds=[min(1.0 / people, start["seed"]), max(SEED_MAX, start["seed"])], name="seed") if c.fit_seed else None)
    low, high = scale(R0_BOUNDS[0]), scale(R0_BOUNDS[1])
    at = q.model_copy(deep=True)
    at.disease.beta = q.disease.beta * min(max(start["scale"], low), high)
    sim = build_sim(at, observe=observe)
    beta = sc.tolist(sim.pars.diseases)[0].pars.beta
    base = float(beta.raw.value) * q.disease.beta / at.disease.beta        # the rate at the stand-in's own beta
    beta.bounds = [base * low, base * high]
    sim.data = _table(c, start_day)
    return sim, base


def _fit(q: SimParamsV2, c, start_day: int, start: dict, method: str = "nelder-mead", **kw):
    sim, base = _problem(q, c, start_day, start)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        fit = sim.fit(method=method, verbose=False, **kw)
    return fit, base


def _best_start(q: SimParamsV2, c, start: dict) -> tuple[int, int]:
    """The day of the run the counts start on that fits best, and the fits made: an even grid first, then the gaps beside the
    best day halved until they close."""
    last = sim_days(q.run.sim_dur_years) - c.days()
    scores: dict[int, float] = {}

    def score(day: int) -> float:
        if day not in scores:
            scores[day] = float(_fit(q, c, day, start)[0].objective)
        return scores[day]

    for day in sorted({int(round(v)) for v in np.linspace(0, last, min(START_GRID, last + 1))}):
        score(day)
    while True:
        days = sorted(scores)
        best = min(days, key=lambda d: scores[d])
        i = days.index(best)
        new = [(days[j] + days[j + 1]) // 2 for j in (i - 1, i) if 0 <= j < len(days) - 1 and days[j + 1] - days[j] > 1]
        if not new:
            return best, len(scores)
        for day in new:
            score(day)


def calibrate(p: SimParamsV2) -> tuple[SimParamsV2, dict | None]:
    """The parameters to run (the R0 fitted, and the seed, the reporting rate and the start day when they were) and the record
    of the fit for the results, or (p, None) without a calibration."""
    c = p.run.calibration
    if c is None:
        return p, None
    q = stand_in(p)
    r0_before = approx_r0(q)
    start = dict(scale=1.0, rate=c.reporting_rate, dispersion=DISPERSION[0], seed=float(q.disease.seed.value))
    start_day, searches = (c.start_day, 0) if not c.fit_start else _best_start(q, c, start)
    fit, base = _fit(q, c, start_day, start)
    best = {row["par"]: float(row["best"]) for _, row in fit.table.iterrows()}
    interval, band, interval_converged = {}, None, None
    if c.interval:
        at = dict(scale=best["beta"] / base, rate=best.get("reporting_rate", c.reporting_rate), dispersion=best["dispersion"], seed=best.get("seed", start["seed"]))
        sampled, _ = _fit(q, c, start_day, at, method="pmcmc", **MCMC)
        interval = {row["par"]: (float(row["lower"]), float(row["upper"])) for _, row in sampled.table.iterrows()}
        interval_converged = bool(sampled.converged)
        band = (sampled.diagnostics.band or {}).get("cases")

    scale = best["beta"] / base
    fitted_q = q.model_copy(deep=True)
    fitted_q.disease.beta = clamp_beta(q.disease.beta * scale)
    r0 = approx_r0(fitted_q)
    out = p.model_copy(deep=True)
    if needs_agents(p):
        try:
            out = with_r0(out, r0)
        except R0Unreachable as e:
            raise ValueError(f"the calibration found R0 {r0:.2f} on the compartmental stand-in, which this scenario's network cannot reach: {e}") from e
    else:
        out.disease.beta = fitted_q.disease.beta
    info: dict = {"r0": round(r0, 4), "r0_before": round(r0_before, 4), "start_day": int(start_day), "period_days": c.period_days,
                  "population": q.run.n_agents, "reporting_rate": round(best.get("reporting_rate", c.reporting_rate), 4),
                  "dispersion": round(best["dispersion"], 3), "fitted": ["r0"], "converged": bool(fit.converged),
                  "stand_in": "well_mixed" if needs_agents(p) else ("compartmental" if runs_as_agents(p) else None)}
    if "beta" in interval:
        info["r0_low"], info["r0_high"] = (round(r0_before * v / base, 4) for v in interval["beta"])
        info["interval_converged"] = interval_converged
    bounds = {"r0": R0_BOUNDS}
    if c.fit_reporting_rate:
        info["fitted"].append("reporting_rate")
        out.run.calibration.reporting_rate = info["reporting_rate"]
        bounds["reporting_rate"] = RATE_BOUNDS
        if "reporting_rate" in interval:
            info["reporting_rate_low"], info["reporting_rate_high"] = (round(v, 4) for v in interval["reporting_rate"])
    if c.fit_seed:
        seed = best["seed"]
        info["fitted"].append("seed")
        info["seed"] = seed
        if "seed" in interval:
            info["seed_low"], info["seed_high"] = interval["seed"]
        bounds["seed"] = (1.0 / q.run.n_agents, SEED_MAX)
        if runs_as_agents(p) and seed * p.run.n_agents < 1:        # under one agent would mostly seed nobody
            seed = 1.0 / p.run.n_agents
            info["seed_raised_to"] = seed
        out.disease.seed.mode, out.disease.seed.value = "fraction", float(seed)
    if c.fit_start:
        info["fitted"].append("start_day")
        info["start_searches"] = searches
        out.run.calibration.start_day = int(start_day)
    value = {"r0": r0, "reporting_rate": info["reporting_rate"], "seed": info.get("seed")}
    info["at_bound"] = [name for name, (lo, hi) in bounds.items() if value[name] <= lo * (1 + AT_BOUND) or value[name] >= hi * (1 - AT_BOUND)]
    observed, expected = ss.results.compare(fit.sim)["cases"]
    info["days"] = [int(start_day + i * c.period_days) for i in range(len(c.cases))]
    info["observed"] = [float(v) for v in observed]
    info["expected"] = [round(float(v), 3) for v in expected]
    if band is not None and np.shape(band) == (2, len(c.cases)):
        info["expected_low"], info["expected_high"] = ([round(float(v), 3) for v in row] for row in band)
    mean = float(np.mean(observed))
    info["error"] = round(float(np.mean(np.abs(np.asarray(expected) - np.asarray(observed))) / mean), 4) if mean > 0 else None
    return out, info
