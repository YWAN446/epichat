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


def test_a_compartmental_run_follows_the_ages_over_twenty_years():
    """Deterministic. One rate for everyone would stay at the crude rate; by age, deaths rise as an old population ages further."""
    japan, growth = yearly_deaths_per_1000(scenario("JPN", 6.3, 12.5, "ode", years=20.0))
    assert japan[0] == pytest.approx(12.5, rel=0.04)
    assert japan[-1] == pytest.approx(16.9, rel=0.03)               # 400,000 agents give 16.90 (review)
    assert growth == pytest.approx(0.837, rel=0.01)
    kenya, growth = yearly_deaths_per_1000(scenario("KEN", 27.0, 7.2, "ode", years=20.0))
    assert kenya[0] == pytest.approx(7.2, rel=0.04)
    assert 8.75 < kenya[-1] < 10.6                                  # agents give 8.75; the coarse groups overstate it (model.DEATH_AGE_EDGES)
    assert growth == pytest.approx(1.394, rel=0.03)                 # the agents' growth


def test_agents_follow_the_ages_too():
    """Japan, where the effect is far outside chance at 30,000 agents: 17 deaths per 1,000 in year 20 against the crude 12.5."""
    rates, growth = yearly_deaths_per_1000(scenario("JPN", 6.3, 12.5, "abm", years=20.0, n=30_000))
    assert rates[0] == pytest.approx(12.5, rel=0.2)
    assert rates[-1] > 12.5 * 1.2
    assert growth == pytest.approx(0.837, rel=0.03)


def test_the_oldest_agents_die_at_their_own_rate_not_the_life_tables_last_band():
    """Review: Starsim's open last band has a rate of 2 a year. At a low crude rate Japan's people of 100 and over all died in year one."""
    rates, _ = yearly_deaths_per_1000(scenario("JPN", 6.3, 0.5, "abm", years=1.0, n=100_000))
    assert rates[0] == pytest.approx(0.5, rel=0.5)                  # it was 1.5 and more


def test_a_vaccine_age_limit_above_the_table_does_not_break_the_groups():
    hist, mx = tables.age_histogram("KEN", 2024), tables.death_rates_by_age("KEN", 2024)
    rates = group_death_rates(mx, hist, [0, 18, 65, 110])
    assert rates[-1] == mx[-1] and all(np.isfinite(rates))
    p = scenario(years=1.0)
    p = SimParamsV2.model_validate(p.model_dump() | dict(interventions=[dict(type="vaccine", kind="campaign", coverage=0.3, efficacy=0.9, start_day=10, end_day=40, age_min=60, age_max=110)]))
    assert yearly_deaths_per_1000(p)[0][0] == pytest.approx(7.2, rel=0.05)


def test_a_country_without_the_table_keeps_one_rate_for_everyone():
    for solver in ("ode", "abm"):
        rates, _ = yearly_deaths_per_1000(scenario("ABW", 9.0, 8.0, solver, years=3.0, n=30_000))
        assert rates[-1] == pytest.approx(8.0, rel=0.02 if solver == "ode" else 0.15)


def test_the_library_model_takes_its_own_age_groups():
    p = scenario("JPN", 6.3, 12.5, years=20.0)
    p.disease.library, p.disease.r0_target = "covid", 0.5
    rates, _ = yearly_deaths_per_1000(SimParamsV2.model_validate(p.model_dump()))
    assert rates[0] == pytest.approx(12.5, rel=0.04)
    assert rates[-1] > 12.5 * 1.2                                    # by age: one rate for everyone would stay at 12.5


def test_starsims_r0_is_computed_on_the_scenarios_own_age_groups(monkeypatch):
    """Starsim 4.0.0 (its issue 1641): the next-generation calculation on the nine groups takes a fraction of a second, where it
    took 8 s of an 8.2 s run (44 s on production; live test, 2026-12-06), so the coarser groups it was given then are gone."""
    import time
    from epichat.sim import outputs

    p = scenario()
    assert len(age_edges(p)) == 9
    seen = []
    build = outputs.build_sim
    monkeypatch.setattr(outputs, "build_sim", lambda q: seen.append(len(age_edges(q))) or build(q))
    began = time.time()
    own = outputs.model_r0(p)
    assert seen == [9] and time.time() - began < 5
    assert own == pytest.approx(float(build_sim(p).init().diseases[0].R0()), rel=1e-9)
