"""Calibration (design of 2026-12-08): the R0 fitted to reported cases over time with Starsim's sim.fit(), on a compartmental model."""
import numpy as np
import pytest
import starsim as ss

from epichat.params import r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.calibrate import calibrate, stand_in
from epichat.sim.replicates import run_replicates

GAMMA = lambda mean: {"mean_days": mean, "sd_days": 0.3 * mean, "dist": "gamma"}


def scenario(target_r0, n=200_000, seed=None, run=None, **parts):
    p = SimParamsV2.model_validate({
        "schema_version": 2,
        "disease": {"model": "seir", "dur_inf": GAMMA(6), "dur_exp": GAMMA(3), "seed": seed or {"mode": "fraction", "value": 0.0005, "day": 0}},
        "run": {"n_agents": n, "solver": "ode", "sim_dur_years": 0.5, **(run or {})}, **parts})
    return r0.with_r0(p, target_r0)


def weekly_cases(target_r0=1.8, rate=0.3, weeks=20, skip=0, noise=None):
    """The reported cases of a compartmental epidemic by week, exact or with negative binomial noise."""
    sim = build_sim(scenario(target_r0), observe=dict(rate=ss.par(rate, name="reporting_rate"), likelihood=ss.poisson(), seed=None))
    sim.run()
    cases = np.asarray(sim.results.seir.cases.values)[skip:skip + weeks * 7].reshape(-1, 7).sum(axis=1)
    if noise:
        cases = np.random.default_rng(3).negative_binomial(noise, noise / (noise + np.maximum(cases, 1e-9)))
    return [float(v) for v in cases]


EXACT = weekly_cases()
cal = lambda **kw: {"cases": EXACT, "reporting_rate": 0.3, "interval": False, **kw}


def test_the_r0_is_recovered_from_weekly_cases_and_written_into_the_parameters():
    p = scenario(3.0, run={"calibration": cal()})
    out, info = calibrate(p)
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["r0_before"] == pytest.approx(3.0)
    assert r0.approx_r0(out) == pytest.approx(info["r0"], abs=1e-3)
    assert info["fitted"] == ["r0"] and info["converged"] and info["at_bound"] == [] and info["stand_in"] is None
    assert info["days"][:3] == [0, 7, 14] and info["observed"] == EXACT
    assert info["error"] < 0.02 and info["expected"] == pytest.approx(EXACT, rel=0.05)
    assert "r0_low" not in info and out.run.calibration == p.run.calibration


def test_a_scenario_without_a_calibration_is_left_alone():
    p = scenario(2.0)
    assert calibrate(p) == (p, None)


def test_a_fit_without_a_search_or_an_interval_times_the_fit_alone():
    _, info = calibrate(scenario(3.0, run={"calibration": cal()}))
    assert list(info["seconds"]) == ["fit"] and info["seconds"]["fit"] > 0 and "interval_method" not in info


def test_the_interval_holds_the_true_r0_of_noisy_counts():
    p = scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}})
    _, info = calibrate(p)
    assert info["r0_low"] < info["r0"] < info["r0_high"]
    assert info["r0_low"] - 0.03 < 1.8 < info["r0_high"] + 0.03 and info["r0_high"] - info["r0_low"] < 0.3
    assert len(info["expected_low"]) == len(info["expected_high"]) == 20 and info["interval_method"] == "curvature" and info["interval_df"] == 19
    assert 3 < info["dispersion"] < 40


def test_the_seed_is_fitted_with_the_r0():
    p = scenario(3.0, seed={"mode": "fraction", "value": 0.005, "day": 0}, run={"calibration": cal(fit_seed=True)})
    out, info = calibrate(p)
    assert info["fitted"] == ["r0", "seed"] and info["seed"] == pytest.approx(0.0005, rel=0.1) and info["r0"] == pytest.approx(1.8, abs=0.02)
    assert out.disease.seed.mode == "fraction" and out.disease.seed.value == pytest.approx(info["seed"])


def test_the_reporting_rate_is_fitted_with_the_r0_and_kept_in_the_calibration():
    p = scenario(3.0, run={"calibration": cal(fit_reporting_rate=True, reporting_rate=0.9)})
    out, info = calibrate(p)
    assert info["fitted"] == ["r0", "reporting_rate"] and info["reporting_rate"] == pytest.approx(0.3, abs=0.03)
    assert out.run.calibration.reporting_rate == info["reporting_rate"]


def test_the_start_day_is_found_when_the_counts_begin_after_the_run_does():
    p = scenario(3.0, run={"calibration": {"cases": weekly_cases(skip=21, weeks=16), "reporting_rate": 0.3, "interval": False, "fit_start": True}})
    out, info = calibrate(p)
    assert abs(info["start_day"] - 21) <= 2 and info["r0"] == pytest.approx(1.8, abs=0.05)
    assert out.run.calibration.start_day == info["start_day"] and info["days"][0] == info["start_day"] and "start_day" in info["fitted"]


def test_the_start_day_search_ranks_the_days_with_lighter_fits_and_the_interval_is_made_on_the_day_found(monkeypatch):
    """Test run of 2026-12-11: with a death delay fitted too, nine fits of the search took 74 seconds and the search was cut; the
    sampler was 20 of a simple fit's 21 seconds."""
    from epichat.sim import calibrate as module

    real, made = module._fit, []

    def recorded(q, c, start_day, start, method="nelder-mead", **kw):
        made.append((method, start_day, kw, dict(start)))
        return real(q, c, start_day, start, method=method, **kw)

    monkeypatch.setattr(module, "_fit", recorded)
    loglik, read_on = module._minus_loglik, []
    monkeypatch.setattr(module, "_minus_loglik", lambda q, c, start_day, at: (read_on.append(start_day), loglik(q, c, start_day, at))[1])
    p = scenario(3.0, run={"calibration": {"cases": weekly_cases(skip=21, weeks=16), "reporting_rate": 0.3, "fit_start": True}})
    _, info = calibrate(p)
    assert info["start_day"] == 21 and info["r0"] == pytest.approx(1.8, abs=0.02) and "start_search_cut" not in info
    # what each stage took, for whoever looks into a slow fit (retest of 2026-12-11)
    assert list(info["seconds"]) == ["search", "fit", "interval"] and all(took >= 0 for took in info["seconds"].values())
    assert info["seconds"]["search"] > info["seconds"]["fit"] > 0
    search, full = made[:-1], made[-1]
    assert info["start_searches"] == len({day for _, day, _, _ in search})
    grid = [kw for _, _, kw, _ in search if "scan" not in kw]
    between = [(day, kw, start) for _, day, kw, start in search if "scan" in kw]
    # a day of the grid: one search from the best point of the scan; a day between two: one search from where the neighbor ended
    # (each stops at RANKING, looser than the full fit: it only has to rank the days)
    assert module.RANKING == {"xatol": 1e-2, "fatol": 1e-1}
    assert grid and all(kw == {"restarts": 1, **module.RANKING} for kw in grid)
    assert between and all(kw == {"restarts": 1, "scan": 0, **module.RANKING} and start["scale"] != 1.0 for _, kw, start in between)
    assert {21, 20, 22} <= {day for day, _, _ in between}                      # the days beside the best, fitted again from where it ended
    # the best day is then fitted in full, from where the search's own fit of it ended; nothing is fitted after it
    assert full[:3] == ("nelder-mead", 21, {}) and full[3]["scale"] == pytest.approx(1.8 / 3.0, rel=0.02)
    # the interval is made on that day, and the start day counts among the values fitted to the 16 counts
    assert info["converged"] and info["r0_low"] < info["r0"] < info["r0_high"] and info["interval_df"] == 14
    assert read_on == [21] * 5                      # one value: the best fit, and twice the 2 runs of its second derivative


def test_the_interval_is_read_from_the_curvature_of_the_likelihood_with_the_rest_held(monkeypatch):
    """Study of 2026-12-13: Starsim's MCMC took 6,000 to 8,000 runs for the interval that the curvature of the log-likelihood
    at the best fit gives in 9, so a slow model had none that settled. The dispersions, a fitted delay and the start day are
    held where the fit ended."""
    from epichat.sim import calibrate as module

    real, read = module._minus_loglik, []

    def recorded(q, c, start_day, at):
        read.append(dict(at))
        return real(q, c, start_day, at)

    monkeypatch.setattr(module, "_minus_loglik", recorded)
    fit, made = module._fit, []

    def fitted(q, c, start_day, start, method="nelder-mead", **kw):
        made.append(method)
        return fit(q, c, start_day, start, method=method, **kw)

    monkeypatch.setattr(module, "_fit", fitted)
    noisy = scenario(3.0, seed={"mode": "fraction", "value": 0.005, "day": 0}, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3, "fit_seed": True}})
    _, info = calibrate(noisy)
    assert made == ["nelder-mead"]                                             # the search, and no sampler after it
    # two values: the best fit once, and twice the 8 runs of their second derivatives (a first step, then each value's own spread)
    assert len(read) == 1 + 2 * 8
    assert all(at["hold"] == ("dispersion", "deaths_dispersion") and at["hold_delay"] and at["dispersion"] == pytest.approx(info["dispersion"], abs=1e-3) for at in read)
    assert len({at["scale"] for at in read}) > 1 and len({at["seed"] for at in read}) > 1 and len({at["rate"] for at in read}) == 1
    assert 3 < info["dispersion"] < 40 and info["interval_method"] == "curvature" and info["interval_df"] == 18 and "near_curve" not in info
    assert info["r0_low"] - 0.05 < 1.8 < info["r0_high"] + 0.05 and info["seed_low"] < 0.0005 < info["seed_high"]
    assert "interval_converged" not in info and "interval_draws" not in info and "interval_at_dispersion" not in info
    # one value: 1 + 2 * 2 runs
    read.clear()
    _, info = calibrate(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}}))
    assert len(read) == 5 and info["interval_df"] == 19 and info["r0_low"] < info["r0"] < info["r0_high"]


def test_the_interval_uses_students_t_for_the_counts_less_the_values_fitted(monkeypatch):
    """Study of 2026-12-13: the truth was inside the 95% interval in 90% of series, and in 82% with 6 counts: the scatter
    fitted to a few counts is too small, and 1.96 is for a scatter that is known. With t the same interval held it in 92%."""
    from scipy import stats

    from epichat.sim import calibrate as module

    monkeypatch.setattr(module, "_covariance", lambda f, z0, room: np.array([[0.01 ** 2]]))       # the log of the R0 known to 1%
    for weeks, df in ((20, 19), (6, 5)):
        _, info = calibrate(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0, weeks=weeks), "reporting_rate": 0.3}}))
        reach = float(stats.t.ppf(0.975, df)) * 0.01
        assert info["interval_df"] == df and reach > 1.96 * 0.01
        assert info["r0_low"] == pytest.approx(info["r0"] * np.exp(-reach), abs=2e-4) and info["r0_high"] == pytest.approx(info["r0"] * np.exp(reach), abs=2e-4)
    # the seed fitted too takes one more count; an interval never leaves the range searched
    monkeypatch.setattr(module, "_covariance", lambda f, z0, room: np.diag([0.01 ** 2, 0.1 ** 2]))
    _, info = calibrate(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0, weeks=6), "reporting_rate": 0.3, "fit_seed": True}}))
    assert info["interval_df"] == 4 and info["seed_low"] == pytest.approx(info["seed"] * np.exp(-float(stats.t.ppf(0.975, 4)) * 0.1), rel=1e-3)
    monkeypatch.setattr(module, "_covariance", lambda f, z0, room: np.array([[9.0]]))
    _, info = calibrate(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}}))
    assert info["r0_low"] == pytest.approx(module.R0_BOUNDS[0], abs=1e-3) and info["r0_high"] == pytest.approx(module.R0_BOUNDS[1], abs=1e-3)


def test_the_covariance_is_the_inverse_of_the_curvature_and_none_where_there_is_no_minimum():
    from epichat.sim.calibrate import STEP, _covariance, _hessian as module_hessian

    assert STEP == dict(first=0.02, least=0.002, most=0.1)
    z0, far = np.array([0.3, -2.0]), np.array([5.0, 5.0])
    bowl = np.array([[2500.0, 300.0], [300.0, 40.0]])           # a parabola: its curvature is the same at every step
    calls = []

    def parabola(z):
        calls.append(np.array(z))
        return 7.0 + 0.5 * (z - z0) @ bowl @ (z - z0)

    assert _covariance(parabola, z0, far) == pytest.approx(np.linalg.inv(bowl), rel=1e-6)
    assert len(calls) == 17
    # the first step is 0.02 along each value; the second is along the directions of the curvature, each by its own standard
    # deviation, kept between the least and the most (coverage rerun, 2026-12-13: along the values themselves, two that the
    # counts tie together were stepped out of their valley, and a quarter of very noisy fits lost their interval)
    moved = np.array(calls[1:]) - z0
    curved, directions = np.linalg.eigh(bowl)
    assert np.abs(moved[:8]).max(axis=0) == pytest.approx([0.02, 0.02])
    assert np.abs(moved[8:] @ directions).max(axis=0) == pytest.approx(np.clip(1 / np.sqrt(curved), 0.002, 0.1))
    # a narrow slanted valley whose walls steepen away from the floor: read along the values by their whole spread it is no
    # minimum (the second derivative across the floor comes out too large for the others), read along its directions it is one
    valley = np.array([[650.0, -80.0], [-80.0, 10.7]])
    across = np.linalg.eigh(valley)[1][:, 1]
    steep = lambda z: 0.5 * (z - z0) @ valley @ (z - z0) + 2e4 * ((z - z0) @ across) ** 4
    spread = np.clip(np.sqrt(np.diag(np.linalg.inv(valley))), 0.002, 0.1)
    assert np.linalg.eigvalsh(module_hessian(steep, z0, 0.0, spread)).min() < 0
    assert np.sqrt(np.diag(_covariance(steep, z0, far))) == pytest.approx(np.sqrt(np.diag(np.linalg.inv(valley))), rel=0.25)
    # no step goes past the room a value has before its bound
    calls.clear()
    _covariance(parabola, z0, np.array([0.004, 5.0]))
    assert np.abs(np.array(calls) - z0)[:, 0].max() == pytest.approx(0.004)
    # a ridge (a direction the counts do not pin down), a saddle, and a likelihood that is not finite: no interval
    assert _covariance(lambda z: 0.5 * 100.0 * (z[0] - 0.3) ** 2, z0, far) is None
    assert _covariance(lambda z: (z[0] - 0.3) ** 2 - (z[1] + 2.0) ** 2, z0, far) is None
    assert _covariance(lambda z: float("inf") if z[0] > 0.3 else 0.0, z0, far) is None
    # (review, 2026-12-13) a real ridge is not an exact zero: bending down by a hair it has no interval, and bending up by a
    # hair it has one as wide as that says, which the range searched then cuts
    assert _covariance(lambda z: 50.0 * (z[0] - 0.3) ** 2 - 5e-5 * (z[1] + 2.0) ** 2, z0, far) is None
    assert np.diag(_covariance(lambda z: 50.0 * (z[0] - 0.3) ** 2 + 5e-5 * (z[1] + 2.0) ** 2, z0, far)) == pytest.approx([0.01, 1e4], rel=1e-3)


def test_no_interval_when_the_likelihood_has_no_curvature_to_read(monkeypatch):
    from epichat.sim import calibrate as module

    monkeypatch.setattr(module, "_covariance", lambda f, z0, room: None)
    out, info, draws = module.calibrate_with_draws(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}}))
    assert info["interval_note"] == "flat" and "r0_low" not in info and "expected_low" not in info and draws is None and "interval" in info["seconds"]


def test_counts_that_lie_on_the_curve_are_flagged_beside_their_interval():
    """Study of 2026-12-13: counts taken from runs as agents, every infection counted, lie on a smooth curve (a size of 100 to
    1,000), and the interval, which has the distance from the curve as its only uncertainty, held the true R0 in 45 to 57% of
    series: chance in the epidemic itself is not in it. With counts scattered as reported ones are (a size of 5) it held it
    in 85 to 88%."""
    from epichat.sim import calibrate as module

    assert module.NEAR_CURVE == dict(size=100.0, level=100.0)
    _, info = calibrate(scenario(3.0, run={"calibration": {"cases": weekly_cases(), "reporting_rate": 0.3}}))
    assert info["dispersion"] > 990 and info["near_curve"] == ["cases"]
    assert info["r0_low"] < info["r0"] < info["r0_high"] and info["r0_high"] - info["r0_low"] < 0.02 and info["r0"] == pytest.approx(1.8, abs=0.02)
    # without an interval there is nothing to flag
    assert "near_curve" not in calibrate(scenario(3.0, run={"calibration": cal()}))[1]
    # (review, 2026-12-13) small counts reach that size too, since nothing in them shows a scatter beyond the chance in
    # counting, but they do not lie on the curve (at 5 a week that chance alone is 45% of the count): not flagged
    few = [float(round(v)) for v in weekly_cases(rate=0.0005)]
    _, info = calibrate(scenario(3.0, run={"calibration": {"cases": few, "reporting_rate": 0.0005}}))
    assert max(few) < 40 and info["dispersion"] >= 100 and "r0_low" in info and "near_curve" not in info


def test_no_interval_when_there_are_no_more_counts_than_values_fitted_to_them():
    """Review of 2026-12-13: 4 counts of which a delay leaves 3, with the R0, the seed and the reporting rate fitted to them, got
    an interval with one count to spare that it did not have."""
    three = {"cases": weekly_cases(weeks=4), "reporting_rate": 0.3, "case_delay_days": 7, "fit_seed": True, "fit_reporting_rate": True}
    from epichat.sim.calibrate import calibrate_with_draws

    out, info, draws = calibrate_with_draws(scenario(3.0, run={"calibration": three}))
    assert info["skipped"] == 1 and info["interval_note"] == "too_few" and "r0_low" not in info and "interval_df" not in info and draws is None
    # one count more and there is one
    _, info = calibrate(scenario(3.0, run={"calibration": {**three, "cases": weekly_cases(weeks=5)}}))
    assert info.get("interval_note") in (None, "at_bound", "flat") and info.get("interval_df", 1) == 1


@pytest.mark.parametrize("immune", [{"past_infection_frac": 0.9}, {"past_infection_frac": 0.95, "past_infection_min_age": 5}])
def test_the_immune_share_follows_the_seed_the_fit_moves(monkeypatch, immune):
    """Review of 2026-12-13: the immune are a share of the people not seeded, and that share stayed at the seed the fit started
    from while the search moved the seed, so the search fitted another model than the one run at the fitted seed, and than the
    one the interval is read on: with 90% immune and the seed fitted from 0.05% to 0.7%, an R0 of 17.0 (15.3 to 18.9) for a
    true 15."""
    from epichat.sim import calibrate as module

    def measles_like(target, seed, calibration=None):
        p = scenario(target, seed={"mode": "fraction", "value": seed, "day": 0}, run={"calibration": calibration} if calibration else None)
        return r0.with_r0(p.model_copy(update={"disease": p.disease.model_copy(update=immune)}), target)

    truth = measles_like(15.0, 0.008, {"cases": [1.0] * 16, "reporting_rate": 0.3})
    at = dict(scale=1.0, rate=0.3, dispersion=10.0, deaths_dispersion=10.0, seed=0.008, death_delay=1.0, hold=("dispersion", "deaths_dispersion"))
    curve = module._by_period(module._run_at(stand_in(truth), truth.run.calibration, 0, at), truth.run.calibration, 0, "cases")
    counts = [float(v) for v in np.random.default_rng(2).negative_binomial(10, 10 / (10 + np.maximum(curve, 1e-9)))]
    fit, loglik, found, read = module._fit, module._minus_loglik, [], []

    def fitted(*args, **kw):
        found.append(fit(*args, **kw))
        return found[-1]

    monkeypatch.setattr(module, "_fit", fitted)
    monkeypatch.setattr(module, "_minus_loglik", lambda *args: (read.append(loglik(*args)), read[-1])[1])
    _, info = calibrate(measles_like(12.0, 0.0005, {"cases": counts, "reporting_rate": 0.3, "fit_seed": True}))
    # the model rebuilt at the fitted values is the one the search ended on: the same likelihood, to the last digits
    assert read[0] == pytest.approx(float(found[-1][0].objective), abs=1e-4)
    assert info["r0_low"] < 15.0 < info["r0_high"] and info["seed"] == pytest.approx(0.008, rel=0.3)


def test_a_fit_whose_curve_does_not_follow_the_counts_is_flagged_by_its_dispersion():
    """Test on real counts, 2026-12-12: measles in Consett (England, 38,000 people) in 1948, fitted with nobody immune and every
    infection reported, ended with the dispersion at the smallest size the search tries and nothing flagged. A wave that turns
    with half a percent infected is not one this model has, and the fit says so by allowing the counts any scatter."""
    consett = [0, 0, 2, 0, 3, 0, 1, 0, 2, 4, 2, 4, 7, 34, 35, 22, 18, 75, 43, 47, 44, 63, 49, 17, 19, 16, 1, 2, 0, 1, 1, 1, 1, 1, 4, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    from epichat.sim.calibrate import calibrate_with_draws

    p = scenario(3.0, n=38_000, run={"sim_dur_years": 1.1, "calibration": {"cases": consett, "fit_seed": True}})
    _, info, draws = calibrate_with_draws(p)
    assert info["dispersion"] == pytest.approx(0.5, abs=0.005) and "dispersion" in info["at_bound"] and info["error"] > 1
    # no interval is made for a curve that does not follow the counts, and so no band for the run (review: with the scatter
    # held at the most there is, a sampler gave this fit 0.91 to 1.00, called settled)
    assert info["interval_note"] == "no_fit" and "r0_low" not in info and "interval_method" not in info and draws is None
    assert list(info["seconds"]) == ["fit"] and "expected_low" not in info and info["no_fit"] == ["cases"]
    # a curve the counts lie on ends at the largest size, which is no such sign
    _, exact = calibrate(scenario(3.0, run={"calibration": cal()}))
    assert exact["dispersion"] > 990 and exact["at_bound"] == [] and "no_fit" not in exact


def test_a_curve_further_from_the_counts_than_their_mean_is_not_fitted_whatever_its_dispersion():
    """Retest on production, 2026-12-12: measles in Niamey (Niger, 750,000 people) in 2003-4, fitted with the defaults, ended on
    a curve 21 times the mean count away with the dispersion at 0.57, just above the smallest size, so nothing marked the R0 as
    not fitted. A plain model of the same counts follows their rise and overshoots their fall (1.2 times away, a dispersion of
    1.0, the search converged): the dispersion alone does not say that a curve does not follow the counts."""
    from types import SimpleNamespace

    from epichat.sim import calibrate as module
    from epichat.sim.calibrate import calibrate_with_draws

    niamey = [23, 29, 71, 90, 136, 214, 301, 961, 1354, 1996, 1768, 1769, 1540, 457, 170, 50]
    p = r0.with_r0(SimParamsV2.model_validate({
        "schema_version": 2,
        "disease": {"model": "seir", "dur_inf": {"mean_days": 8, "sd_days": 2.4, "dist": "gamma"}, "dur_exp": {"mean_days": 12, "sd_days": 3.5, "dist": "gamma"},
                    "seed": {"mode": "fraction", "value": 0.0005, "day": 0}},
        "run": {"n_agents": 750_000, "solver": "ode", "sim_dur_years": 1.0, "calibration": {"cases": niamey, "period_days": 14, "fit_seed": True}}}), 15)
    _, info, draws = calibrate_with_draws(p)
    assert info["error"] > 1 and "dispersion" not in info["at_bound"]
    assert info["no_fit"] == ["cases"] and info["interval_note"] == "no_fit" and "r0_low" not in info and draws is None and list(info["seconds"]) == ["fit"]

    # the rule itself: each series by its own counts, and sparse counts left alone (chance takes them that far from a right curve)
    assert module.NO_FIT == dict(error=1.0, level=10.0)
    both = SimpleNamespace(cases=[1], deaths=[1])
    lost = lambda cases, deaths, best=None: module._lost(best or {}, {"cases": cases, "reported_deaths": deaths}, both)
    near, far = ([40, 80, 160, 80], [50, 90, 140, 70]), ([40, 80, 160, 80], [130, 170, 250, 190])    # 0.14 and 1.06 of the mean count away
    assert module._error(*near) == pytest.approx(0.139, abs=0.001) and module._error(*far) == pytest.approx(1.056, abs=0.001)
    assert lost(near, near) == [] and lost(far, near) == ["cases"] and lost(near, far) == ["deaths"] and lost(far, far) == ["cases", "deaths"]
    sparse = ([0, 2, 9, 1], [8, 9, 12, 9])                                                              # 2.2 away at a level of 7: not judged
    assert module._error(*sparse) > 2 and lost(near, sparse) == []
    # quiet periods around a wave do not make it sparse (review: Consett's 53 weeks have a mean of 9.8): a mean of 8 here
    padded = ([0] * 20 + far[0] + [0] * 20, [10] * 20 + far[1] + [10] * 20)
    assert np.mean(padded[0]) < 10 and module._error(*padded) == pytest.approx(2.167, abs=0.001) and lost(padded, near) == ["cases"]
    # the edges: exactly the mean count away is not past it (a curve of twice the counts, or of nothing), and a level of 10 is judged
    assert module._error([20, 20], [40, 40]) == 1.0 and lost(([20, 20], [40, 40]), near) == [] and lost(([20, 20], [0, 0]), near) == []
    assert lost(([10, 10], [25, 25]), near) == ["cases"] and lost(([9, 9], [25, 25]), near) == []
    assert lost(near, near, {"deaths_dispersion": 0.5}) == ["deaths"] and lost(near, sparse, {"dispersion": 0.502, "deaths_dispersion": 3.0}) == ["cases"]
    assert module._lost({"deaths_dispersion": 0.5}, {"cases": far}, SimpleNamespace(cases=[1], deaths=None)) == ["cases"]
    assert module._error([0, 0], [1, 2]) is None


def test_the_record_says_what_the_r0_was_read_with():
    """Test on real counts, 2026-12-12: the fitted R0 follows from the time between one infection and the next, and with people
    immune at the start the counts fix the R there (the R0 times the share susceptible), not the R0."""
    _, info = calibrate(scenario(3.0, run={"calibration": cal()}))
    # 3 days latent, then into an infectious period of mean 6 in 11 stages (sd 1.8): 3 × (1 + 1/11) = 3.27 days
    assert info["generation_days"] == 6.3 and "r_start" not in info
    of = lambda **disease: SimParamsV2.model_validate({"schema_version": 2, "disease": disease}).disease
    gamma = lambda mean, sd: {"mean_days": mean, "sd_days": sd, "dist": "gamma"}
    assert r0.generation_days(of(model="sir", dur_inf={"mean_days": 8, "dist": "constant"})) == 4.0
    assert r0.generation_days(of(model="sir", dur_inf=gamma(8, 8))) == 8.0
    # the model that is fitted lays a period out as 1 to 50 stages: a period the same for all is 50 of them, and a spread
    # above about 0.82 of the mean runs as an exponential (review: mean 5, sd 9 was said to give 10.6 days for the model's 5.0)
    assert r0.generation_days(of(model="sir", dur_inf={"mean_days": 8, "dist": "constant"}), 50) == pytest.approx(4.08)
    assert r0.generation_days(of(model="sir", dur_inf=gamma(5, 9))) == pytest.approx(10.6) and r0.generation_days(of(model="sir", dur_inf=gamma(5, 9)), 50) == 5.0
    assert r0.generation_days(of(model="sir", dur_inf=gamma(5, 4.2)), 50) == 5.0
    # a latent period that transmits brings the time forward: both periods weighed by what they pass on
    seir = dict(model="seir", dur_inf=gamma(6, 1.8), dur_exp=gamma(3, 0.9))
    assert r0.generation_days(of(**seir), 50) == pytest.approx(6.27, abs=0.01)
    assert r0.generation_days(of(**seir, rel_trans_exposed=1.0), 50) == pytest.approx(4.73, abs=0.01)
    assert r0.generation_days(of(**seir, rel_trans_exposed=0.5), 50) == pytest.approx(5.35, abs=0.01)
    # the counts of the first ten weeks (while few are immune) with half the people immune at the start: the same R at the
    # start, from twice the R0
    immune = scenario(3.0, run={"calibration": {"cases": EXACT[:10], "reporting_rate": 0.3}})
    immune = r0.with_r0(immune.model_copy(update={"disease": immune.disease.model_copy(update={"past_infection_frac": 0.5})}), 3.0)
    _, half = calibrate(immune)
    assert half["r_start"] == pytest.approx(half["r0"] * 0.5, abs=1e-3) and half["r_start_low"] == pytest.approx(half["r0_low"] * 0.5, abs=1e-3)
    assert half["r_start_low"] <= half["r_start"] <= half["r_start_high"]
    assert half["r_start"] == pytest.approx(1.8, abs=0.1) and half["r0"] == pytest.approx(3.6, abs=0.2)


def test_a_search_that_ran_out_of_time_before_the_days_beside_the_best_were_fitted_again_is_reported_as_cut(monkeypatch):
    """Review: the days beside the best are fitted again from where it ended; stopped short of that, the search is not complete."""
    from epichat.sim import calibrate as module

    sim = build_sim(scenario(1.8), observe=dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None))
    sim.run()
    last = 2
    n = module.sim_days(0.5) - last                                    # the counts can start on day 0, 1 or 2: the grid holds every day
    daily = [float(v) for v in np.asarray(sim.results.seir.cases.values)[:n]]
    setting = {"cases": daily, "period_days": 1, "reporting_rate": 0.3, "interval": False, "fit_start": True}
    real, made = module._fit, []

    def counted(*args, **kw):
        made.append(kw)
        if len(made) == last + 1:                                      # the last fit of the grid: the time runs out as the gaps close
            monkeypatch.setattr(module, "BUDGET_SECONDS", -1.0)
        return real(*args, **kw)

    monkeypatch.setattr(module, "_fit", counted)
    _, info = calibrate(scenario(3.0, run={"calibration": setting}))
    assert info["start_search_cut"] is True and info["start_searches"] == last + 1
    assert len(made) == last + 2 and made[-1] == {}                    # no day was fitted again; the best day was still fitted in full


def test_a_scenario_as_agents_is_fitted_on_the_people_the_counts_are_of_and_runs_at_the_fitted_r0():
    p = scenario(3.0, n=4000, seed={"mode": "count", "value": 2, "day": 0}, run={"solver": "abm", "calibration": cal(population=200_000)})
    q = stand_in(p)
    assert q.run.solver == "ode" and q.run.n_agents == 200_000 and q.disease.seed.mode == "fraction" and q.disease.seed.value == pytest.approx(0.0005)
    payload = run_replicates(p)
    info = payload["stats"]["calibration"]
    assert info["stand_in"] == "compartmental" and info["population"] == 200_000 and info["r0"] == pytest.approx(1.8, abs=0.01)
    assert payload["stats"]["solver"] == "abm"
    assert r0.approx_r0(SimParamsV2.model_validate(payload["effective_params"])) == pytest.approx(info["r0"], abs=1e-3)


def test_a_hybrid_network_is_fitted_as_well_mixed_contact_at_the_same_r0():
    p = scenario(3.0, n=4000, run={"solver": "abm", "calibration": cal(population=200_000)}, network={"network_type": "hybrid"})
    q = stand_in(p)
    assert q.network.network_type == "random" and r0.approx_r0(q) == pytest.approx(3.0, abs=1e-3)
    out, info = calibrate(p)
    assert info["stand_in"] == "well_mixed" and r0.approx_r0(out) == pytest.approx(info["r0"], abs=1e-3) and out.network.network_type == "hybrid"


def test_a_fitted_seed_under_one_agent_is_raised_to_one_agent():
    p = scenario(3.0, n=1000, run={"solver": "abm", "calibration": cal(population=200_000, fit_seed=True)})
    out, info = calibrate(p)
    assert info["seed"] < 0.001 and info["seed_raised_to"] == pytest.approx(0.001) and out.disease.seed.value == pytest.approx(0.001)


def test_a_measure_in_place_during_the_counts_is_part_of_the_fit():
    measure = [{"type": "transmission_reduction", "start_day": 40, "scale": 0.4}]
    sim = build_sim(scenario(2.5, interventions=measure), observe=dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None))
    sim.run()
    cases = [float(v) for v in np.asarray(sim.results.seir.cases.values)[:140].reshape(-1, 7).sum(axis=1)]
    _, info = calibrate(scenario(1.5, interventions=measure, run={"calibration": {"cases": cases, "reporting_rate": 0.3, "interval": False}}))
    assert info["r0"] == pytest.approx(2.5, abs=0.03)


def test_an_r0_at_the_search_bound_is_reported():
    falling = [float(v) for v in (900, 500, 260, 140, 70, 40, 20, 10)]
    _, info = calibrate(scenario(2.0, seed={"mode": "fraction", "value": 0.02, "day": 0}, run={"calibration": {"cases": falling, "interval": False}}))
    assert info["r0"] < 1 and isinstance(info["at_bound"], list)


@pytest.mark.parametrize("change, message", [
    ({"cases": [1, 2, 3]}, "at least 4"),
    ({"cases": [0, 0, 5, 9]}, "at least 3 periods with cases"),
    ({"cases": [5, -1, 5, 9]}, "0 or more"),
    ({"fit_seed": True, "fit_start": True}, "not both"),
    ({"cases": [5.0] * 30}, "past the end"),
    ({"start_day": 100}, "past the end"),
    ({"reporting_rate": 0}, "greater than 0"),
])
def test_the_schema_refuses_counts_it_cannot_fit(change, message):
    with pytest.raises(ValueError, match=message):
        scenario(2.0, run={"calibration": {**cal(), **change}})


def test_the_schema_refuses_a_calibration_beside_what_it_cannot_run_with():
    with pytest.raises(ValueError, match="not both"):
        scenario(2.0, run={"calibration": cal(), "fit": {"target": "attack_rate", "value": 0.3}})
    with pytest.raises(ValueError, match="seed.day must be 0"):
        scenario(2.0, seed={"mode": "fraction", "value": 0.001, "day": 5}, run={"calibration": cal(fit_seed=True)})
    with pytest.raises(ValueError, match="cannot delay a treatment"):
        scenario(2.0, n=5000, run={"solver": "abm", "calibration": cal()}, interventions=[{"type": "treatment", "delay_days": 2, "coverage": 0.5}])
    with pytest.raises(ValueError, match="layer 'all'"):
        scenario(2.0, n=5000, run={"solver": "abm", "calibration": cal()}, network={"network_type": "hybrid"},
                 interventions=[{"type": "contact_reduction", "layer": "school", "scale": 0.5}])
    with pytest.raises(ValueError, match="library disease"):
        SimParamsV2.model_validate({"schema_version": 2, "disease": {"library": "covid", "r0_target": 2.5}, "run": {"calibration": cal(), "sim_dur_years": 0.5}})
    assert scenario(2.0, run={"calibration": cal(fit_start=True, start_day=100)}).run.calibration.fit_start      # the start is searched for


# Review, 2026-12-08

def test_the_stand_in_has_the_seed_and_a_treatment_capacity_in_the_people_the_counts_are_of():
    p = scenario(2.0, n=10_000, seed={"mode": "count", "value": 1, "day": 0}, interventions=[{"type": "treatment", "coverage": 0.6, "capacity": 20}],
                 run={"solver": "abm", "calibration": cal(population=1_000_000, seed_people=5)})
    q = stand_in(p)
    assert q.disease.seed.value == pytest.approx(5e-6)             # the 5 people the user gave, not the one agent they were rounded to
    assert q.interventions[0].capacity == 2000                     # 20 agents a day are 2,000 people a day
    assert stand_in(scenario(2.0, n=10_000, seed={"mode": "count", "value": 3, "day": 0}, run={"solver": "abm", "calibration": cal(population=1_000_000)})).disease.seed.value == pytest.approx(3e-4)


def test_the_stand_in_has_the_imported_cases_in_the_people_the_counts_are_of():
    """Review, 2026-12-15: a run as agents holds them in agents a day; the fit is made on the people."""
    p = scenario(2.0, n=10_000, disease={"imports_per_day": 0.015}, run={"solver": "abm", "calibration": cal(population=2_000_000)})
    assert stand_in(p).disease.imports_per_day == pytest.approx(3.0)             # 0.015 agents a day at 200 people an agent
    same = scenario(2.0, n=10_000, disease={"imports_per_day": 3}, run={"calibration": cal()})
    assert stand_in(same).disease.imports_per_day == 3
    assert stand_in(scenario(2.0, n=10_000, run={"calibration": cal()})).disease.imports_per_day == 0


def test_the_stand_in_runs_only_to_the_end_of_the_counts():
    import time
    from epichat.sim.calibrate import _until
    late = [{"type": "transmission_reduction", "start_day": 300, "scale": 0.3}, {"type": "transmission_reduction", "start_day": 30, "scale": 0.1}]
    p = scenario(3.0, interventions=late, run={"sim_dur_years": 20, "calibration": cal()})
    short = _until(stand_in(p), 140)
    assert round(365 * short.run.sim_dur_years) == 140 and [i.start_day for i in short.interventions] == [30]
    began = time.time()
    _, info = calibrate(p)
    assert time.time() - began < 15 and info["converged"]


def test_a_model_too_slow_for_the_band_of_the_fit_keeps_its_interval(monkeypatch):
    """The band is 100 runs of the stand-in; when the first two say that fewer than 50 fit in its time, it is left out. The
    interval itself is a handful of runs."""
    from types import SimpleNamespace

    from epichat.sim import calibrate as module

    ticks = iter(range(10_000))
    monkeypatch.setattr(module, "time", SimpleNamespace(time=lambda: float(next(ticks))))      # every look at the clock is a second later
    runs = []
    real = module._run_at
    monkeypatch.setattr(module, "_run_at", lambda *a: runs.append(1) or real(*a))
    out, info, draws = module.calibrate_with_draws(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}}))
    assert info["r0_low"] < info["r0"] < info["r0_high"] and "expected_low" not in info and len(draws) == module.POSTERIOR_RUNS
    assert len(runs) == 5 + 2                                                  # the curvature of one value twice, and two runs of the band
    assert module.BAND == dict(runs=100, least=50, seconds=20.0)


def test_counts_beyond_the_people_and_a_seeding_after_the_counts_are_refused():
    with pytest.raises(ValueError, match="more than the 2,000 people"):
        calibrate(scenario(2.0, n=2000, run={"calibration": cal()}))
    with pytest.raises(ValueError, match=r"the seeding \(day 150\) is after the counts end \(day 140\)"):
        scenario(2.0, seed={"mode": "fraction", "value": 0.001, "day": 150}, run={"calibration": cal()})


def test_a_start_day_at_the_edge_of_the_search_is_reported():
    _, info = calibrate(scenario(3.0, run={"calibration": cal(fit_start=True)}))        # the counts do start on day 0
    assert info["start_day"] == 0 and "start_day" in info["at_bound"] and "start_search_cut" not in info


# --- deaths, the second series (2026-12-08) ---

def deadly(target_r0, run=None):
    p = SimParamsV2.model_validate({
        "schema_version": 2,
        "disease": {"model": "seir", "dur_inf": GAMMA(6), "dur_exp": GAMMA(3), "p_death": 0.01, "seed": {"mode": "fraction", "value": 0.0005, "day": 0}},
        "run": {"n_agents": 2_000_000, "solver": "ode", "sim_dur_years": 0.5, **(run or {})}})
    return r0.with_r0(p, target_r0)


def weekly_both(target_r0=1.8, rate=0.3, weeks=20):
    observe = dict(rate=ss.par(rate, name="reporting_rate"), likelihood=ss.poisson(), seed=None,
                   deaths=dict(rate=ss.par(1.0, name="death_reporting_rate"), likelihood=ss.poisson()))
    sim = build_sim(deadly(target_r0), observe=observe)
    sim.run()
    weekly = lambda values: [float(v) for v in np.asarray(values)[:weeks * 7].reshape(-1, 7).sum(axis=1)]
    return weekly(sim.results.seir.cases.values), weekly(sim.results.seir.reported_deaths.values)


CASES, DEATHS = weekly_both()


def test_the_r0_is_recovered_from_deaths_alone():
    out, info = calibrate(deadly(3.0, run={"calibration": {"deaths": DEATHS, "interval": False}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["series"] == ["deaths"]
    assert info["deaths_error"] < 0.02 and info["deaths_observed"] == DEATHS and "observed" not in info and "error" not in info
    assert len(info["deaths_expected"]) == len(info["days"]) == len(DEATHS) and info["death_reporting_rate"] == 1.0
    assert r0.approx_r0(out) == pytest.approx(1.8, abs=0.01)


def test_cases_and_deaths_are_fitted_together_and_each_has_its_curve_and_band():
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": CASES, "deaths": DEATHS, "reporting_rate": 0.3, "interval": True}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["series"] == ["cases", "deaths"]
    assert info["error"] < 0.02 and info["deaths_error"] < 0.02
    assert info["r0_low"] <= 1.8 <= info["r0_high"]
    for pre in ("", "deaths_"):
        assert len(info[f"{pre}expected_low"]) == len(info[f"{pre}expected_high"]) == len(CASES)


def test_the_deaths_pin_the_reporting_rate_of_the_cases():
    """With cases alone a fitted reporting rate is weakly identified; the deaths (a known share of the infections) fix the size."""
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": CASES, "deaths": DEATHS, "fit_reporting_rate": True, "reporting_rate": 0.8, "interval": False}}))
    assert info["reporting_rate"] == pytest.approx(0.3, abs=0.01) and info["r0"] == pytest.approx(1.8, abs=0.01)


def test_under_reported_deaths_are_scaled_by_their_reporting_rate():
    half = [d / 2 for d in DEATHS]
    out, info = calibrate(deadly(3.0, run={"calibration": {"deaths": half, "death_reporting_rate": 0.5, "interval": False}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["death_reporting_rate"] == 0.5


@pytest.mark.parametrize("change, message", [
    ({"cases": None, "deaths": None}, "needs cases, deaths or both"),
    ({"deaths": [1.0, 2.0, -1.0, 4.0]}, "deaths are counts"),
    ({"cases": None, "deaths": [0.0, 0.0, 1.0, 2.0]}, "at least 3 periods with deaths"),
    ({"deaths": DEATHS[:5]}, "they must be as many"),
    ({"cases": None, "deaths": DEATHS, "fit_reporting_rate": True}, "so it needs cases"),
])
def test_the_schema_refuses_deaths_it_cannot_fit(change, message):
    with pytest.raises(ValueError, match=message):
        deadly(2.0, run={"calibration": {"cases": CASES, "interval": False, **change}})


def test_deaths_need_a_disease_that_kills_and_cannot_exceed_the_people():
    with pytest.raises(ValueError, match="needs a disease that kills"):
        scenario(2.0, run={"calibration": {"deaths": DEATHS}})
    with pytest.raises(ValueError, match="the deaths add up to"):
        calibrate(deadly(2.0, run={"calibration": {"deaths": [d * 1000 for d in DEATHS], "interval": False}}))


def test_a_run_with_calibrated_deaths_carries_them_in_its_stats():
    payload = run_replicates(deadly(3.0, run={"calibration": {"deaths": DEATHS, "interval": False}}))
    assert payload["stats"]["calibration"]["series"] == ["deaths"]
    assert payload["effective_params"]["run"]["calibration"]["deaths"] == DEATHS and payload["effective_params"]["run"]["calibration"]["cases"] is None


def test_deaths_are_fitted_with_births_and_deaths_on():
    """Review, 2026-12-08: the model's own result "deaths" (births and deaths) clashed with the fitted outcome's name."""
    body = deadly(3.0, run={"calibration": {"deaths": DEATHS, "interval": False}}).model_dump()
    body["demographics"].update(use_demographics=True, birth_rate=30.0, death_rate=8.0)
    out, info = calibrate(SimParamsV2.model_validate(body))
    assert info["r0"] == pytest.approx(1.8, abs=0.05) and info["deaths_error"] < 0.1


def test_death_shares_of_zero_in_every_age_group_do_not_count_as_a_disease_that_kills():
    body = scenario(2.0).model_dump()
    body["disease"]["p_death_age"] = {"children": 0.0, "adults": 0.0, "elderly": 0.0}
    body["run"]["calibration"] = {"deaths": DEATHS}
    with pytest.raises(ValueError, match="needs a disease that kills"):
        SimParamsV2.model_validate(body)


# --- a delay from the model's death to the reported one (Starsim's ss.outcome(delay=)), 2026-12-08 ---

def late(days, weeks=20):
    """DEATHS and CASES of the same epidemic, with each death reported `days` later."""
    observe = dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None,
                   deaths=dict(rate=ss.par(1.0, name="death_reporting_rate"), likelihood=ss.poisson(), delay=ss.constant(ss.days(days))))
    sim = build_sim(deadly(1.8), observe=observe)
    sim.run()
    weekly = lambda values: [float(v) for v in np.asarray(values)[:weeks * 7].reshape(-1, 7).sum(axis=1)]
    return weekly(sim.results.seir.cases.values), weekly(sim.results.seir.reported_deaths.values)


LATE_CASES, LATE_DEATHS = late(14)


def test_a_delay_without_a_spread_moves_the_counts_by_that_many_days():
    """Starsim 4.0.0 reads a bare duration as the mean of an exponential, which spreads the counts; ours is said as a constant."""
    from epichat.sim.calibrate import _delay
    daily = lambda delay: np.asarray(build_sim(deadly(1.8), observe=dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None, delay=delay, deaths=None)).run().results.seir.cases.values)
    prompt, late8 = daily(None), daily(_delay(8, None))
    assert late8[:8].sum() == 0 and late8[8:100] == pytest.approx(prompt[:92], rel=1e-6)
    assert _delay(0, None) is None
    # part days land on the two days beside them, in the shares that keep the mean (review: as a constant 2.5 ran as 2, 0.4 as none)
    for days, early, late in ((2.5, 2, 3), (5.2, 5, 6), (0.4, 0, 1)):
        share = days - early
        mixed = (1 - share) * np.concatenate([np.zeros(early), prompt])[:100] + share * np.concatenate([np.zeros(late), prompt])[:100]
        assert daily(_delay(days, None))[:100] == pytest.approx(mixed, rel=0.02, abs=0.5), days
    spread = daily(_delay(8, 3))                                                    # with a spread: a gamma, some arrive early
    assert 0 < spread[4] < prompt[4] and spread.sum() == pytest.approx(late8.sum(), rel=1e-3)


def test_a_given_death_delay_recovers_the_r0_that_no_delay_gets_wrong():
    out, without = calibrate(deadly(3.0, run={"calibration": {"deaths": LATE_DEATHS, "interval": False}}))
    out, given = calibrate(deadly(3.0, run={"calibration": {"deaths": LATE_DEATHS, "death_delay_days": 14, "interval": False}}))
    assert given["r0"] == pytest.approx(1.8, abs=0.01) and given["deaths_error"] < 0.02 and given["death_delay_days"] == 14
    assert abs(without["r0"] - 1.8) > 0.05 and without["death_delay_days"] == 0


def test_cases_and_late_deaths_fit_together_once_the_delay_is_given():
    out, without = calibrate(deadly(3.0, run={"calibration": {"cases": LATE_CASES, "deaths": LATE_DEATHS, "reporting_rate": 0.3, "interval": False}}))
    out, given = calibrate(deadly(3.0, run={"calibration": {"cases": LATE_CASES, "deaths": LATE_DEATHS, "reporting_rate": 0.3, "death_delay_days": 14, "interval": False}}))
    assert without["deaths_error"] > 0.3
    assert given["r0"] == pytest.approx(1.8, abs=0.01) and given["deaths_error"] < 0.02 and given["error"] < 0.02


def test_a_delay_with_a_spread_is_a_gamma_and_fits():
    out, info = calibrate(deadly(3.0, run={"calibration": {"deaths": LATE_DEATHS, "death_delay_days": 14, "death_delay_sd_days": 3, "interval": False}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.03)


def spread_late(mean, sd, weeks=20):
    """DEATHS and CASES of the same epidemic, with each death reported after a gamma delay."""
    observe = dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None,
                   deaths=dict(rate=ss.par(1.0, name="death_reporting_rate"), likelihood=ss.poisson(), delay=ss.gamma(mean=ss.days(mean), std=ss.days(sd))))
    sim = build_sim(deadly(1.8), observe=observe)
    sim.run()
    weekly = lambda values: [float(v) for v in np.asarray(values)[:weeks * 7].reshape(-1, 7).sum(axis=1)]
    return weekly(sim.results.seir.cases.values), weekly(sim.results.seir.reported_deaths.values)


@pytest.mark.parametrize("mean, given", [(14, {}), (4, {}), (30, {}), (21, {"death_delay_days": 10, "death_delay_sd_days": 4})])
def test_the_delay_of_the_reported_deaths_is_fitted_from_the_gap_between_the_cases_and_the_deaths(mean, given):
    """Starsim 4.0.0 takes a delay as a parameter (its issue 1653). The spread keeps its share of the mean: half, or as given."""
    cv = 0.4 if given else 0.5
    cases, deaths = spread_late(mean, cv * mean)
    setting = {"cases": cases, "deaths": deaths, "reporting_rate": 0.3, "fit_death_delay": True, "interval": False, **given}
    out, info = calibrate(deadly(3.0, run={"calibration": setting}))
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["fitted"] == ["r0", "death_delay"] and "death_delay" not in info["at_bound"]
    assert info["death_delay_days"] == pytest.approx(mean, rel=0.03) and info["death_delay_sd_days"] == pytest.approx(cv * mean, rel=0.03)
    assert info["deaths_error"] < 0.03 and info["error"] < 0.02 and "deaths_skipped" not in info
    c = out.run.calibration                                                    # the run's own parameters carry what was found
    assert c.fit_death_delay and c.death_delay_days == info["death_delay_days"] and c.death_delay_sd_days == info["death_delay_sd_days"]


def test_a_fitted_delay_keeps_the_interval_of_the_r0_which_is_made_at_that_delay():
    cases, deaths = spread_late(14, 7)
    rng = np.random.default_rng(4)
    noisy = lambda counts: [float(v) for v in rng.negative_binomial(20, 20 / (20 + np.maximum(counts, 1e-9)))]
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": noisy(cases), "deaths": noisy(deaths), "reporting_rate": 0.3, "fit_death_delay": True}}))
    assert info["death_delay_days"] == pytest.approx(14, abs=3)
    assert info["r0_low"] < info["r0"] < info["r0_high"] and info["r0_high"] - info["r0_low"] < 0.2 and info["r0"] == pytest.approx(1.8, abs=0.06)
    assert info["interval_method"] == "curvature" and len(info["deaths_expected_low"]) == 20
    assert info["interval_df"] == 38                                          # 40 counts less the R0 and the delay
    assert "death_delay_low" not in info                                       # the delay is held in the interval: none of its own


def test_a_delay_is_fitted_with_the_start_day_for_counts_that_begin_mid_outbreak():
    """Review, 2026-12-11: with the seed fitted instead, the first deaths (of infections from before the run) pulled the delay
    down to 8 days for a true 21, with nothing flagged, so that pair is refused; the start day places the counts."""
    cases, deaths = spread_late(21, 10.5)
    setting = {"cases": cases[6:], "deaths": deaths[6:], "reporting_rate": 0.3, "fit_death_delay": True, "fit_start": True, "interval": False}
    out, info = calibrate(deadly(3.0, run={"calibration": setting}))
    assert info["start_day"] == pytest.approx(42, abs=2) and info["death_delay_days"] == pytest.approx(21, rel=0.1) and info["r0"] == pytest.approx(1.8, abs=0.03)
    assert info["fitted"] == ["r0", "death_delay", "start_day"] and info["deaths_error"] < 0.05


def test_a_fitted_delay_is_held_in_the_band_of_the_fit():
    cases, deaths = spread_late(14, 7)
    rng = np.random.default_rng(4)
    noisy = lambda counts: [float(v) for v in rng.negative_binomial(20, 20 / (20 + np.maximum(counts, 1e-9)))]
    payload = run_replicates(deadly(3.0, run={"calibration": {"cases": noisy(cases), "deaths": noisy(deaths), "reporting_rate": 0.3, "fit_death_delay": True}}))
    posterior = payload["stats"]["posterior"]
    assert posterior["of"] == ["r0"] and posterior["held"] == ["death_delay"] and posterior["n"] >= 50


def test_a_fitted_delay_at_the_edge_of_its_range_is_reported():
    """Deaths that come with the cases: the delay goes to its least (a day) and says so."""
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": CASES, "deaths": DEATHS, "reporting_rate": 0.3, "fit_death_delay": True, "interval": False}}))
    assert info["death_delay_days"] == pytest.approx(1.0, abs=0.05) and "death_delay" in info["at_bound"] and info["r0"] == pytest.approx(1.8, abs=0.02)


@pytest.mark.parametrize("change, message", [
    ({"death_delay_days": 5}, "so it needs deaths"),
    ({"cases": None, "deaths": DEATHS, "fit_death_delay": True}, "so it needs both"),
    ({"fit_death_delay": True}, "so it needs both"),
    ({"deaths": DEATHS, "fit_death_delay": True, "fit_seed": True}, "beside the start day, not beside the seed"),
    ({"deaths": DEATHS, "death_delay_days": 121}, "less than or equal to 120"),
    ({"deaths": DEATHS, "death_delay_sd_days": 3}, "the spread of a delay above 0"),
    ({"deaths": DEATHS, "death_delay_days": 5, "death_delay_sd_days": 11}, "at most twice"),
])
def test_the_schema_refuses_a_death_delay_it_cannot_use(change, message):
    with pytest.raises(ValueError, match=message):
        deadly(2.0, run={"calibration": {"cases": CASES, "interval": False, **change}})


# --- a delay from the infection to the reported case (2026-12-08) ---

def late_cases(days, weeks=20):
    """Cases and deaths of the same epidemic, each case reported `days` after its infection."""
    observe = dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None, delay=ss.constant(ss.days(days)),
                   deaths=dict(rate=ss.par(1.0, name="death_reporting_rate"), likelihood=ss.poisson(), delay=None))
    sim = build_sim(deadly(1.8), observe=observe)
    sim.run()
    weekly = lambda values: [float(v) for v in np.asarray(values)[:weeks * 7].reshape(-1, 7).sum(axis=1)]
    return weekly(sim.results.seir.cases.values), weekly(sim.results.seir.reported_deaths.values)


DELAYED_CASES, PROMPT_DEATHS = late_cases(8)


def test_a_given_case_delay_recovers_the_r0_that_no_delay_gets_wrong():
    out, without = calibrate(deadly(3.0, run={"calibration": {"cases": DELAYED_CASES, "reporting_rate": 0.3, "interval": False}}))
    out, given = calibrate(deadly(3.0, run={"calibration": {"cases": DELAYED_CASES, "reporting_rate": 0.3, "case_delay_days": 8, "interval": False}}))
    assert given["r0"] == pytest.approx(1.8, abs=0.01) and given["error"] < 0.02 and given["case_delay_days"] == 8
    assert abs(without["r0"] - 1.8) > 0.03 and without["case_delay_days"] == 0


def test_delayed_cases_and_deaths_fit_together_once_the_delay_is_given():
    both = {"cases": DELAYED_CASES, "deaths": PROMPT_DEATHS, "reporting_rate": 0.3, "interval": False}
    out, without = calibrate(deadly(3.0, run={"calibration": both}))
    out, given = calibrate(deadly(3.0, run={"calibration": {**both, "case_delay_days": 8, "case_delay_sd_days": 0.5}}))
    assert given["r0"] == pytest.approx(1.8, abs=0.02) and given["error"] < 0.05 and given["deaths_error"] < 0.05
    assert max(without["error"], without["deaths_error"]) > 2 * max(given["error"], given["deaths_error"])


@pytest.mark.parametrize("change, message", [
    ({"cases": None, "deaths": DEATHS, "case_delay_days": 5}, "so it needs cases"),
    ({"case_delay_days": 121}, "less than or equal to 120"),
    ({"case_delay_sd_days": 3}, "the spread of a delay above 0"),
    ({"case_delay_days": 5, "case_delay_sd_days": 11}, "at most twice"),
])
def test_the_schema_refuses_a_case_delay_it_cannot_use(change, message):
    with pytest.raises(ValueError, match=message):
        deadly(2.0, run={"calibration": {"cases": CASES, "interval": False, **change}})


# --- review, 2026-12-08: with a delay the model has no reports in its first days, so those periods are left out of the fit ---

def midway(delay, skip=4, weeks=14):
    """Weekly cases from four weeks into the outbreak, each reported after `delay`."""
    observe = dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None, delay=delay, deaths=None)
    sim = build_sim(deadly(1.8), observe=observe)
    sim.run()
    return [float(v) for v in np.asarray(sim.results.seir.cases.values)[skip * 7:(skip + weeks) * 7].reshape(-1, 7).sum(axis=1)]


@pytest.mark.parametrize("delay, setting, skipped", [
    (ss.constant(ss.days(8)), {"case_delay_days": 8}, 1),
    (ss.gamma(mean=ss.days(8), std=ss.days(3)), {"case_delay_days": 8, "case_delay_sd_days": 3}, 2),      # (gave R0 1.63 with every week fitted)
])
def test_counts_that_begin_mid_outbreak_fit_with_a_delay_and_a_fitted_seed(delay, setting, skipped):
    cases = midway(delay)
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": cases, "reporting_rate": 0.3, "fit_seed": True, "interval": False, **setting}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.03) and info["error"] < 0.02 and info["skipped"] == skipped
    assert len(info["expected"]) == len(info["observed"]) == len(cases) and info["observed"] == cases       # the chart keeps every period
    assert info["expected"][0] < 0.25 * cases[0]                                                           # what the model has in the one left out
    if "case_delay_sd_days" in setting:
        assert info["case_delay_sd_days"] == 3


def test_the_interval_and_its_band_cover_every_period_when_some_are_left_out():
    out, info = calibrate(deadly(3.0, run={"calibration": {"cases": midway(ss.constant(ss.days(8))), "reporting_rate": 0.3, "fit_seed": True, "case_delay_days": 8}}))
    assert info["r0_low"] < 1.8 < info["r0_high"] or abs(info["r0"] - 1.8) < 0.03
    assert len(info["expected_low"]) == len(info["expected_high"]) == len(info["expected"])


def test_no_period_is_left_out_when_the_start_day_is_fitted_or_the_counts_start_after_the_delay():
    c = lambda **kw: deadly(2.0, run={"calibration": {"cases": CASES, "interval": False, "case_delay_days": 8, **kw}}).run.calibration
    assert c().skipped("cases", 0) == 1 and c().skipped("deaths", 0) == 0
    assert c(fit_start=True).skipped("cases", 0) == 0 and c(start_day=14).skipped("cases", 0) == 0
    assert c(case_delay_sd_days=3).skipped("cases", 0) == 2 and c().skipped("cases", 7) == 2


def test_a_delay_that_leaves_too_few_periods_is_refused():
    few = {"cases": CASES[:5], "interval": False, "case_delay_days": 30}
    with pytest.raises(ValueError, match="the delay of the cases leaves fewer than 3 periods to fit"):
        deadly(2.0, run={"calibration": few})
    deadly(2.0, run={"calibration": {**few, "fit_start": True}})


def test_each_series_has_its_own_delay_and_its_own_periods_left_out():
    observe = dict(rate=ss.par(0.3, name="reporting_rate"), likelihood=ss.poisson(), seed=None, delay=ss.constant(ss.days(8)),
                   deaths=dict(rate=ss.par(1.0, name="death_reporting_rate"), likelihood=ss.poisson(), delay=ss.constant(ss.days(14))))
    sim = build_sim(deadly(1.8), observe=observe)
    sim.run()
    weekly = lambda values: [float(v) for v in np.asarray(values)[:140].reshape(-1, 7).sum(axis=1)]
    both = {"cases": weekly(sim.results.seir.cases.values), "deaths": weekly(sim.results.seir.reported_deaths.values), "reporting_rate": 0.3, "interval": False}
    out, info = calibrate(deadly(3.0, run={"calibration": {**both, "case_delay_days": 8, "death_delay_days": 14}}))
    assert info["r0"] == pytest.approx(1.8, abs=0.01) and info["skipped"] == 1 and info["deaths_skipped"] == 2
    assert info["error"] < 0.02 and info["deaths_error"] < 0.02

# --- the band of a compartmental run from the posterior of its fit (owner, 2026-12-09)

BANDED = ("n_infected", "cum_infections", "new_infections", "cum_deaths")
NO_FIT = lambda payload: SimParamsV2.model_validate({**payload["effective_params"], "run": {**payload["effective_params"]["run"], "calibration": None}})


def test_a_compartmental_run_fitted_with_an_interval_has_the_band_of_its_fit():
    from epichat.sim.replicates import POSTERIOR_LEAST
    payload = run_replicates(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3}}))
    stats, series = payload["stats"], payload["series"]
    post, info = stats["posterior"], stats["calibration"]
    # (how many runs the time allowed depends on the machine: 200 here, never fewer than the fewest a range is drawn from)
    assert POSTERIOR_LEAST <= post["n"] <= 200 and post["level"] == 95 and post["of"] == ["r0"] and "held" not in post and "replicates" not in payload
    # the seconds of each stage of the run, the fit's own stages beside its record
    timing = stats["timing"]
    assert list(timing) == ["fit", "runs", "rt", "band", "total"] and timing["total"] == pytest.approx(sum(timing[k] for k in ("fit", "runs", "rt", "band")), abs=0.5)
    assert timing["fit"] >= info["seconds"]["fit"] + info["seconds"]["interval"] - 0.2 and timing["band"] > 0
    assert "approximate" not in post and info["interval_method"] == "curvature"
    assert {key for key in series if key.endswith("95")} == {f"{key}_{edge}95" for key in BANDED for edge in ("low", "high")}
    for key in BANDED:
        low, high, own = (np.array(series[name]) for name in (f"{key}_low95", f"{key}_high95", key))
        assert len(low) == len(high) == len(series["day"]) and ((low <= own) & (own <= high)).all()    # the run's own curve is in its band
    for key in ("peak_infections", "peak_day", "total_infected", "total_deaths"):
        assert post[key][0] <= stats[key] <= post[key][1]
    assert post["peak_infections"][0] < stats["peak_infections"] < post["peak_infections"][1]
    # only the R0 differs between the runs, and the total infected rises with it: the band's ends are the runs at the interval's
    # ends, to within the sampling noise of 200 draws (a band half or twice as wide is far outside this)
    own = stats["total_infected"]
    for edge, bound in zip(post["total_infected"], (info["r0_low"], info["r0_high"])):
        at_end = run_replicates(r0.with_r0(NO_FIT(payload), bound))["stats"]["total_infected"]
        assert abs(edge - at_end) < 0.4 * abs(at_end - own), (edge, at_end, own)


def test_the_band_follows_a_fitted_seed_too():
    payload = run_replicates(scenario(3.0, run={"calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3, "fit_seed": True}}))
    post = payload["stats"]["posterior"]
    assert post["of"] == ["r0", "seed"] and post["n"] >= 50
    low, high = payload["series"]["n_infected_low95"], payload["series"]["n_infected_high95"]
    assert low[0] < payload["series"]["n_infected"][0] < high[0]                    # the runs start from different numbers infected


def test_no_band_without_an_interval_and_none_for_a_run_as_agents():
    plain = run_replicates(scenario(3.0, run={"calibration": cal()}))
    assert "posterior" not in plain["stats"] and not [key for key in plain["series"] if key.endswith("95")]
    from epichat.sim.calibrate import calibrate_with_draws
    assert calibrate_with_draws(scenario(3.0, run={"calibration": cal()}))[2] is None and calibrate_with_draws(scenario(3.0))[2] is None
    # a run as agents has replicates for chance at the fitted values: the draws are not kept for it
    agents = scenario(3.0, n=4000, seed={"mode": "count", "value": 2, "day": 0}, run={"solver": "abm", "calibration": {"cases": weekly_cases(noise=10.0), "reporting_rate": 0.3, "population": 200_000}})
    out, info, draws = calibrate_with_draws(agents)
    assert "r0_low" in info and draws is None


def test_the_band_is_of_the_runs_at_the_draws_and_a_slow_model_gets_none(monkeypatch):
    from epichat.sim import replicates
    p = scenario(1.8)
    factors = np.linspace(0.9, 1.1, 81)
    draws = [{"beta": p.disease.beta * f, "seed": None} for f in factors]
    series, summary = replicates.posterior_band(p, draws, 1)
    assert summary["n"] == 81 and summary["of"] == ["r0"] and set(series) == {f"{key}_{edge}95" for key in BANDED for edge in ("low", "high")}
    totals = []
    for f in (factors[2], factors[-3]):                                             # the 2.5th and 97.5th percentiles of 81 runs are the third from each end
        at = p.model_copy(deep=True)
        at.disease.beta = p.disease.beta * f
        totals.append(run_replicates(at)["stats"]["total_infected"])
    assert summary["total_infected"] == pytest.approx(totals, rel=1e-3)
    seeded, with_seed = replicates.posterior_band(p, [{"beta": p.disease.beta, "seed": s} for s in np.linspace(0.0002, 0.001, 60)], 1)
    assert with_seed["of"] == ["r0", "seed"] and seeded["n_infected_low95"][0] < seeded["n_infected_high95"][0]
    # under the fewest runs a range is drawn from, there is no band: too few draws, or no time for them
    assert replicates.posterior_band(p, draws[:replicates.POSTERIOR_LEAST - 1], 1) is None
    monkeypatch.setattr(replicates, "POSTERIOR_BUDGET_SECONDS", -1.0)
    assert replicates.posterior_band(p, draws, 1) is None


def test_the_band_is_widened_to_hold_the_run_it_goes_around():
    """The run is at the best fit, which is not one of the draws: where it lies outside the middle 95% of them, the range is
    widened to it, so no number is shown outside its own range (review, 2026-12-09)."""
    from epichat.sim import replicates
    p = scenario(1.8)
    own = run_replicates(p)
    above = [{"beta": p.disease.beta * f, "seed": None} for f in np.linspace(1.05, 1.2, 60)]         # every draw spreads faster than the run
    series, summary = replicates.posterior_band(p, above, 1, own)
    assert summary["total_infected"][0] == own["stats"]["total_infected"] < summary["total_infected"][1]
    assert summary["peak_day"][1] == own["stats"]["peak_day"]                                        # the slowest of them all peaks last
    assert (np.array(series["cum_infections_low95"]) <= np.array(own["series"]["cum_infections"])).all()
    bare, unwidened = replicates.posterior_band(p, above, 1)
    assert unwidened["total_infected"][0] > own["stats"]["total_infected"]


def test_a_model_too_slow_for_the_fewest_runs_stops_after_two(monkeypatch):
    from epichat.sim import replicates
    p = scenario(1.8)
    built = []
    real = replicates.build_sim
    monkeypatch.setattr(replicates, "build_sim", lambda *a, **kw: built.append(1) or real(*a, **kw))
    monkeypatch.setattr(replicates, "POSTERIOR_BUDGET_SECONDS", 1e-4)           # no model is this fast: 50 runs cannot fit
    draws = [{"beta": p.disease.beta, "seed": None}] * 80
    assert replicates.posterior_band(p, draws, 1) is None and len(built) <= 2


def test_a_band_that_fails_leaves_the_run_and_a_value_held_in_the_interval_is_said(monkeypatch, capsys):
    from epichat.sim import calibrate as fitting, replicates
    p = scenario(3.0, run={"calibration": cal()})                               # no interval: the draws are given by hand below
    _, info, _ = fitting.calibrate_with_draws(p)
    draws = [{"beta": 0.05, "seed": None}] * 60

    def fitted(**changes):
        return lambda q: (fitting.calibrate(q)[0], {**info, **changes}, draws)

    # a draw's run raises: the run itself has succeeded and is returned without a band
    monkeypatch.setattr(replicates, "calibrate_with_draws", fitted())
    monkeypatch.setattr(replicates, "posterior_band", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("a draw failed")))
    payload = run_replicates(p)
    assert "posterior" not in payload["stats"] and payload["stats"]["calibration"]["r0"] == pytest.approx(1.8, abs=0.01)
    assert "the band of the fit was left out: RuntimeError: a draw failed" in capsys.readouterr().err
    monkeypatch.undo()
    # the start day was found by the search and is held in the interval: said with the band
    monkeypatch.setattr(replicates, "calibrate_with_draws", fitted(fitted=["r0", "start_day"]))
    post = run_replicates(p)["stats"]["posterior"]
    assert post["held"] == ["start_day"] and post["n"] == 60 and "approximate" not in post


def test_no_interval_is_made_when_a_fitted_value_ends_at_an_edge(monkeypatch):
    """There the likelihood still slopes, so its curvature gives no interval, and there are no draws for a band."""
    from epichat.sim import calibrate as fitting
    p = scenario(3.0, run={"calibration": cal()})
    assert fitting.calibrate_with_draws(p)[1]["at_bound"] == []
    monkeypatch.setattr(fitting, "R0_BOUNDS", (0.2, 1.8))                       # the true R0 is at the top of what the search may try
    out, info, draws = fitting.calibrate_with_draws(scenario(1.0, run={"calibration": {**cal(), "interval": True}}))
    assert "r0" in info["at_bound"] and info["interval_note"] == "at_bound" and "r0_low" not in info and "expected_low" not in info and draws is None
