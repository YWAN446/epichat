"""Owner's decision, 2026-12-07: a testing intervention. A share of everyone is tested in rounds and the positives are treated
(Starsim's ss.screen, and ss.treat triggered by its positive result); it runs as agents and as a compartmental model."""
import numpy as np
import pytest

from epichat.params.r0 import with_r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.params.solver import needs_agents
from epichat.schema import Intervention
from epichat.sim.builder import build_sim
from epichat.sim.outputs import extract


def scenario(testing=None, solver="abm", model="sir", n=20_000, **disease):
    d = dict(model=model, beta=0.3, dur_inf=dict(mean_days=8), seed=dict(mode="fraction", value=0.001), **disease)
    if model in ("seir", "seirs", "seiar"):
        d["dur_exp"] = dict(mean_days=3)
    p = SimParamsV2.model_validate(dict(schema_version=2, disease=d, network=dict(network_type="random"), run=dict(n_agents=n, sim_dur_years=1, rand_seed=1, solver=solver),
                                        interventions=[dict(type="testing", **testing)] if testing else []))
    return with_r0(p, 2.5)


def stats(p):
    sim = build_sim(p)
    sim.run()
    return extract(sim, p)["stats"] if isinstance(extract(sim, p), dict) else extract(sim, p).stats


def test_the_entry_and_its_defaults():
    i = Intervention(type="screening", coverage=0.2)
    assert (i.type, i.every_days, i.sensitivity, i.specificity, i.efficacy) == ("testing", 7, 1.0, 1.0, 1.0)
    with pytest.raises(ValueError, match="testing needs coverage"):
        Intervention(type="testing")
    assert not needs_agents(scenario(dict(coverage=0.2)))
    with pytest.raises(ValueError, match="does not take testing"):
        SimParamsV2.model_validate(dict(schema_version=2, disease=dict(library="covid", r0_target=3.0), interventions=[dict(type="testing", coverage=0.2)]))


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_rounds_test_a_share_of_everyone_and_cure_the_infectious_among_the_positives(solver):
    base = stats(scenario(solver=solver))["total_infected"]
    s = stats(scenario(dict(coverage=0.3, every_days=3), solver=solver))
    d = s["delivered"]
    rounds = len(range(0, 366, 3))
    assert d["testing_0"] == pytest.approx(0.3 * 20_000 * rounds, rel=0.03)            # 30% of everyone in each round
    assert 0 < d["positive_testing_0"] == d["cured_testing_0"] < d["testing_0"]        # a perfect test and a sure cure: every positive is cured
    assert s["total_infected"] < 0.9 * base
    half = stats(scenario(dict(coverage=0.3, every_days=3, efficacy=0.5), solver=solver))["delivered"]
    assert half["cured_testing_0"] == pytest.approx(0.5 * half["positive_testing_0"], rel=0.06)
    assert stats(scenario(dict(coverage=0.3, every_days=3, sensitivity=0.0), solver=solver))["delivered"]["cured_testing_0"] == 0


def test_the_two_modes_differ_by_some_points_only():
    # Review, 50,000 people: SIR 0.65 compartmental against 0.58-0.61 as agents, SEIR 0.65 against 0.69-0.71 (the order of the steps
    # within a day: an agent can be tested on the day of infection, or transmit on its first infectious day before the round).
    for model, sign in (("sir", 1), ("seir", -1)):
        ode, abm = [stats(scenario(dict(coverage=0.3, every_days=3), solver=solver, model=model, n=50_000))["total_infected"] / 50_000 for solver in ("ode", "abm")]
        assert 0 < sign * (ode - abm) < 0.09, (model, ode, abm)


@pytest.mark.parametrize("model", ["sir", "seir"])
def test_a_false_positive_changes_nothing(model):
    # the cure is for the states the test detects: a false positive in the latent period is not cured (review)
    perfect = stats(scenario(dict(coverage=0.3, every_days=3), solver="ode", model=model))
    unspecific = stats(scenario(dict(coverage=0.3, every_days=3, specificity=0.5), solver="ode", model=model))
    assert unspecific["total_infected"] == pytest.approx(perfect["total_infected"], rel=0.001)
    assert unspecific["delivered"]["cured_testing_0"] == pytest.approx(perfect["delivered"]["cured_testing_0"], rel=0.001)
    assert unspecific["delivered"]["positive_testing_0"] > 20 * perfect["delivered"]["positive_testing_0"]
    missed = stats(scenario(dict(coverage=0.3, every_days=3, sensitivity=0.5), solver="ode", model=model))
    assert missed["total_infected"] > perfect["total_infected"]


def test_a_window_and_the_other_models():
    windowed = stats(scenario(dict(coverage=0.3, every_days=7, start_day=30, end_day=90), solver="ode"))
    assert windowed["delivered"]["testing_0"] == pytest.approx(0.3 * 20_000 * len(range(30, 91, 7)), rel=0.03)
    models = (("seir", {}), ("seiar", dict(p_asymp=0.4)), ("sis", {}), ("sis", dict(sis_imm_boost=0.5)), ("sirs", dict(dur_immune=dict(mean_days=120))),
              ("seirs", dict(dur_immune=dict(mean_days=120))))
    for model, extra in models:
        for solver in ("ode", "abm"):
            without = stats(scenario(solver=solver, model=model, n=5000, **extra))["total_infected"]
            s = stats(scenario(dict(coverage=0.3, every_days=2), solver=solver, model=model, n=5000, **extra))
            assert s["delivered"]["cured_testing_0"] > 0, (model, solver)
            if model in ("seir", "seiar"):                 # with reinfection the cured are infected again, so the count of infections can rise
                assert s["total_infected"] < without, (model, solver)


def test_a_treatment_works_for_sis_with_an_immunity_boost_too():
    # the recovery there leads to two states, and Starsim must be told where the cured go: back to susceptible (review)
    p = scenario(model="sis", sis_imm_boost=0.5)
    p = p.model_copy(update=dict(interventions=[Intervention(type="treatment", coverage=0.5)]))
    assert stats(p)["delivered"]["treatment_0"] > 0
