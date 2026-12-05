"""Immunity from past infection (the owner's decision of 2026-12-05): a share kept apart from vaccination; the two are independent,
so the share immune at the start is 1 - (1 - vaccinated) x (1 - infected before)."""
import numpy as np
import pytest

from epichat.params.schema_v2 import SimParamsV2
from epichat.params.solver import recommend_solver
from epichat.sim.builder import build_sim


def scenario(disease=None, **run):
    d = dict(beta=91.25, seed=dict(mode="count", value=100)) | (disease or {})
    return SimParamsV2.model_validate(dict(schema_version=2, disease=d, run=dict(n_agents=1_000_000, sim_dur_years=1.0, rand_seed=1, solver="ode") | run))


def infections(p):
    sim = build_sim(p)
    sim.run()
    return np.asarray(sim.results[sim.diseases[0].name].infection.values)


def test_the_two_shares_combine_as_independent():
    d = scenario(dict(initial_immune_frac=0.5, past_infection_frac=0.4)).disease
    assert d.immune_at_start == pytest.approx(0.7)
    assert scenario().disease.immune_at_start == 0
    assert scenario(dict(past_infection_frac=0.4)).disease.immune_at_start == pytest.approx(0.4)
    with pytest.raises(ValueError):
        scenario(dict(past_infection_frac=1.0))


@pytest.mark.parametrize("solver,n", [("ode", 1_000_000), ("abm", 50_000)])
def test_a_run_starts_with_the_combined_share_immune(solver, n):
    both = infections(scenario(dict(initial_immune_frac=0.5, past_infection_frac=0.4), solver=solver, n_agents=n))
    one = infections(scenario(dict(initial_immune_frac=0.7), solver=solver, n_agents=n))
    past = infections(scenario(dict(past_infection_frac=0.7), solver=solver, n_agents=n))
    none = infections(scenario(solver=solver, n_agents=n))
    assert both.sum() == pytest.approx(one.sum(), rel=1e-9 if solver == "ode" else 0.05)
    assert past.sum() == pytest.approx(one.sum(), rel=1e-9 if solver == "ode" else 0.05)
    assert both.sum() < 0.4 * none.sum()


def test_the_library_model_takes_it():
    covid = dict(library="covid", r0_target=3.0, seed=dict(mode="count", value=100))
    assert infections(scenario(covid | dict(past_infection_frac=0.5))).sum() < 0.6 * infections(scenario(covid)).sum()


def test_the_run_mode_rule_reads_the_combined_share():
    """R at the start decides whether chance matters: with R0 1.5 it is below 1 only with the 40% immune counted (review)."""
    def advice(**d):
        return recommend_solver(scenario(dict(beta=27.375, dur_inf=dict(mean_days=5.0), seed=dict(mode="count", value=3)) | d, solver=None, n_agents=10_000))
    from epichat.params.r0 import approx_r0
    assert approx_r0(scenario(dict(beta=27.375, dur_inf=dict(mean_days=5.0)))) == pytest.approx(1.5)
    assert advice(past_infection_frac=0.4) == advice(initial_immune_frac=0.4)
    assert advice(past_infection_frac=0.4) != advice()
