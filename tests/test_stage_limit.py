"""A compartmental run lays a duration out as at most 50 stages, also when (mean/sd)² is a whole number (live test, 2026-12-08:
7 days with an sd of 0.5 ran as 196 stages, and a fit on it took minutes and lost its interval)."""
import numpy as np
import pytest

from epichat.params import r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.calibrate import calibrate
from epichat.sim.model import MAX_STAGES, to_dist


def scenario(sd, solver="ode", run=None):
    p = SimParamsV2.model_validate({"schema_version": 2,
        "disease": {"model": "seir", "dur_inf": {"mean_days": 7, "dist": "gamma", "sd_days": sd}, "dur_exp": {"mean_days": 2, "dist": "gamma", "sd_days": 0.75},
                    "p_death": 0.01, "seed": {"mode": "fraction", "value": 0.0005, "day": 0}},
        "network": {"network_type": "age_structured"}, "run": {"n_agents": 200_000, "solver": solver, "sim_dur_years": 0.5, **(run or {})}})
    return r0.with_r0(p, 1.6)


def curve(p):
    sim = build_sim(p)
    sim.run()
    return np.asarray(sim.results.seir["infected"].values)


def test_a_narrow_spread_runs_as_fifty_stages_in_a_compartmental_model_and_as_asked_for_agents():
    narrow = scenario(0.5).disease.dur_inf
    assert float(to_dist(narrow, compartmental=True).pars["shape"]) == pytest.approx(MAX_STAGES)
    assert float(to_dist(narrow).pars["shape"]) == pytest.approx(196)
    wide = scenario(2.8).disease.dur_inf
    assert float(to_dist(wide, compartmental=True).pars["shape"]) == pytest.approx(6.25)


def test_the_run_is_the_one_of_fifty_stages():
    assert curve(scenario(0.5)) == pytest.approx(curve(scenario(7 / 50 ** 0.5)), rel=1e-9)
    assert curve(scenario(0.51)) == pytest.approx(curve(scenario(0.5)), rel=1e-9)      # (as a spread Starsim already limited)


def test_a_fit_on_a_narrow_spread_keeps_its_interval():
    deaths = [0, 0, 1, 2, 4, 8, 15, 27, 45, 70, 95, 110]
    out, info = calibrate(scenario(0.5, run={"calibration": {"deaths": deaths, "death_delay_days": 10}}))
    assert "r0_low" in info and info.get("interval_note") != "skipped"


# --- the run says when a spread was widened (2026-12-08) ---

def found(p):
    from epichat.sim.diagnostics import as_dicts, diagnose
    from epichat.sim.outputs import extract
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    return {d["id"]: d for d in as_dicts(diagnose(p, out["series"], out["stats"], None, None))}


def test_a_compartmental_run_says_which_spread_it_widened():
    from epichat.sim import diagnostics
    assert diagnostics.MAX_STAGES == MAX_STAGES
    d = found(scenario(0.5))["narrow_spread"]
    assert d["severity"] == "info" and d["levers"] == []
    assert d["evidence"] == {"periods": [{"period": "infectious", "mean_days": 7.0, "sd_days": 0.5, "sd_days_run": 0.9899}], "max_stages": 50, "applies_to": "run"}
    assert "narrow_spread" not in found(scenario(2.8))
    assert "narrow_spread" not in found(scenario(7 / 50 ** 0.5))            # exactly fifty stages: as asked
    assert "narrow_spread" not in found(scenario(d["evidence"]["periods"][0]["sd_days_run"]))      # ... and so is the spread the note names


def test_a_run_as_agents_keeps_the_spread_and_says_nothing():
    p = scenario(0.5, solver="abm", run={"n_agents": 5000})
    assert "narrow_spread" not in found(p)


def test_a_calibrated_run_as_agents_says_its_fit_used_the_wider_spread():
    from epichat.sim.diagnostics import _Run, _narrow_spread
    def note(p):
        return _narrow_spread(_Run(p, {"day": [0], "n_infected": [0]}, {}, None, None))
    counts = {"cases": [5, 9, 16, 30, 52, 90, 150, 240, 360, 500, 640, 720]}
    plain = scenario(0.5, solver="abm", run={"n_agents": 5_000})
    assert note(plain) is None                                               # agents draw the spread as set
    fitted = note(scenario(0.5, solver="abm", run={"n_agents": 5_000, "calibration": counts}))
    assert fitted.evidence["applies_to"] == "fit" and "the fit was made with a wider one" in fitted.title
    assert fitted.evidence["periods"] == [{"period": "infectious", "mean_days": 7.0, "sd_days": 0.5, "sd_days_run": 0.9899}]
    assert note(scenario(2.8, solver="abm", run={"n_agents": 5_000, "calibration": counts})) is None
