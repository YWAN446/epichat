"""The owner, 2026-12-07: a fetched vaccination coverage is of recent birth cohorts, so the vaccinated share can hold for people
under an age (disease.vaccinated_under_age) and the past-infection share for people of an age and over
(disease.past_infection_min_age). Starsim takes the immunity at the start by age group in both run modes."""
import numpy as np
import pytest

from epichat.params.r0 import immune_at_start, with_r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.model import age_edges, needs_ages
from epichat.sim.outputs import extract


def scenario(solver="ode", shares=(44.0, 53.0, 3.0), model="sir", n=40_000, **disease):
    d = dict(model=model, beta=0.3, dur_inf=dict(mean_days=8), seed=dict(mode="fraction", value=0.0005), **disease)
    if model in ("sirs", "seirs"):
        d["dur_immune"] = dict(mean_days=200)
    p = SimParamsV2.model_validate(dict(schema_version=2, disease=d, network=dict(network_type="random"),
                                        demographics=dict(age_pct_under18=shares[0], age_pct_18_64=shares[1], age_pct_over65=shares[2]),
                                        run=dict(n_agents=n, sim_dur_years=1, rand_seed=1, solver=solver)))
    return with_r0(p, 12.0)


def run(p):
    sim = build_sim(p)
    sim.run()
    return float(sim.results[p.disease.model].R.values[0]) / p.run.n_agents, extract(sim, p)["stats"]["total_infected"] / p.run.n_agents


UNDER_40 = 0.44 + 0.53 * 22 / 47


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_the_shares_hold_for_their_ages(solver):
    immune, infected = run(scenario(solver, initial_immune_frac=0.88, vaccinated_under_age=40))
    assert immune == pytest.approx(0.88 * UNDER_40 * (1 - 0.0005), abs=0.01)
    everyone, fewer = run(scenario(solver, initial_immune_frac=0.88))
    assert everyone == pytest.approx(0.88, abs=0.005) and infected > fewer + 0.1          # the older adults are infected
    both, least = run(scenario(solver, initial_immune_frac=0.88, vaccinated_under_age=40, past_infection_frac=0.95, past_infection_min_age=40))
    assert both == pytest.approx(0.88 * UNDER_40 + 0.95 * (1 - UNDER_40), abs=0.01) and least < infected


def test_the_estimate_matches_the_model_and_the_modes_agree():
    for extra in (dict(initial_immune_frac=0.88, vaccinated_under_age=40), dict(initial_immune_frac=0.5, past_infection_frac=0.6, past_infection_min_age=18),
                  dict(initial_immune_frac=0.9, vaccinated_under_age=120, past_infection_frac=0.3, past_infection_min_age=65)):
        results = [run(scenario(solver, **extra)) for solver in ("ode", "abm")]
        assert results[0][0] == pytest.approx(immune_at_start(scenario(**extra)), abs=0.002), extra
        assert results[0][0] == pytest.approx(results[1][0], abs=0.01) and results[0][1] == pytest.approx(results[1][1], abs=0.03), extra


def test_an_age_limit_matters_only_with_its_share_and_a_library_disease_takes_none():
    assert age_edges(scenario(vaccinated_under_age=40)) == [0, 18, 65] and not needs_ages(scenario(vaccinated_under_age=40))
    assert 40 in age_edges(scenario(initial_immune_frac=0.5, vaccinated_under_age=40))
    assert immune_at_start(scenario(initial_immune_frac=0.5, past_infection_frac=0.4)) == pytest.approx(0.7)
    with pytest.raises(ValueError, match="takes the shares immune at the start for everyone"):
        SimParamsV2.model_validate(dict(schema_version=2, disease=dict(library="covid", r0_target=3.0, initial_immune_frac=0.5, vaccinated_under_age=40)))


def test_the_immunity_wanes_like_any_other():
    p = scenario("ode", model="sirs", initial_immune_frac=0.88, vaccinated_under_age=40)
    sim = build_sim(p)
    sim.run()
    assert extract(sim, p)["stats"]["total_infected"] / p.run.n_agents > 1.0          # people are infected more than once within the year


def pyramid(country, solver="ode", **disease):
    p = scenario(solver, **disease)
    g = p.demographics.model_copy(update=dict(age_source="un_wpp", country=country, demographics_year=2024))
    return p.model_copy(update=dict(demographics=g))


@pytest.mark.parametrize("country, expected", [("KEN", 0.705), ("JPN", 0.318)])
def test_with_a_country_pyramid_the_estimate_follows_the_pyramid(country, expected):
    # review: spread over the three bands the estimate was 0.605 for Kenya, and the diagnostics took the outbreak for one that could grow
    p = pyramid(country, initial_immune_frac=0.88, vaccinated_under_age=40)
    assert immune_at_start(p) == pytest.approx(expected, abs=0.002)                    # web/tests/tools/immuneByAge.test.ts pins the same figures
    assert run(p)[0] == pytest.approx(immune_at_start(p), abs=0.003)
    odd = pyramid(country, initial_immune_frac=0.88, vaccinated_under_age=37, past_infection_frac=0.6, past_infection_min_age=52)
    assert run(odd)[0] == pytest.approx(immune_at_start(odd), abs=0.004)               # ages between the five-year points


@pytest.mark.parametrize("extra, shares", [(dict(past_infection_min_age=96), (44.0, 53.0, 3.0)), (dict(past_infection_min_age=65), (45.0, 55.0, 0.0)),
                                           (dict(past_infection_min_age=110, initial_immune_frac=0.5, vaccinated_under_age=120), (44.0, 53.0, 3.0))])
def test_an_age_with_nobody_above_it_builds_and_counts_for_nothing(extra, shares):
    p = scenario("ode", shares=shares, past_infection_frac=0.9, **extra)                # review: Starsim refuses a share for an empty group
    assert run(p)[0] == pytest.approx(immune_at_start(p), abs=0.002)
