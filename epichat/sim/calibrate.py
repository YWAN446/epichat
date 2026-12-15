"""Calibration (design of 2026-12-08): the scenario's R0 fitted to reported cases over time with Starsim's own sim.fit(), before the
run. The fit is always of a compartmental model on the people the counts are of: it takes about a second where agents would take
minutes, and has no chance in it. A scenario that runs as agents is fitted as its compartmental stand-in (a hybrid network, lasting
contacts and Poisson contacts become well-mixed contact at the same R0), and then runs as agents at the fitted R0.

What is fitted: the transmission rate (reported as the R0) and the spread of the counts around the model (a negative binomial's
dispersion), and on request the share of infections reported, and the share infected on day 0 or the day of the run the counts
start on. The search is Starsim's Nelder-Mead. The 95% interval is a normal approximation of the likelihood at the best fit, from
its curvature there (_covariance), with Student's t for the counts less the values fitted to them, since a few counts fix their
own scatter poorly (study of 2026-12-13: with 1.96 the true R0 was inside in 89% of 900 series, with t in 92%).

The stand-in runs only to the end of the counts. Some measures make each of its runs slow (a behaviour response, a treatment's
capacity), so the search for the start day has a time budget: it tries fewer days, and the record says so (review, 2026-12-08)."""
from __future__ import annotations

import time
import warnings

import numpy as np
import pandas as pd
import sciris as sc
import starsim as ss
from scipy import stats

from epichat.params.registry import REGISTRY_BY_PATH
from epichat.params.r0 import BETA_MAX, R0Unreachable, approx_r0, clamp_beta, generation_days, r_start, with_r0
from epichat.params.schema_v2 import CALIBRATION_DELAY_DAYS, DELAY_FIT_DAYS, SimParamsV2, sim_days
from epichat.params.solver import needs_agents

from .builder import build_sim, runs_as_agents
from .model import MAX_STAGES

R0_BOUNDS = (0.2, 30.0)             # the R0 the search stays within
RATE_BOUNDS = (0.001, 1.0)          # the share of infections reported, when fitted
SEED_MAX = 0.05                     # the largest share infected on day 0 the search tries
DISPERSION = (10.0, (0.5, 1000.0))  # the negative binomial's size: where it starts and its bounds
START_GRID = 12                     # the most start days tried first, evenly spaced; then the gaps around the best are halved
AT_BOUND = 0.01                     # a value within this share of a bound is reported as at the bound
BUDGET_SECONDS = 60.0               # the time the start-day search may take
RANKING = dict(xatol=1e-2, fatol=1e-1)   # where a fit of the start-day search stops: a tenth of a unit of log-likelihood ranks the days (Starsim's own: 1e-4 and 1e-6)
NO_FIT = dict(error=1.0, level=10.0)  # a curve further than this from a series' counts (the error) is taken as not following them, for counts of at least this level (_lost)
LEVEL = 0.95                        # the interval's level
STEP = dict(first=0.02, least=0.002, most=0.1)     # the steps the curvature is read with, on the log scale of each value: the first, and the range its own standard deviation is kept in for the second (_covariance)
POSTERIOR_RUNS = 200                # the draws of the fitted values for the band of a compartmental run (the range of 200 holds about 94% of them)
BAND = dict(runs=100, least=50, seconds=20.0)      # the band of the fit: the draws it is made of, the fewest a range is drawn from, and the time they may take (_band)
# counts that lie on the curve: a negative binomial size from which they scatter less than a tenth of their mean around it, at a
# level (as _lost takes it) from which the chance in counting does too. The interval is then narrow and leaves out more than it
# holds (near_curve). Small counts reach that size as well, since nothing in them shows a scatter beyond chance, and are not meant.
NEAR_CURVE = dict(size=100.0, level=100.0)


def stand_in(p: SimParamsV2) -> SimParamsV2:
    """The compartmental model the fit is made on: the scenario on the people the counts are of, with its seed as a share and its
    treatment capacities and imported cases in those people; a network only agents can run becomes well-mixed contact at the same R0."""
    c = p.run.calibration
    people = int(c.population or p.run.n_agents)
    body = p.model_dump()
    seed = body["disease"]["seed"]
    if seed["mode"] == "count":         # the people the user gave when the web sent them: a count in agents is rounded
        share = c.seed_people / people if c.seed_people is not None else seed["value"] / p.run.n_agents
        seed.update(mode="fraction", value=min(share, 0.999999))
    for i in body["interventions"]:
        if i["type"] == "treatment" and i.get("capacity") is not None:
            i["capacity"] = max(1, round(i["capacity"] * people / p.run.n_agents))
    # the imported cases a day are the run's, in its agents: the same share of the people the fit is made on (review, 2026-12-15)
    body["disease"]["imports_per_day"] = min(p.disease.imports_per_day * people / p.run.n_agents, REGISTRY_BY_PATH["disease.imports_per_day"].bounds[1])
    body["run"].update(calibration=None, fit=None, solver="ode", n_replicates=1, n_agents=people)
    if not needs_agents(p):
        return SimParamsV2.model_validate(body)
    body["network"] = {"network_type": "random", "n_contacts": p.network.n_contacts, "network_beta": p.network.network_beta}
    return with_r0(SimParamsV2.model_validate(body), approx_r0(p))


def _until(q: SimParamsV2, end: int) -> SimParamsV2:
    """The stand-in ending on day end (no earlier than its seeding), without the measures that start later."""
    end = max(end, q.disease.seed.day, 4)
    if end >= sim_days(q.run.sim_dur_years):
        return q
    body = q.model_dump()
    body["run"]["sim_dur_years"] = end / 365.0
    body["interventions"] = [i for i in body["interventions"] if (i.get("start_day") or 0) <= end]
    return SimParamsV2.model_validate(body)


SERIES = ("cases", "deaths")
OUTCOME = {"cases": "cases", "deaths": "reported_deaths"}       # each series' result in the model (sim/model.py make_disease)


def _table(c, start_day: int, seed_day: int = 0) -> pd.DataFrame:
    """The counts by period; the first periods a delay empties (Calibration.skipped) are missing values, which Starsim leaves out."""
    table = {"time": start_day + np.arange(c.points(), dtype=float) * c.period_days}
    for name in SERIES:
        if getattr(c, name) is not None:
            table[OUTCOME[name]] = np.asarray(getattr(c, name), dtype=float)
            table[OUTCOME[name]][:c.model_copy(update={"start_day": start_day}).skipped(name, seed_day)] = np.nan
    return pd.DataFrame(table)


def _by_period(sim, c, start_day: int, name: str) -> np.ndarray:
    """The model's reported counts of a series in every period of the counts, also those left out of the fit."""
    group = next(g for g in sim.results.values() if hasattr(g, "keys") and OUTCOME[name] in g.keys())      # the disease's results
    daily = np.asarray(group[OUTCOME[name]].values, dtype=float)
    return np.array([daily[start_day + k * c.period_days:start_day + (k + 1) * c.period_days].sum() for k in range(c.points())])


def _delay(days: float, sd: float | None):
    """The time from the model's event (an infection, a death) to the reported one, for Starsim's ss.outcome(delay=): none, a
    fixed time, or a gamma. The fixed time is said as a constant: since Starsim 4.0.0 a bare duration is the mean of an
    exponential here, as any duration is, which spreads the counts over weeks instead of moving them. Starsim takes a delay to
    the nearest day, so a fixed time of part days (2.5) is given as the day's width around it, which lands on the two days
    beside it in the shares that keep its mean (review, 2026-12-11: as a constant, 2.5 days ran as 2 and 0.4 as none)."""
    if days <= 0:
        return None
    if sd is None:
        if abs(days - round(days)) < 1e-9:
            return ss.constant(ss.days(round(days)))
        return ss.uniform(low=ss.days(days - 0.5), high=ss.days(days + 0.5))
    return ss.gamma(mean=ss.days(days), std=ss.days(sd))


def _death_delay(c, start: dict):
    """The delay of the reported deaths: as set, or with fit_death_delay a gamma of the set shape whose scale is a parameter
    (Starsim 4.0.0, its issue 1653), so the fit moves its mean and its spread with it. start["death_delay"] is the mean it starts
    at; start["hold_delay"] keeps it there, for the runs the interval is read from: the interval is at the fitted delay (with
    the delay free a sampler's chains did not settle, R-hat 1.2 to 1.7 on the R0 in three trials, 2026-12-11)."""
    if not c.fit_death_delay:
        return _delay(c.death_delay_days, c.death_delay_sd_days)
    cv = c.death_delay_cv()
    shape, mean = 1.0 / cv ** 2, float(start["death_delay"])
    if start.get("hold_delay"):
        return ss.gamma(mean=ss.days(mean), std=ss.days(mean * cv))
    return ss.gamma(shape=shape, scale=ss.par(ss.days(mean / shape), bounds=[DELAY_FIT_DAYS[1] / shape, CALIBRATION_DELAY_DAYS / shape], name="death_delay"))


def _problem(q: SimParamsV2, c, start_day: int, start: dict):
    """The stand-in's sim to the end of the counts, with the counts and its free parameters started at the values in start, and
    the transmission rate Starsim holds at the stand-in's own beta (the fitted rate over it is the factor the beta moved by)."""
    r0_now = approx_r0(q)
    scale = lambda r: max(0.001, min(BETA_MAX, q.disease.beta * r / r0_now)) / q.disease.beta      # as a multiple of the stand-in's beta
    people = q.run.n_agents
    # start["hold"] names the dispersions kept where they are, for the runs the interval is read from
    spread = lambda name: ss.par(start[name], bounds=None if name in start.get("hold", ()) else list(DISPERSION[1]), name=name)
    observe = dict(rate=ss.par(start["rate"], bounds=list(RATE_BOUNDS) if c.fit_reporting_rate else None, name="reporting_rate") if c.cases is not None else None,
                   likelihood=ss.nbinom(n=spread("dispersion")) if c.cases is not None else None,
                   delay=_delay(c.case_delay_days, c.case_delay_sd_days),
                   deaths=dict(rate=ss.par(c.death_reporting_rate, name="death_reporting_rate"), delay=_death_delay(c, start),
                               likelihood=ss.nbinom(n=spread("deaths_dispersion"))) if c.deaths is not None else None,
                   seed=ss.par(start["seed"], bounds=[min(1.0 / people, start["seed"]), max(SEED_MAX, start["seed"])], name="seed") if c.fit_seed else None)
    low, high = scale(R0_BOUNDS[0]), scale(R0_BOUNDS[1])
    at = _until(q, start_day + c.days()).model_copy(deep=True)
    at.disease.beta = q.disease.beta * min(max(start["scale"], low), high)
    sim = build_sim(at, observe=observe)
    beta = sc.tolist(sim.pars.diseases)[0].pars.beta
    base = float(beta.raw.value) * q.disease.beta / at.disease.beta        # the rate at the stand-in's own beta
    beta.bounds = [base * low, base * high]
    sim.data = _table(c, start_day, q.disease.seed.day)
    return sim, base


def _fit(q: SimParamsV2, c, start_day: int, start: dict, method: str = "nelder-mead", **kw):
    sim, base = _problem(q, c, start_day, start)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        fit = sim.fit(method=method, verbose=False, **kw)
    return fit, base


def _found(c, fit, base: float, start: dict) -> dict:
    """Where a fit ended, as the values the next one starts at."""
    best = {row["par"]: float(row["best"]) for _, row in fit.table.iterrows()}
    return dict(start, scale=best["beta"] / base, rate=best.get("reporting_rate", start["rate"]), dispersion=best.get("dispersion", start["dispersion"]),
                deaths_dispersion=best.get("deaths_dispersion", start["deaths_dispersion"]), seed=best.get("seed", start["seed"]),
                death_delay=best["death_delay"] / c.death_delay_cv() ** 2 if c.fit_death_delay else start["death_delay"])


def _best_start(q: SimParamsV2, c, start: dict) -> tuple[int, int, bool, dict]:
    """The day of the run the counts start on that fits best, the fits made, whether the time budget cut the search short, and
    where the fit on that day ended: an even grid first (fewer days when a fit is slow), then the gaps beside the best day halved
    until they close. The search only ranks the days, and the best one is fitted in full afterwards, so its fits are lighter
    than that one (test run of 2026-12-11: with a death delay fitted too each took 8 seconds, and nine of them 74): a day of
    the grid is one search from the best point of Starsim's scan, where the full fit makes three; a day between two fitted days
    is one search from where the better of the two ended, without a scan, since the best values move little from day to day;
    and at the end the days beside the best are fitted again from where it ended (beside). Each stops at RANKING, looser than
    the full fit's own stopping rule (retest of 2026-12-11: about 240 evaluations a fit for 440, and the same day and R0 on
    exact and on noisy counts; twenty fits took 28 seconds for 49)."""
    last = sim_days(q.run.sim_dur_years) - c.days()
    scores: dict[int, float] = {}
    ends: dict[int, dict] = {}
    began = time.time()

    def score(day: int, near: int | None = None) -> float:
        if day not in scores:
            fit, base = _fit(q, c, day, start, restarts=1, **RANKING) if near is None else _fit(q, c, day, ends[near], restarts=1, scan=0, **RANKING)
            scores[day], ends[day] = float(fit.objective), _found(c, fit, base, start)
        return scores[day]

    def beside(best: int) -> tuple[int, bool]:
        """The best day once the gaps have closed and the days beside it were fitted again from where it ended, and whether
        the time budget stopped that short (the best day then has a neighbor not fitted from its end, so the search is
        reported as cut): a single search can stop short of a day's best fit, which then loses to its neighbor (day 41 for a
        true 42, with an R0 of 1.81 for 1.80), and from the neighbor's end it gets there."""
        tried: set[tuple[int, int]] = set()
        while True:
            for day in (best - 1, best + 1):
                if 0 <= day <= last and (day, best) not in tried:
                    if time.time() - began > BUDGET_SECONDS:
                        return best, True
                    tried.add((day, best))
                    fit, base = _fit(q, c, day, ends[best], restarts=1, scan=0, **RANKING)
                    if float(fit.objective) < scores.get(day, float("inf")):
                        scores[day], ends[day] = float(fit.objective), _found(c, fit, base, start)
            now = min(sorted(scores), key=lambda d: scores[d])
            if now == best:
                return best, False
            best = now

    score(last)                                     # the longest run of them: its time sets how many days the grid can hold
    each = max(time.time() - began, 1e-3)
    grid = int(min(START_GRID, max(3, BUDGET_SECONDS / 2 / each), last + 1))
    for day in sorted({int(round(v)) for v in np.linspace(0, last, grid)}):
        score(day)
    while True:
        days = sorted(scores)
        best = min(days, key=lambda d: scores[d])
        i = days.index(best)
        new = [(days[j] + days[j + 1]) // 2 for j in (i - 1, i) if 0 <= j < len(days) - 1 and days[j + 1] - days[j] > 1]
        if not new:
            best, short = beside(best)
            return best, len(scores), short, ends[best]
        if time.time() - began > BUDGET_SECONDS:
            return best, len(scores), True, ends[best]
        for day in new:
            score(day, near=best)


def _scattered(best: dict) -> list[str]:
    """The dispersions that ended at the smallest size the search tries, which is the most scatter the fit allows: the curve is
    not near the counts, and the fit says so by taking them as nearly uninformative (test on real counts, 2026-12-12: two
    failed fits ended there with nothing flagged). The largest size is no such sign: it is a curve the counts lie on."""
    return [name for name in ("dispersion", "deaths_dispersion") if name in best and best[name] <= DISPERSION[1][0] * (1 + AT_BOUND)]


def _error(observed, expected) -> float | None:
    """How far the fitted curve is from the counts: the mean distance between them, as a share of the mean count."""
    mean = float(np.mean(observed))
    return float(np.mean(np.abs(np.asarray(expected) - np.asarray(observed))) / mean) if mean > 0 else None


def _lost(best: dict, compared, c) -> list[str]:
    """The series ("cases", "deaths") whose counts the fitted curve does not follow, so that the R0 is not fitted to them and no
    interval is made for it. Two signs. The dispersion at the most scatter the search allows (_scattered). And the curve on
    average further from the counts than their own mean, whatever the dispersion: the negative binomial can take counts far
    under its curve as likely without its size going to the bound, and the search can stop on such a curve (retest on production,
    2026-12-12, Niamey's measles of 2003-4 with the defaults: a curve 21 times the mean count away with a size of 0.57, where
    the bound is 0.5; a plain model of the same counts follows the rise and overshoots the fall: 1.2 times away, size 1.0,
    the search converged).

    The sign is of a curve above the counts only: one of nothing at all is exactly the mean count away, and one far under the
    counts is left to the dispersion, which such a curve drives to its bound. Between the two signs a failed fit can still
    pass (a peak two periods late is 0.7 away), with only the note on a poor fit beside it.

    What the cut-off costs (review, 2026-12-13, by simulation): around a curve that is right, counts of a size of 0.5 are 0.97
    of their mean away on average, of 1 0.74, of 2 0.54, and chance takes a series past 1. Fitted to counts the model made,
    with either sign counted (before: the dispersion's alone), a wave of 16 counts is marked in 5 to 7% of series at a size of
    1 (before: 1%) and under 0.5% at 2; a rise of 8 counts in 16% at 1 (3%) and 2% at 2; 4 counts in 19% at 1 (10%) and 3% at
    2. So very scattered counts on a short series lose their interval about 1 time in 6, and counts of a size of 2 or more
    hardly ever. The real fits so far lie well apart: 0.21 to 0.76 for those that follow the counts, 1.2 to 20.6 for those
    that do not.

    Not for sparse counts, which chance alone takes that far from a right curve (1 a period: almost half of the series at a
    size of 1). The level is the count an average case is counted among (the sum of the squares over the sum), not the mean,
    which the quiet periods around a wave pull down: Consett's 53 weeks of 1948 have a mean of 9.8 and a level of 43."""
    scattered, out = _scattered(best), []
    for name, size in (("cases", "dispersion"), ("deaths", "deaths_dispersion")):
        if getattr(c, name) is None:
            continue
        observed, expected = compared[OUTCOME[name]]
        error = _error(observed, expected)
        level = float(np.sum(np.square(observed)) / np.sum(observed)) if error is not None else 0.0
        if size in scattered or (error is not None and error > NO_FIT["error"] and level >= NO_FIT["level"]):
            out.append(name)
    return out


def _run_at(q: SimParamsV2, c, start_day: int, at: dict):
    """The stand-in run at the values in at (as _problem takes them), with the counts beside it."""
    sim, _ = _problem(q, c, start_day, at)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sim.run()
    return sim


def _minus_loglik(q: SimParamsV2, c, start_day: int, at: dict) -> float:
    """Minus the log-likelihood of the counts at the values in at: what the search minimized."""
    return -float(ss.fitting.loglik(_run_at(q, c, start_day, at)))


def _hessian(f, z0: np.ndarray, f0: float, steps: np.ndarray) -> np.ndarray:
    """The second derivatives of f at z0, where it is f0, by central differences with a step for each value."""
    d = len(z0)
    out = np.zeros((d, d))
    for i in range(d):
        ei = np.eye(d)[i] * steps[i]
        out[i, i] = (f(z0 + ei) - 2 * f0 + f(z0 - ei)) / steps[i] ** 2
        for j in range(i):
            ej = np.eye(d)[j] * steps[j]
            out[i, j] = out[j, i] = (f(z0 + ei + ej) - f(z0 + ei - ej) - f(z0 - ei + ej) + f(z0 - ei - ej)) / (4 * steps[i] * steps[j])
    return out


def _covariance(f, z0: np.ndarray, room: np.ndarray) -> np.ndarray | None:
    """The covariance of the fitted values' logs, from the curvature of minus the log-likelihood f at the best fit z0: the
    inverse of its second derivatives, which is the normal approximation of the likelihood there. room is how far each log can
    move before a bound. None when the curvature gives no interval: not finite, or not that of a minimum (a value the counts do
    not pin down at all, or a search that stopped short).

    Twice: with a first step along each value, and then along the directions of that curvature (its eigenvectors), each by
    its own standard deviation, so that the curve is read over the reach of the interval it gives: counts that pin a value to
    a thousandth are not read over 2%, where the likelihood is no longer a parabola, nor a loosely pinned one over a step its
    likelihood hardly changes in. Along the directions and not the values themselves, because two values the counts tie
    together (the R0 and the seed: an earlier start for a slower rise) lie in a narrow slanted valley, and a step of one
    value's whole spread leaves it: on counts with a size of 1 and the seed fitted, a quarter of the fits lost their interval
    to that, with a curvature that was a minimum's at every small step (coverage rerun, 2026-12-13).

    Why this and not a sampler (study of 2026-12-13, test-report-2026-12.md): Starsim's MCMC took 6,000 to 8,000 runs of the
    model for the interval this gives in 9 (two values) or 19 (three), so a model of 29 ms a run had none that settled in a
    minute, and fits made at the same time on one core lost theirs. On eight problems (four made by the model, Liberia's and
    Guinea's Ebola counts of 2014 on a plain and an age-structured model) this interval, the sampler's, a chain of 24,000
    draws and Starsim's likelihood profile agreed to a tenth of the width, and over 900 series made by the model it held the
    true R0 as often as the sampler's did."""
    f0 = f(z0)
    first = _hessian(f, z0, f0, np.minimum(STEP["first"], room))
    if not np.isfinite(first).all():
        return None
    curved, directions = np.linalg.eigh(first)
    if curved.min() <= 0:
        return None
    steps = np.clip(1 / np.sqrt(curved), STEP["least"], STEP["most"])
    steps = steps * min(1.0, float(np.min(room / (np.abs(directions) @ steps))))       # no point past the room a value has
    turned = _hessian(lambda u: f(z0 + directions @ u), np.zeros(len(z0)), f0, steps)
    hessian = directions @ turned @ directions.T
    if not np.isfinite(hessian).all() or np.linalg.eigvalsh(hessian).min() <= 0:
        return None
    try:
        cov = np.linalg.inv(hessian)
        cov = (cov + cov.T) / 2
        np.linalg.cholesky(cov)             # the draws need its root: a curvature too close to none has no interval either
    except np.linalg.LinAlgError:
        return None
    return cov


def _band(q: SimParamsV2, c, start_day: int, draws: list[dict]) -> dict | None:
    """The model's counts of each series in every period at draws of the fitted values: the range that holds the interval's
    share of them, as (low, high). None when the time allows fewer than the fewest runs a range is drawn from, which is known
    after the first two (a model slow enough for that is rare: a run is the stand-in to the end of the counts)."""
    began = time.time()
    curves: dict[str, list] = {name: [] for name in SERIES if getattr(c, name) is not None}
    for done, at in enumerate(draws):
        spent = time.time() - began
        if spent > BAND["seconds"]:
            break
        if done >= 2 and spent / done * BAND["least"] > BAND["seconds"]:
            return None
        sim = _run_at(q, c, start_day, at)
        for name in curves:
            curves[name].append(_by_period(sim, c, start_day, name))
    if min(len(rows) for rows in curves.values()) < BAND["least"]:
        return None
    edges = [100 * (1 - LEVEL) / 2, 100 * (1 + LEVEL) / 2]
    return {name: np.percentile(np.array(rows, dtype=float), edges, axis=0) for name, rows in curves.items()}


def calibrate(p: SimParamsV2) -> tuple[SimParamsV2, dict | None]:
    """The parameters to run (the R0 fitted, and the seed, the reporting rate and the start day when they were) and the record
    of the fit for the results, or (p, None) without a calibration."""
    return calibrate_with_draws(p)[:2]


def calibrate_with_draws(p: SimParamsV2) -> tuple[SimParamsV2, dict | None, list[dict] | None]:
    """calibrate(), and draws of what the fit leaves open for the band of a compartmental run (owner, 2026-12-09: a compartmental
    run has no replicates, but the fit's uncertainty gives its curve a band): each the transmission rate, and the share infected
    on day 0 when it was fitted, to run the scenario with. POSTERIOR_RUNS of them, from the same approximation as the interval.
    None without an interval (none asked for, a curve that does not follow the counts, a fitted value at an edge of the range
    searched, no more counts than values fitted, a likelihood with no curvature to read), and for a scenario that runs as agents, whose replicates show chance at
    the fitted values."""
    c = p.run.calibration
    if c is None:
        return p, None, None
    q = stand_in(p)
    reported = sum(c.cases) / (1.0 if c.fit_reporting_rate else c.reporting_rate) if c.cases is not None else 0.0
    if reported > q.run.n_agents:
        raise ValueError(f"run.calibration: the counts add up to {reported:,.0f} infections at the reporting rate given, more than the "
                         f"{q.run.n_agents:,} people they are of; check the counts, the reporting rate and the population")
    if c.deaths is not None and sum(c.deaths) / c.death_reporting_rate > q.run.n_agents:
        raise ValueError(f"run.calibration: the deaths add up to {sum(c.deaths) / c.death_reporting_rate:,.0f} at the reporting rate given, more than the "
                         f"{q.run.n_agents:,} people they are of; check the counts and the population")
    r0_before = approx_r0(q)
    start = dict(scale=1.0, rate=c.reporting_rate, dispersion=DISPERSION[0], deaths_dispersion=DISPERSION[0], seed=float(q.disease.seed.value),
                 death_delay=max(c.death_delay_days, DELAY_FIT_DAYS[1]) if c.death_delay_days > 0 else DELAY_FIT_DAYS[0])
    # the full fit starts where the search's own fit of that day ended: Starsim's scan keeps the starting values among its points
    began = time.time()
    start_day, searches, cut, start = (c.start_day, 0, False, start) if not c.fit_start else _best_start(q, c, start)
    seconds = {"search": time.time() - began}       # what each stage took (retest of 2026-12-11: 88 s on production for 60 on a laptop, and nothing said where)
    began = time.time()
    fit, base = _fit(q, c, start_day, start)
    took = seconds["fit"] = time.time() - began
    rows = {row["par"]: row for _, row in fit.table.iterrows()}
    best = {name: float(row["best"]) for name, row in rows.items()}
    death_delay = best["death_delay"] / c.death_delay_cv() ** 2 if c.fit_death_delay else None      # the mean: the scale times the shape
    # at the edge of what the search could try (the bounds Starsim held, which the beta's own limits can narrow)
    edge = lambda row: float(row["best"]) <= float(row["low"]) * (1 + AT_BOUND) or float(row["best"]) >= float(row["high"]) * (1 - AT_BOUND)
    interval, band, interval_note, zs, keys, df = {}, None, None, None, [], None
    compared = ss.results.compare(fit.sim)
    lost = _lost(best, compared, c)
    if c.interval and lost:
        # a curve that does not follow the counts has no interval worth making: with the scatter held at the most there is,
        # a failed fit got a narrow interval, and the run a band (review, 2026-12-12: Consett's measles with nobody immune,
        # R0 0.92 (0.91 to 1.00))
        interval_note = "no_fit"
    elif c.interval:
        began = time.time()
        # the values the interval is of, as _problem takes them and as Starsim's table names them; the rest are held where the
        # fit ended: the dispersions (the interval is given the scatter as fitted), the start day, and a fitted death delay
        free = [(key, par) for key, par, on in (("scale", "beta", True), ("seed", "seed", c.fit_seed), ("rate", "reporting_rate", c.fit_reporting_rate)) if on]
        skipped = c.model_copy(update={"start_day": int(start_day)}).skipped
        counts = sum(c.points() - skipped(name, q.disease.seed.day) for name in SERIES if getattr(c, name) is not None)
        df = counts - len(free) - int(c.fit_start) - int(c.fit_death_delay)       # the counts beyond the values fitted to them
        if df < 1:
            interval_note = "too_few"       # as many values as counts: the curve goes through them, and nothing is left to judge it by
        elif any(edge(rows[par]) for _, par in free):
            interval_note = "at_bound"      # no curvature to read at an edge: the likelihood still slopes there
        else:
            keys = [key for key, _ in free]
            unit = [base if key == "scale" else 1.0 for key in keys]       # the scale is the fitted rate over the stand-in's own
            at = dict(scale=best["beta"] / base, rate=best.get("reporting_rate", c.reporting_rate), dispersion=best.get("dispersion", DISPERSION[0]),
                      deaths_dispersion=best.get("deaths_dispersion", DISPERSION[0]), seed=best.get("seed", start["seed"]),
                      death_delay=death_delay, hold_delay=True, hold=("dispersion", "deaths_dispersion"))
            z0 = np.log([at[key] for key in keys])
            lows, highs = (np.log([float(rows[par][end]) / u for (_, par), u in zip(free, unit)]) for end in ("low", "high"))
            moved = lambda z: dict(at, **{key: float(v) for key, v in zip(keys, np.exp(z))})
            cov = _covariance(lambda z: _minus_loglik(q, c, start_day, moved(z)), z0, 0.9 * np.minimum(z0 - lows, highs - z0))
            if cov is None:
                interval_note = "flat"
            else:
                reach = float(stats.t.ppf(0.5 + LEVEL / 2, df)) * np.sqrt(np.diag(cov))
                for i, (_, par) in enumerate(free):
                    interval[par] = tuple(float(np.exp(np.clip(z0[i] + side * reach[i], lows[i], highs[i])) * unit[i]) for side in (-1, 1))
                # draws of the same approximation (Student's t around the best fit, on the log scale, within the bounds), for
                # the band of the fit here and of a compartmental run (replicates.posterior_band): the same every time
                rng = np.random.default_rng(1)
                zs = z0 + rng.standard_normal((POSTERIOR_RUNS, len(keys))) @ np.linalg.cholesky(cov).T / np.sqrt(rng.chisquare(df, POSTERIOR_RUNS) / df)[:, None]
                zs = np.clip(zs, lows, highs)
                band = _band(q, c, start_day, [moved(z) for z in zs[:BAND["runs"]]])
        seconds["interval"] = time.time() - began
    if not c.fit_start:
        del seconds["search"]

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
                  "fitted": ["r0"], "converged": bool(fit.converged), "series": [name for name in SERIES if getattr(c, name) is not None],
                  "stand_in": "well_mixed" if needs_agents(p) else ("compartmental" if runs_as_agents(p) else None)}
    info["seconds"] = {stage: round(took, 1) for stage, took in seconds.items()}
    if p.network.network_type == "random" and p.network.contact_duration_days > 0:
        info["lasting_contacts"] = True         # the run delivers less than its R0 there (params/r0.py)
    if "beta" in interval:
        info["r0_low"], info["r0_high"] = (round(r0_before * v / base, 4) for v in interval["beta"])
        info["interval_method"], info["interval_df"] = "curvature", int(df)
        level = lambda observed: float(np.sum(np.square(observed)) / max(np.sum(observed), 1e-9))
        near = [name for name, size in (("cases", "dispersion"), ("deaths", "deaths_dispersion"))
                if best.get(size, 0.0) >= NEAR_CURVE["size"] and level(np.asarray(compared[OUTCOME[name]][0], dtype=float)) >= NEAR_CURVE["level"]]
        if near:
            info["near_curve"] = near       # the counts lie on the curve: the interval is narrow, and chance in the epidemic is not in it
    if interval_note:
        info["interval_note"] = interval_note
    if c.fit_reporting_rate:
        info["fitted"].append("reporting_rate")
        out.run.calibration.reporting_rate = info["reporting_rate"]
        if "reporting_rate" in interval:
            info["reporting_rate_low"], info["reporting_rate_high"] = (round(v, 4) for v in interval["reporting_rate"])
    if c.fit_seed:
        seed = best["seed"]
        info["fitted"].append("seed")
        info["seed"] = seed
        if "seed" in interval:
            info["seed_low"], info["seed_high"] = interval["seed"]
        if runs_as_agents(p) and seed * p.run.n_agents < 1:        # under one agent would mostly seed nobody
            seed = 1.0 / p.run.n_agents
            info["seed_raised_to"] = seed
        out.disease.seed.mode, out.disease.seed.value = "fraction", float(seed)
    if c.fit_death_delay:
        info["fitted"].append("death_delay")
        out.run.calibration.death_delay_days = round(death_delay, 2)
        out.run.calibration.death_delay_sd_days = round(death_delay * c.death_delay_cv(), 2)
    last = sim_days(q.run.sim_dur_years) - c.days()
    if c.fit_start:
        info["fitted"].append("start_day")
        info["start_searches"] = searches
        if cut:
            info["start_search_cut"] = True
        out.run.calibration.start_day = int(start_day)
    info["at_bound"] = [name for par, name in (("beta", "r0"), ("reporting_rate", "reporting_rate"), ("seed", "seed"), ("death_delay", "death_delay")) if par in rows and (par == "beta" or name in info["fitted"]) and edge(rows[par])]
    if c.fit_start and last > 0 and start_day in (0, last):
        info["at_bound"].append("start_day")
    info["at_bound"] += _scattered(best)
    if lost:
        info["no_fit"] = lost       # the series whose counts the curve does not follow: the R0 is not fitted to them
    # what the R0 is read with (test on real counts, 2026-12-12): the time from one infection to the next in the model fitted,
    # which turns the counts' growth into an R0, and with people immune at the start the R there, which is what the counts fix
    # (the immune share as the scenario has it at the start: a vaccine given as an intervention on day 0 is not in it)
    info["generation_days"] = round(generation_days(q.disease, MAX_STAGES), 1)
    share = r_start(q) / r0_before if r0_before > 0 else 1.0
    if share < 0.999:
        info["r_start"] = round(r0 * share, 4)
        if "r0_low" in info:
            info["r_start_low"], info["r_start_high"] = round(info["r0_low"] * share, 4), round(info["r0_high"] * share, 4)
    info["days"] = [int(start_day + i * c.period_days) for i in range(c.points())]
    # the cases under the names they have had since the first design; the deaths with "deaths_" before each
    for name, pre in (("cases", ""), ("deaths", "deaths_")):
        if getattr(c, name) is None:
            continue
        skip = c.model_copy(update={"start_day": int(start_day)}).skipped(name, q.disease.seed.day)
        observed, expected = compared[OUTCOME[name]]            # the periods fitted
        whole = _by_period(fit.sim, c, int(start_day), name)    # every period: what the model has in those left out too
        assert len(expected) == c.points() - skip and np.allclose(whole[skip:], expected, rtol=1e-6, atol=1e-6), "the fit's periods are not the counts' periods"
        info[f"{pre}dispersion"] = round(best["dispersion" if name == "cases" else "deaths_dispersion"], 3)
        info[f"{pre}observed"] = [float(v) for v in getattr(c, name)]
        info[f"{pre}expected"] = [round(float(v), 3) for v in whole]
        if skip:
            info[f"{pre}skipped"] = skip
        own = (band or {}).get(name)
        if own is not None:         # never outside the fitted curve it goes around; a period left out of the fit has that curve alone
            low, high = np.minimum(own[0], whole), np.maximum(own[1], whole)
            info[f"{pre}expected_low"], info[f"{pre}expected_high"] = ([round(float(v), 3) for v in list(whole[:skip]) + list(row[skip:])] for row in (low, high))
        error = _error(observed, expected)
        info[f"{pre}error"] = round(error, 4) if error is not None else None
    if c.cases is not None:
        info["case_delay_days"] = c.case_delay_days
        if c.case_delay_sd_days is not None:
            info["case_delay_sd_days"] = c.case_delay_sd_days
    if c.deaths is not None:
        info["death_reporting_rate"] = c.death_reporting_rate
        after = out.run.calibration                 # as fitted, when it was
        info["death_delay_days"] = after.death_delay_days
        if after.death_delay_sd_days is not None:
            info["death_delay_sd_days"] = after.death_delay_sd_days
        if p.disease.model == "seiar" and p.disease.p_asymp > 0:
            info["deaths_of_symptomatic"] = True        # only the people with symptoms can die there: p_death is not of all infections
    draws = None
    # (whether it runs as agents is asked of the fitted parameters: the fit moves the R0 and the seed, which the mode can turn on)
    if zs is not None and not runs_as_agents(out):
        draws = [{"beta": clamp_beta(q.disease.beta * float(np.exp(z[0]))), "seed": float(np.exp(z[keys.index("seed")])) if c.fit_seed else None} for z in zs]
    return out, info, draws
