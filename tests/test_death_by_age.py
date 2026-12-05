"""Deaths from other causes by age (the owner's decision of 2026-12-05): the UN's pattern across ages from Starsim's data, scaled to
the scenario's crude death rate, in a run as agents and in a compartmental run."""
import numpy as np
import pytest

from epichat.params import tables
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim, group_death_rates
from epichat.sim.model import DEATH_AGE_EDGES, age_edges, death_by_age


def scenario(iso="KEN", birth=27.0, death=7.2, solver="ode", years=1.0, n=50_000, **demographics):
    shares = tables.age_shares(iso, 2024)
    g = dict(age_source="un_wpp", country=iso, use_demographics=True, birth_rate=birth, death_rate=death, auto_demographics=False, demographics_year=2024,
             age_pct_under18=shares[0] * 100, age_pct_18_64=shares[1] * 100, age_pct_over65=shares[2] * 100) | demographics
    return SimParamsV2.model_validate(dict(schema_version=2, disease=dict(beta=0.001, seed=dict(mode="count", value=1)), demographics=g,
                                           run=dict(n_agents=n, sim_dur_years=years, rand_seed=1, solver=solver)))


def yearly_deaths_per_1000(p):
    sim = build_sim(p)
    sim.run()
    alive, deaths = np.asarray(sim.results.alive.values), np.asarray(sim.results.death.values)
    years = int(p.run.sim_dur_years)
    return [deaths[y * 365:(y + 1) * 365].sum() / alive[y * 365:(y + 1) * 365].mean() * 1000 for y in range(years)], alive[-1] / alive[0]


def test_the_table_gives_a_rate_for_each_single_age_between_its_two_decades():
    lo, mid, hi = (tables.death_rates_by_age("ken", y) for y in (2020, 2024, 2030))
    assert lo.shape == (tables.MAX_AGE + 1,)
    assert lo[0] > lo[1] == lo[4] > lo[5] == lo[9] and lo[100] > lo[99] == lo[95] > lo[65]      # infants, then the J shape, in the table's groups
    assert np.allclose(mid, 0.6 * lo + 0.4 * hi)
    assert np.array_equal(tables.death_rates_by_age("KEN", 1990), lo) and np.array_equal(tables.death_rates_by_age("KEN", 2060), hi)
    assert tables.death_rates_by_age("ABW", 2024) is None          # not in Starsim's data
    assert len({iso for iso, _ in tables._mx()}) == 187


def test_the_rates_are_scaled_to_the_scenarios_crude_death_rate():
    hist = tables.age_histogram("KEN", 2024)
    for death in (7.2, 14.4):
        mx = death_by_age(scenario(death=death))
        assert float((mx * hist).sum() / hist.sum()) == pytest.approx(death / 1000)
    assert death_by_age(scenario(death=14.4)) == pytest.approx(2 * death_by_age(scenario(death=7.2)))
    assert death_by_age(scenario(iso="ABW")) is None
    assert death_by_age(scenario(use_demographics=False)) is None
    assert death_by_age(scenario(age_source="shares")) is None


def test_a_groups_rate_is_weighted_by_the_people_at_each_age():
    mx, hist = np.array([0.1, 0.2, 0.4] + [0.0] * 98), np.array([3.0, 1.0, 0.0] + [1.0] * 98)
    assert group_death_rates(mx, hist, [0, 2, 3]) == pytest.approx([0.125, 0.4, 0.0])      # an empty group takes the plain mean


def test_a_compartmental_run_gets_finer_age_groups_only_when_its_deaths_are_by_age():
    assert set(DEATH_AGE_EDGES) <= set(age_edges(scenario()))
    for p in (scenario(solver="abm"), scenario(iso="ABW"), scenario(use_demographics=False)):
        assert age_edges(p) == [0, 18, 65]


@pytest.mark.parametrize("iso,birth,death", [("KEN", 27.0, 7.2), ("JPN", 6.3, 12.5)])
def test_both_modes_start_at_the_crude_rate_and_stay_together_over_twenty_years(iso, birth, death):
    ode, ode_growth = yearly_deaths_per_1000(scenario(iso, birth, death, "ode", years=20.0))
    abm, abm_growth = yearly_deaths_per_1000(scenario(iso, birth, death, "abm", years=20.0, n=30_000))
    assert ode[0] == pytest.approx(death, rel=0.04)
    assert abm[0] == pytest.approx(death, rel=0.12)                 # chance, at 30,000 agents
    assert ode_growth == pytest.approx(abm_growth, rel=0.03)        # the population after twenty years
    assert ode[-1] == pytest.approx(abm[-1], rel=0.25)
    # one rate for everyone, as before, misses how the deaths move with the ages: Kenya's population is young and ageing, Japan's old
    assert (abm[-1] > death * 1.1) and (ode[-1] > death * 1.1)


def test_a_country_without_the_table_keeps_one_rate_for_everyone():
    for solver in ("ode", "abm"):
        rates, _ = yearly_deaths_per_1000(scenario("ABW", 9.0, 8.0, solver, years=3.0, n=30_000))
        assert rates[-1] == pytest.approx(8.0, rel=0.02 if solver == "ode" else 0.15)


def test_the_library_model_takes_its_own_age_groups():
    p = scenario(years=2.0)
    p.disease.library, p.disease.r0_target = "covid", 0.5
    p = SimParamsV2.model_validate(p.model_dump())
    rates, _ = yearly_deaths_per_1000(p)
    assert rates[0] == pytest.approx(7.2, rel=0.04)
