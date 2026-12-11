"""Routine vaccination is a share of each birth cohort, given at one age (the owner, 2026-12-07), through Starsim's ss.at_age.
Before, it was a yearly rate over everyone eligible: with no ages 80% of the whole population a year (4.4 doses per birth over ten
years), and with ages 0 to 1 only 64% of births in a compartmental run, where people leave a one-year age group at a constant rate."""
import numpy as np
import pytest

from epichat.params import tables
from epichat.params.schema_v2 import SimParamsV2
from epichat.schema import Intervention
from epichat.sim.builder import build_sim, group_death_rates
from epichat.sim.model import age_edges, age_group_shares, span


def scenario(solver="ode", interventions=(), years=6, n=40_000, **disease):
    h = tables.age_shares("KEN", 2024)
    return SimParamsV2.model_validate(dict(
        schema_version=2,
        disease=dict(model="sir", beta=0.001, dur_inf=dict(mean_days=8), seed=dict(mode="fraction", value=0.0001), **disease),
        network=dict(network_type="random"),
        demographics=dict(age_source="un_wpp", country="KEN", use_demographics=True, birth_rate=27.0, death_rate=7.2, auto_demographics=False,
                          demographics_year=2024, age_pct_under18=h[0] * 100, age_pct_18_64=h[1] * 100, age_pct_over65=h[2] * 100),
        interventions=list(interventions), run=dict(n_agents=n, sim_dur_years=years, rand_seed=1, solver=solver)))


def doses_per_birth(p) -> float:
    sim = build_sim(p)
    sim.run()
    return float(np.asarray(sim.results["vaccine_0"]["delivered"].values).sum() / np.asarray(sim.results.birth.values).sum())


def test_an_entry_with_an_age_is_routine_and_one_without_is_a_campaign_or_the_immunity_at_the_start():
    assert Intervention(type="vaccine", coverage=0.8, start_day=1, at_age_months=9).kind == "routine"
    assert Intervention(type="vaccine", kind="campaign", coverage=0.8, at_age_months=9).kind == "routine"
    later = Intervention(type="vaccine", coverage=0.5, start_day=30)                    # the older shape: a yearly rate from day 30
    assert (later.kind, later.start_day, later.end_day) == ("campaign", 30, None)
    partial = Intervention(type="vaccine", coverage=0.5, efficacy=0.9)                  # the older shape: protection from the start
    assert (partial.kind, partial.start_day, partial.end_day) == ("campaign", 0, 0)
    plain = Intervention(type="vaccine", coverage=0.5)
    assert plain.kind == "routine" and plain.is_day0_immunity()                         # folded into the immunity at the start
    with pytest.raises(ValueError, match="given at one age"):
        Intervention(type="vaccine", coverage=0.8, at_age_months=9, age_max=5)
    birth = Intervention(type="vaccine", coverage=0.8, at_age_months=0)                 # at birth: runs since Starsim 4.0.0 (its issue 1647)
    assert birth.kind == "routine" and birth.at_age_months == 0 and not birth.is_day0_immunity()
    with pytest.raises(ValueError):
        Intervention(type="vaccine", coverage=0.8, at_age_months=-1)


def test_routine_vaccination_needs_births_and_an_age_the_librarys_groups_have():
    routine = dict(type="vaccine", coverage=0.8, start_day=1, at_age_months=9)
    with pytest.raises(ValueError, match="needs births and deaths"):
        SimParamsV2.model_validate(dict(schema_version=2, interventions=[routine]))
    library = lambda months: SimParamsV2.model_validate(dict(schema_version=2, disease=dict(library="covid", r0_target=3.0), demographics=dict(use_demographics=True),
                                                             interventions=[dict(routine, at_age_months=months)]))
    assert library(60).interventions[0].at_age_months == 60
    assert library(0).interventions[0].at_age_months == 0                               # at birth: no age group to cut
    with pytest.raises(ValueError, match=r"must be at birth \(0\) or at one of 60, 180, 420, 720, 960 months"):
        library(9)
    plain = SimParamsV2.model_validate(dict(schema_version=2, disease=dict(library="covid", r0_target=3.0), interventions=[dict(type="vaccine", coverage=0.5)]))
    assert plain.disease.initial_immune_frac == 0.5 and plain.interventions == []        # immunity at the start, as the web reads it (review)


def test_the_age_is_an_edge_of_the_age_groups_and_a_fraction_of_a_year_cuts_the_first_one():
    p = scenario(interventions=[dict(type="vaccine", coverage=0.8, start_day=1, at_age_months=9)])
    edges = age_edges(p)
    assert edges[:3] == [0, 0.75, 5]
    shares = age_group_shares(p, edges)
    hist = np.asarray(tables.age_histogram("KEN", 2024), float)
    hist /= hist.sum()
    assert sum(shares.values()) == pytest.approx(1.0)
    assert shares[0] == pytest.approx(0.75 * hist[0]) and shares[0.75] == pytest.approx(0.25 * hist[0] + hist[1:5].sum())
    assert span(np.ones(5), 0.75, 3).tolist() == [0.25, 1.0, 1.0, 0.0, 0.0]
    mx = np.linspace(0.01, 0.05, len(hist))
    whole = group_death_rates(mx, hist, [0, 1, 18, 65])
    assert whole[0] == pytest.approx(mx[0]) and whole[1] == pytest.approx((mx[1:18] * hist[1:18]).sum() / hist[1:18].sum())    # whole years as before
    assert group_death_rates(mx, hist, [0, 0.75, 18, 65])[0] == pytest.approx(mx[0])
    narrow = group_death_rates(mx, hist, [0, 0.75, 1, 5, 18, 65])                        # two edges within one year (review)
    assert narrow[1] == pytest.approx(mx[0]) and narrow[2] == pytest.approx((mx[1:5] * hist[1:5]).sum() / hist[1:5].sum())
    assert group_death_rates(mx, hist, [0, 18, 65, 110])[-1] == pytest.approx(mx[-1])   # a group above the table's last age takes its rate
    assert age_edges(scenario(interventions=[dict(type="vaccine", coverage=0.8, start_day=1, at_age_months=12)]))[:3] == [0, 1, 5]
    assert age_edges(scenario(interventions=[dict(type="vaccine", coverage=0.8, start_day=1, at_age_months=0)]))[:2] == [0, 5]      # at birth: no new group


@pytest.mark.parametrize("months", [9, 12])
def test_routine_vaccination_reaches_its_share_of_each_birth_cohort_in_both_modes(months):
    """Not everyone born in the run reaches the age before it ends, and a few die first, so a little under the coverage."""
    routine = [dict(type="vaccine", coverage=0.8, start_day=1, at_age_months=months)]
    ode, agents = doses_per_birth(scenario("ode", routine)), doses_per_birth(scenario("abm", routine))
    assert 0.72 < ode < 0.82 and 0.72 < agents < 0.82
    assert ode == pytest.approx(agents, abs=0.04)


def test_a_dose_at_birth_reaches_its_share_of_the_newborns_in_both_modes():
    """Starsim 4.0.0 (its issue 1647: as agents nobody was vaccinated at age 0). Everyone born in the run is at the age, so the
    doses per birth are the coverage, where a later age loses those not yet there at the run's end."""
    at_birth = [dict(type="vaccine", coverage=0.8, start_day=0, at_age_months=0)]
    ode, agents = doses_per_birth(scenario("ode", at_birth)), doses_per_birth(scenario("abm", at_birth))
    assert ode == pytest.approx(0.8, abs=0.01) and agents == pytest.approx(0.8, abs=0.03)
    library = SimParamsV2.model_validate(dict(scenario("ode", at_birth, years=2).model_dump(), disease=dict(library="covid", r0_target=2.0)))
    assert doses_per_birth(library) == pytest.approx(0.8, abs=0.01)


def test_the_older_routine_shape_runs_as_a_campaign_to_the_runs_end():
    p = scenario("ode", [dict(type="vaccine", kind="routine", coverage=0.5, start_day=10)], years=1)
    assert p.interventions[0].kind == "campaign"
    sim = build_sim(p)
    sim.run()
    assert float(np.asarray(sim.results["vaccine_0"]["delivered"].values).sum()) == pytest.approx(0.5 * 40_000, rel=0.03)
