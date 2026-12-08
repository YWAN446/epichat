"""Run a scenario: fit its lever to a known outcome or its R0 to reported cases if asked, then run its replicates in one process. An ODE run is deterministic, so
it runs once; runs as agents give n seeds, the lower-median replicate by total infections among those that took off as the result, and
per-day 10th and 90th percentile bands across them. The payload carries the parameters that ran."""
from __future__ import annotations

import time

import numpy as np

from epichat.params.schema_v2 import SimParamsV2

from .builder import build_sim
from .calibrate import calibrate
from .fit import fit_lever
from .outputs import extract

BAND_KEYS = ("n_infected", "n_infectious", "cum_infections", "new_infections", "cum_deaths")   # the chart views that draw a band (round-1 spec 5)


CURVES = 20                # the most replicates whose own curve goes with the run
RT_BUDGET_SECONDS = 20.0   # the time the replicates' Rt series may take in all; the replicates past it carry none


DIEOUT_MIN_R = 1.2      # below this R at the start the sizes of outbreaks run into each other: no line between a die-out and a take-off


def died_out(params: SimParamsV2, result: dict) -> bool:
    """The outbreak ended early by chance where it could have taken off: nothing held it down from the start and R there is well
    above 1 (diagnostics._r0_reference), nobody is infectious at the end, and no more were infected than the early fade-out
    check's limit (twice the seeds, or 1% of the agents). A scenario held down on purpose has no die-outs: its small outbreaks are
    its result (review)."""
    from .diagnostics import ANCHOR_SHARE, FADEOUT_SEED_MULTIPLE, _r0_reference, _Run
    run = _Run(params, result["series"], result["stats"], None, None)
    reference = _r0_reference(run)
    if reference is None or reference < DIEOUT_MIN_R or not run.days or run.infectious[-1] != 0:
        return False
    return run.total <= max(FADEOUT_SEED_MULTIPLE * run.seeds, ANCHOR_SHARE * run.n)


def run_replicates(params: SimParamsV2, n: int | None = None) -> dict:
    n = int(n or params.run.n_replicates)
    first = params.run.rand_seed if params.run.rand_seed is not None else 1
    params, fitted = fit_lever(params, first)
    params, calibrated = calibrate(params)      # the schema takes a fit or a calibration, not both
    results, seeds = [], []
    rt_seconds = 0.0
    for i in range(n):
        seed = int(first) + i
        sim = build_sim(params, seed=seed)
        sim.run()
        began = time.time()
        results.append(extract(sim, params, rt=rt_seconds < RT_BUDGET_SECONDS))     # Rt takes a second or two a replicate
        rt_seconds += time.time() - began
        seeds.append(seed)
        if sim.solver.name == "ode":
            break                       # deterministic: every replicate would be the same
    # Run audit, 2026-12-07: an outbreak that died out early and one that took off are different outcomes, so the shown run, the
    # bands and (in the web) the headline numbers are of the replicates that took off, with the die-outs counted beside them.
    for r in results:
        if len(results) > 1 and died_out(params, r):
            r["stats"]["died_out"] = True
    took_off = [i for i in range(len(results)) if not results[i]["stats"].get("died_out")] or list(range(len(results)))
    order = sorted(took_off, key=lambda i: results[i]["stats"]["total_infected"])
    rep = order[(len(order) - 1) // 2]
    payload = {"stats": results[rep]["stats"], "series": results[rep]["series"], "effective_params": params.model_dump(mode="json")}
    if fitted is not None:
        payload["stats"] = {**payload["stats"], "fit": fitted}
    if calibrated is not None:
        payload["stats"] = {**payload["stats"], "calibration": calibrated}
    if len(results) > 1:
        bands = {}
        banded = took_off if len(took_off) > 1 else []          # one run has no spread: no band
        for key in BAND_KEYS if banded else ():
            stack = np.array([results[i]["series"][key] for i in banded], dtype=float)
            bands[key] = {"p10": [float(v) for v in np.percentile(stack, 10, axis=0)],
                          "p90": [float(v) for v in np.percentile(stack, 90, axis=0)]}
        # each replicate's own curve, for the chart of all of them (visualization round 2): at most CURVES, evenly through the
        # seeds, as series "n_infected_rep0", ... so they are scaled, thinned and stored with the run's series
        shown = sorted({int(round(v)) for v in np.linspace(0, len(results) - 1, min(CURVES, len(results)))})
        series = dict(payload["series"])
        for k, i in enumerate(shown):
            series[f"n_infected_rep{k}"] = results[i]["series"]["n_infected"]
        payload["series"] = series
        payload["replicates"] = {"n": len(results), "seeds": seeds, "representative": seeds[rep],
                                 "stats": [{k: v for k, v in r["stats"].items() if k not in ("diagram", "by_age")} for r in results],        # the shown run's own stats carry those
                                 "bands": bands, "curves": [seeds[i] for i in shown]}
    return payload
