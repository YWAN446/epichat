"""Run a scenario: fit its lever to a known outcome or its R0 to reported cases if asked, then run its replicates in one process. An ODE run is deterministic, so
it runs once; runs as agents give n seeds, the lower-median replicate by total infections among those that took off as the result, and
per-day 10th and 90th percentile bands across them. A compartmental run whose R0 was fitted to counts with an interval is run again
at draws of the values the fit allows, for the range that holds 95% of those runs. The payload carries the parameters that ran."""
from __future__ import annotations

import sys
import time

import numpy as np

from epichat.params.schema_v2 import SimParamsV2

from .builder import build_sim, model_code
from .calibrate import calibrate_with_draws
from .fit import fit_lever
from .outputs import extract, rt_or_reason

BAND_KEYS = ("n_infected", "n_infectious", "cum_infections", "new_infections", "cum_deaths")   # the chart views that draw a band (round-1 spec 5)


CURVES = 20                # the most replicates whose own curve goes with the run


# The band of a compartmental run from its calibration (owner, 2026-12-09): the scenario run at draws of the values the fit allows.
POSTERIOR_LEVEL = 95                # the share of the runs the band holds, as the fit's own interval
POSTERIOR_BUDGET_SECONDS = 20.0     # the time the runs at the draws may take; a slow model gets fewer
POSTERIOR_LEAST = 50                # the fewest runs a range is drawn from (their 95% range holds about 91% of the posterior); under it there is no band
POSTERIOR_KEYS = ("n_infected", "cum_infections", "new_infections", "cum_deaths")       # the series the chart views and the report draw a band around
POSTERIOR_STATS = ("peak_infections", "peak_day", "total_infected", "total_deaths")     # the headline numbers that get a range


def posterior_band(params: SimParamsV2, draws: list[dict], seed: int, own: dict | None = None) -> tuple[dict, dict] | None:
    """The scenario run at each draw of the fitted values (calibrate_with_draws): the series of the band's lower and upper edge
    for each chart view that draws one, as "<key>_low95" and "<key>_high95" (so they are scaled, thinned and stored with the
    run's own series), and the range of each headline number. Only what was fitted differs between the runs, so the band is the
    fit's uncertainty about R0 (and the seed), with every other value held fixed; it holds no chance, which a compartmental run
    does not have.

    The range is the middle 95% of the runs, widened where needed to hold the run's own result (`own`, at the best fit, which is
    not one of the draws): a number is never shown outside its own range. None when the time allows fewer than POSTERIOR_LEAST
    runs, which is known after the first two (review, 2026-12-09: a 20-year run takes seconds, and spent the whole budget on a
    band it could not have)."""
    began = time.time()
    curves: dict[str, list] = {key: [] for key in POSTERIOR_KEYS}
    numbers: dict[str, list] = {key: [] for key in POSTERIOR_STATS}
    for done, draw in enumerate(draws):
        spent = time.time() - began
        if spent > POSTERIOR_BUDGET_SECONDS:
            break
        if done >= 2 and spent / done * POSTERIOR_LEAST > POSTERIOR_BUDGET_SECONDS:
            return None
        at = params.model_copy(deep=True)
        at.disease.beta = draw["beta"]
        if draw.get("seed") is not None:
            at.disease.seed.mode, at.disease.seed.value = "fraction", draw["seed"]
        sim = build_sim(at, seed=seed)
        sim.run()
        result = extract(sim, at, light=True)
        for key in POSTERIOR_KEYS:
            curves[key].append(result["series"][key])
        for key in POSTERIOR_STATS:
            numbers[key].append(result["stats"][key])
    n = len(numbers["peak_day"])
    if n < POSTERIOR_LEAST:
        return None
    edges = [(100 - POSTERIOR_LEVEL) / 2, 100 - (100 - POSTERIOR_LEVEL) / 2]
    series = {}
    for key in POSTERIOR_KEYS:
        low, high = np.percentile(np.array(curves[key], dtype=float), edges, axis=0)
        if own is not None:
            mine = np.asarray(own["series"][key], dtype=float)
            low, high = np.minimum(low, mine), np.maximum(high, mine)
        if not (np.isfinite(low).all() and np.isfinite(high).all()):
            return None
        series[f"{key}_low{POSTERIOR_LEVEL}"], series[f"{key}_high{POSTERIOR_LEVEL}"] = [float(v) for v in low], [float(v) for v in high]
    summary = {"n": n, "level": POSTERIOR_LEVEL, "of": ["r0"] + (["seed"] if draws[0].get("seed") is not None else [])}
    for key in POSTERIOR_STATS:
        low, high = np.percentile(np.array(numbers[key], dtype=float), edges)
        if own is not None:
            low, high = min(low, own["stats"][key]), max(high, own["stats"][key])
        summary[key] = [int(round(float(low))), int(round(float(high)))]
    return series, summary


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
    # stats.timing: the seconds each stage took, for whoever looks into a slow run (not told to the assistant, not shown)
    timing: dict[str, float] = {}
    began = clock = time.perf_counter()

    def lap(stage: str) -> None:
        nonlocal clock
        now = time.perf_counter()
        timing[stage] = round(timing.get(stage, 0.0) + now - clock, 1)
        clock = now

    params, fitted = fit_lever(params, first)
    params, calibrated, draws = calibrate_with_draws(params)      # the schema takes a fit or a calibration, not both
    if fitted is not None or calibrated is not None:
        lap("fit")
    results, seeds = [], []
    for i in range(n):
        seed = int(first) + i
        sim = build_sim(params, seed=seed)
        sim.run()
        results.append(extract(sim, params))
        seeds.append(seed)
        if sim.solver.name == "ode":
            break                       # deterministic: every replicate would be the same
    lap("runs")
    # Run audit, 2026-12-07: an outbreak that died out early and one that took off are different outcomes, so the shown run, the
    # bands and (in the web) the headline numbers are of the replicates that took off, with the die-outs counted beside them.
    for r in results:
        if len(results) > 1 and died_out(params, r):
            r["stats"]["died_out"] = True
    took_off = [i for i in range(len(results)) if not results[i]["stats"].get("died_out")] or list(range(len(results)))
    order = sorted(took_off, key=lambda i: results[i]["stats"]["total_infected"])
    rep = order[(len(order) - 1) // 2]
    # Rt of the run shown, once (review, 2026-12-11). Each replicate had its own until 20 seconds were spent, and a model split
    # into groups takes seconds each, so whether the shown one had an Rt depended on where it came in the order. The last
    # replicate's sim is at hand; another is run again from its seed.
    shown = sim
    if seeds[rep] != seeds[-1]:
        shown = build_sim(params, seed=seeds[rep])
        shown.run()
    rt, why = rt_or_reason(shown, params)
    if rt is not None:
        results[rep]["series"]["rt"] = rt
    lap("rt")
    payload = {"stats": results[rep]["stats"], "series": results[rep]["series"], "effective_params": params.model_dump(mode="json")}
    if rt is None:              # why the run has no Rt view (outputs.RT_MISSING), which the web app words: of the run, not of one replicate
        payload["stats"] = {**payload["stats"], "rt_missing": why}
    if len(results) > 1:        # the random seed of the replicate shown: its Starsim script (script.py) runs that one
        payload["stats"] = {**payload["stats"], "rand_seed": seeds[rep]}
    if fitted is not None:
        payload["stats"] = {**payload["stats"], "fit": fitted}
    if calibrated is not None:
        payload["stats"] = {**payload["stats"], "calibration": calibrated}
    if draws and len(results) == 1 and results[0]["stats"]["solver"] == "ode":
        try:
            banded = posterior_band(params, draws, int(first), results[0])
        except Exception as error:      # the band is an extra: the run it would go around has succeeded, and is kept
            print(f"the band of the fit was left out: {type(error).__name__}: {error}", file=sys.stderr)
            banded = None
        if banded is not None:
            summary = dict(banded[1])
            held = [name for name in ("start_day", "death_delay") if name in calibrated["fitted"]]
            if held:
                summary["held"] = held                      # fitted, but held in the interval: every run has the value found
            payload["series"] = {**payload["series"], **banded[0]}
            payload["stats"] = {**payload["stats"], "posterior": summary}
        lap("band")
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
    timing["total"] = round(time.perf_counter() - began, 1)
    # model_code: the code that built the model, so that the run's Starsim script can say whether it still builds it the same way
    payload["stats"] = {**payload["stats"], "timing": timing, **({"model_code": model_code()} if model_code() else {})}
    return payload
