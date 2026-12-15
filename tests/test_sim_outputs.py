"""extract(): the 8.6 series and the stats from a finished Starsim 4 sim."""
import pytest

from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.outputs import SERIES_KEYS, extract

BASE = {"day", "n_susceptible", "n_infectious", "n_infected", "new_infections", "cum_infections", "new_deaths", "cum_deaths"}
EXPECTED = {
    "sir": BASE | {"n_recovered"},
    "sis": BASE,
    "sirs": BASE | {"n_recovered"},
    "seir": BASE | {"n_recovered", "n_exposed"},
    "seirs": BASE | {"n_recovered", "n_exposed"},
    "seiar": BASE | {"n_recovered", "n_exposed", "n_asymptomatic"},
}
LATENT = {"mean_days": 3.0}
EXTRA = {"seir": dict(dur_exp=LATENT), "seirs": dict(dur_exp=LATENT, dur_immune={"mean_days": 60.0}), "seiar": dict(dur_exp=LATENT),
         "sirs": dict(dur_immune={"mean_days": 60.0})}
STATS = {"peak_infections", "peak_infectious", "peak_day", "total_infected", "total_deaths", "n_agents", "sim_days", "seeds_day0", "seeds", "solver", "r0_model"}


def run(model: str = "sir", days: int = 20, network: dict | None = None, interventions=(), demographics: dict | None = None, **disease):
    deaths = {} if model == "sis" else {"p_death": 0.3}
    body = {"disease": {"model": model, "seed": {"mode": "count", "value": 25}, **deaths, **EXTRA.get(model, {}), **disease},
            "network": network or {}, "demographics": demographics or {}, "interventions": list(interventions),
            "run": {"n_agents": 500, "sim_dur_years": days / 365, "rand_seed": 1, "solver": "ode"}}   # a compartmental model unless the scenario needs agents
    p = SimParamsV2.model_validate(body)
    sim = build_sim(p)
    sim.run()
    return extract(sim, p), sim


@pytest.mark.parametrize("model", sorted(EXPECTED))
def test_series_keys_lengths_and_stats(model):
    out, sim = run(model)
    series, stats = out["series"], out["stats"]
    assert set(out) == {"stats", "series"} and set(series) == EXPECTED[model] and set(SERIES_KEYS) >= EXPECTED[model] - {"day"}
    assert {len(v) for v in series.values()} == {21} and series["day"] == list(range(21))
    assert series["n_infected"] == pytest.approx([i + e for i, e in zip(series["n_infectious"], series.get("n_exposed", [0] * 21))])   # everyone carrying the infection: Starsim's `infected`
    assert set(stats) - {"repeat_infections", "diagram"} == STATS and stats["solver"] == "ode" and stats["r0_model"] == pytest.approx(2.125 if model == "seiar" else 2.5)   # seiar: 30% asymptomatic at half
    assert stats["sim_days"] == 21 and stats["n_agents"] == 500 and stats["seeds_day0"] == stats["seeds"] == 25
    assert stats["peak_infections"] == round(max(series["n_infected"])) and stats["peak_infectious"] == round(max(series["n_infectious"]))
    assert stats["peak_day"] == series["n_infected"].index(max(series["n_infected"]))
    assert stats.get("repeat_infections", False) == (model in ("sis", "sirs", "seirs"))
    assert stats["total_infected"] == round(series["cum_infections"][-1]) and stats["total_deaths"] == round(series["cum_deaths"][-1])
    assert all(isinstance(v, float) for key in series if key != "day" for v in series[key])


def test_the_day_zero_seeds_count_once_as_new_infections_on_day_zero():
    out, sim = run()
    infections = sim.results.sir.infection.values
    assert out["series"]["new_infections"][0] == pytest.approx(25 + infections[0])
    assert out["series"]["cum_infections"][-1] == pytest.approx(25 + infections.sum())


def test_seiar_infectious_count_includes_the_asymptomatic_and_excludes_the_exposed():
    out, _ = run("seiar")
    s = out["series"]
    assert all(i >= a for i, a in zip(s["n_infectious"], s["n_asymptomatic"])) and max(s["n_asymptomatic"]) > 0
    assert s["n_infectious"][0] == 25 and s["n_exposed"][0] == 0


def test_a_delayed_seeding_is_in_the_seeds_but_not_in_the_day_zero_seeds():
    out, _ = run(days=10, seed={"mode": "count", "value": 30, "day": 4})
    assert out["stats"]["seeds_day0"] == 0 and out["stats"]["seeds"] == 30
    assert out["series"]["cum_infections"][3] == 0 and out["series"]["cum_infections"][-1] >= 30


QUIET = {"beta": 0.001, "p_death": 0.0}       # R0 about 1e-4: the seeds are, in effect, the only infections


def test_delayed_seeds_are_infections_on_their_day():
    out, _ = run(days=10, seed={"mode": "count", "value": 30, "day": 4}, **QUIET)
    s = out["series"]
    assert s["new_infections"][4] == pytest.approx(30, abs=0.5) and s["cum_infections"][-1] == pytest.approx(30, abs=0.5)
    assert out["stats"]["total_infected"] == 30


def test_deaths_are_the_diseases_and_all_causes_come_only_with_demographics():
    out, _ = run(p_death=0.0, demographics={"use_demographics": True, "birth_rate": 20.0, "death_rate": 500.0})
    assert out["stats"]["total_deaths"] == 0 and out["series"]["cum_deaths_all"][-1] > 0
    out, _ = run()
    assert out["stats"]["total_deaths"] > 0 and "cum_deaths_all" not in out["series"]


def test_an_agent_run_has_whole_counts_and_r0_is_none_where_starsim_cannot_give_one():
    out, sim = run(network={"network_type": "hybrid"})
    assert sim.solver.name == "abm" and out["stats"]["solver"] == "abm"
    assert all(float(v).is_integer() for v in out["series"]["n_infectious"])
    assert out["stats"]["r0_model"] is None or out["stats"]["r0_model"] > 0


def test_the_model_r0_is_the_basic_one_whatever_reduction_runs_from_day_zero():
    # beta 22.8125 per year, 4 contacts a day and a 10-day constant infectious period: R0 = 4 × 22.8125 / 365 × 10 = 2.5
    out, _ = run(model="sis", days=40, beta=22.8125, dur_inf={"mean_days": 10.0},
                 interventions=[{"type": "contact_reduction", "scale": 0.7, "start_day": 0, "end_day": 30}])
    assert out["stats"]["r0_model"] == pytest.approx(2.5, rel=1e-6)


def test_lasting_contacts_report_no_model_r0():
    # Starsim's R0 lays the sim out as well-mixed contact, which lasting contacts are not: the true R0 is lower and has no closed form
    out, sim = run(model="sis", network={"contact_duration_days": 7.0})
    assert sim.solver.name == "abm" and out["stats"]["r0_model"] is None


def test_the_behaviour_response_reports_its_lowest_factor():
    out, _ = run(days=60, interventions=[{"type": "behavior_response", "scale": 0.6}])
    b = out["stats"]["behavior"]
    assert 0.4 < b["min_factor"] < 1 and 0 <= b["min_day"] <= 60
    assert "behavior" not in run()[0]["stats"]


@pytest.mark.parametrize("solver", ["abm", "ode"])
def test_campaign_delivered_counts_doses(solver):
    """Round-1 spec 4: a campaign's doses come from Starsim's delivered result, everyone eligible counted once."""
    body = {"disease": {"model": "sir", "beta": 0.01, "seed": {"mode": "count", "value": 2}},
            "interventions": [{"type": "vaccine", "kind": "campaign", "coverage": 0.5, "start_day": 0, "end_day": 30}],
            "run": {"n_agents": 10_000, "sim_dur_years": 60 / 365, "rand_seed": 1, "solver": solver}}
    p = SimParamsV2.model_validate(body)
    sim = build_sim(p)
    sim.run()
    stats = extract(sim, p)["stats"]
    assert 4_500 <= stats["delivered"]["vaccine_0"] <= 5_500


def test_treatment_delivered():
    out, _ = run("sir", days=60, interventions=[{"type": "treatment", "coverage": 1.0, "efficacy": 0.5}])
    assert out["stats"]["delivered"]["treatment_0"] > 0


def test_no_delivered_without_vaccine_or_treatment():
    out, _ = run("sir")
    assert "delivered" not in out["stats"]


def test_the_peak_counts_everyone_infected_and_repeat_infections_are_flagged():
    """Run audit, 2026-12-07: the headline peak follows Starsim's `infected` (the exposed too), and where people can be infected
    again or are born into the run the total over the starting population is infections per person."""
    out, _ = run("seir", days=60)
    s = out["series"]
    assert out["stats"]["peak_infections"] > out["stats"]["peak_infectious"] and max(s["n_exposed"]) > 0
    assert "repeat_infections" not in out["stats"]
    assert run("sis", days=30)[0]["stats"]["repeat_infections"] is True


def test_the_service_counts_a_fits_runs_as_the_fit_makes_them():
    import pathlib
    text = (pathlib.Path(__file__).parents[1] / "sim" / "service.py").read_text(encoding="utf-8")
    from epichat.sim.fit import MAX_RUNS
    assert f"FIT_RUNS = {MAX_RUNS} " in text
def test_births_flag_repeat_infections_only_when_they_add_many_people():
    """Review: a country scenario has births on by default; over one year they move the ratio by a fraction of a point."""
    year = run("sir", days=365, demographics={"use_demographics": True, "birth_rate": 27.0})[0]["stats"]
    decade = run("sir", days=3650, demographics={"use_demographics": True, "birth_rate": 27.0})[0]["stats"]
    assert "repeat_infections" not in year and decade["repeat_infections"] is True


def test_the_seeding_is_not_called_the_peak_while_the_infected_go_on_rising():
    """Review: with a latent period the infectious peak on day 0 at a large seeding, but the tiles' peak (everyone infected) comes weeks later."""
    from epichat.sim.diagnostics import diagnose
    from epichat.params import r0
    p = r0.with_r0(SimParamsV2.model_validate({"disease": {"model": "seir", "dur_exp": {"mean_days": 5, "sd_days": 1.5, "dist": "gamma"}, "seed": {"mode": "fraction", "value": 0.08}},
                                               "run": {"n_agents": 10000, "sim_dur_years": 0.5, "solver": "ode"}}), 1.5)
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    assert out["stats"]["peak_day"] > 5 and "instant_peak" not in [d.id for d in diagnose(p, out["series"], out["stats"], None, None)]


@pytest.mark.parametrize("disease", [{"model": "sir"}, {"model": "seir", "dur_exp": {"mean_days": 4}}, {"library": "covid", "r0_target": 2.5}], ids=["sir", "seir", "covid library"])
@pytest.mark.parametrize("day", [0, 20])
def test_a_compartmental_run_of_half_a_million_starts_from_exactly_the_ten_people_asked(disease, day):
    """The web app starts a compartmental run that has the default share from 10 people (2026-12-15): a count in the population
    itself, which has to be those people and not a rounding of them."""
    p = SimParamsV2.model_validate({"disease": {**disease, "seed": {"mode": "count", "value": 10, "day": day}}, "run": {"n_agents": 500_000, "sim_dur_years": 60 / 365, "solver": "ode"}})
    sim = build_sim(p)
    sim.run()
    stats = extract(sim, p)["stats"]
    assert stats["seeds"] == pytest.approx(10, abs=1e-6)
    assert stats["n_agents"] == 500_000


# Imported cases (manual testing, 2026-12-15): infections brought in from outside, every day of the run


@pytest.mark.parametrize("solver", ["ode", "abm"])
@pytest.mark.parametrize("per_day", [3, 0.25])
def test_imported_cases_arrive_at_their_rate_and_count_as_infections(solver, per_day):
    body = {"disease": {"model": "sir", "seed": {"mode": "count", "value": 25}, "imports_per_day": per_day, **QUIET},
            "run": {"n_agents": 5000, "sim_dur_years": 100 / 365, "rand_seed": 1, "solver": solver}}
    p = SimParamsV2.model_validate(body)
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    days = out["stats"]["sim_days"]
    # R0 about 1e-4: the starting cases and the imported ones are, in effect, the only infections
    assert out["stats"]["imported"] == pytest.approx(per_day * days, abs=1.5)
    assert out["stats"]["total_infected"] == pytest.approx(25 + per_day * days, abs=2.5)
    assert out["stats"]["seeds"] == out["stats"]["seeds_day0"] == 25          # the starting cases are not the imported ones
    assert sum(out["series"]["new_infections"][1:]) == pytest.approx(per_day * (days - 1), abs=2.5)
    assert out["series"]["n_infectious"][-1] > 0                              # the infection is still there at the end
    assert sim.solver.name == solver                                          # and it needs no agents


def test_without_imported_cases_the_run_has_no_such_event_and_no_such_number():
    out, sim = run(days=10)
    assert "imports" not in sim.results and "imported" not in out["stats"]


def test_imported_cases_start_a_second_wave_once_immunity_has_waned():
    from epichat.params import r0

    def waves(per_day: float) -> list[float]:
        body = {"disease": {"model": "sirs", "dur_inf": {"mean_days": 7}, "dur_immune": {"mean_days": 200}, "seed": {"mode": "count", "value": 20}, "imports_per_day": per_day},
                "run": {"n_agents": 20000, "sim_dur_years": 3.0, "rand_seed": 1, "solver": "abm"}}
        p = r0.with_r0(SimParamsV2.model_validate(body), 3.0)
        sim = build_sim(p)
        sim.run()
        return extract(sim, p)["series"]["n_infectious"]
    closed, open_ = waves(0), waves(1)
    # as agents the first wave burns out and nothing can start another; with a case a day from outside the infection returns
    assert max(closed[400:]) == 0
    assert max(open_[400:]) > 100


def test_a_compartmental_run_with_imported_cases_keeps_coming_back_too():
    from epichat.params import r0
    body = {"disease": {"model": "sirs", "dur_inf": {"mean_days": 7}, "dur_immune": {"mean_days": 200}, "seed": {"mode": "count", "value": 20}, "imports_per_day": 0.3},
            "run": {"n_agents": 20000, "sim_dur_years": 3.0, "solver": "ode"}}
    p = r0.with_r0(SimParamsV2.model_validate(body), 3.0)
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    assert out["stats"]["imported"] == pytest.approx(0.3 * out["stats"]["sim_days"], abs=1)
    assert max(out["series"]["n_infectious"][400:]) > 100
