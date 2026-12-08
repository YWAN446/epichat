"""Visualization round, 2026-12-08: the effective reproduction number over time, from Starsim's own Rt()."""
import numpy as np
import pytest

from epichat.params import r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.replicates import run_replicates
from sim.series import scaled_outcome

GAMMA = lambda mean: {"mean_days": mean, "sd_days": 0.3 * mean, "dist": "gamma"}


def scenario(n=100_000, solver="ode", run=None, **parts):
    p = SimParamsV2.model_validate({"schema_version": 2, "disease": {"model": "seir", "dur_inf": GAMMA(6), "dur_exp": GAMMA(3), "seed": {"mode": "fraction", "value": 0.001, "day": 0}},
                                    "run": {"n_agents": n, "solver": solver, "sim_dur_years": 0.4, **(run or {})}, **parts})
    return r0.with_r0(p, 2.5)


def test_a_compartmental_run_carries_rt_starting_at_r0_and_falling_below_one():
    series = run_replicates(scenario())["series"]
    rt = series["rt"]
    assert len(rt) == len(series["day"]) and rt[0] == pytest.approx(2.5, abs=0.02) and rt[-1] < 1
    peak = int(np.argmax(series["n_infectious"]))
    assert rt[peak] == pytest.approx(1.0, abs=0.25)             # infections peak where Rt crosses 1


def test_rt_drops_while_a_measure_is_in_place_and_comes_back_when_it_ends():
    measure = [{"type": "transmission_reduction", "start_day": 20, "end_day": 50, "scale": 0.5}]
    rt = run_replicates(scenario(interventions=measure))["series"]["rt"]
    assert rt[25] < 0.6 * rt[19] and rt[52] > 1.5 * rt[49]


def test_a_run_as_agents_carries_rt_for_each_replicate_it_had_time_for():
    payload = run_replicates(scenario(n=3000, solver="abm", run={"n_replicates": 3}))
    assert len(payload["series"]["rt"]) == len(payload["series"]["day"]) and payload["series"]["rt"][0] == pytest.approx(2.5, abs=0.05)


@pytest.mark.parametrize("parts", [
    {"network": {"network_type": "hybrid"}, "n": 3000, "solver": "abm"},
    {"network": {"network_type": "age_structured"}},
    {"disease_extra": {"rel_sus_cv": 0.8}},
])
def test_no_rt_where_starsim_gives_none_or_takes_long(parts):
    parts = dict(parts)
    extra = parts.pop("disease_extra", None)
    p = scenario(**parts)
    if extra:
        p = SimParamsV2.model_validate({**p.model_dump(), "disease": {**p.disease.model_dump(), **extra}})
    assert "rt" not in run_replicates(p)["series"]


def test_rt_is_not_scaled_to_the_population():
    _, series = scaled_outcome({"peak_infections": 5}, {"day": [0, 1], "n_infected": [1.0, 2.0], "rt": [2.5, 1.25]}, 100.0)
    assert series["rt"] == [2.5, 1.25] and series["n_infected"] == [100, 200]


@pytest.mark.parametrize("measure", [{"type": "treatment", "coverage": 0.9, "start_day": 0}, {"type": "testing", "coverage": 0.5, "start_day": 0}])
def test_a_run_with_treatment_or_testing_carries_no_rt(measure):
    """Review, 2026-12-08: they shorten the infectious period, which Starsim's Rt() does not count: its line stayed at R0."""
    assert "rt" not in run_replicates(scenario(interventions=[measure]))["series"]
