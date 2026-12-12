"""The run-and-results audit (2026-12-07): the rule's starting R and die-out chance, the dated-measure note, and the checks
after a run that say when its numbers are not what they look like."""
import warnings

import pytest

from epichat.params import r0, solver
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.diagnostics import as_dicts, diagnose
from epichat.sim.outputs import extract

warnings.filterwarnings("ignore")
GAMMA = lambda mean: {"mean_days": mean, "sd_days": 0.3 * mean, "dist": "gamma"}


def v2(**parts) -> SimParamsV2:
    return SimParamsV2.model_validate({"schema_version": 2, **parts})


def checks(p: SimParamsV2) -> tuple[dict, dict]:
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    return out, {d["id"]: d for d in as_dicts(diagnose(p, out["series"], out["stats"], None, None))}


def test_r_at_the_start_with_immunity_by_age_is_starsims():
    """Adults 80% immune from past infection on the age-structured network: R0 times the share susceptible says 0.86, the
    next-generation value is 1.32, and that is Starsim's Rt() on day 0."""
    p = r0.with_r0(v2(network={"network_type": "age_structured"}, disease={"past_infection_frac": 0.8, "past_infection_min_age": 18},
                      run={"n_agents": 20000, "solver": "ode", "sim_dur_years": 0.1}), 2.0)
    assert 2.0 * (1 - r0.immune_at_start(p)) == pytest.approx(0.864, abs=0.01)
    sim = build_sim(p)
    sim.run()
    rt = sim.diseases[0].Rt()
    assert r0.r_start(p) == pytest.approx(float(getattr(rt, "values", rt)[0]), rel=1e-3) and r0.r_start(p) > 1.25
    same = r0.with_r0(v2(network={"network_type": "age_structured"}, disease={"past_infection_frac": 0.8}), 2.0)
    assert r0.r_start(same) == pytest.approx(0.4)                    # everyone alike: the plain product
    mixed = r0.with_r0(v2(disease={"past_infection_frac": 0.8, "past_infection_min_age": 18}), 2.0)
    assert r0.r_start(mixed) == pytest.approx(2.0 * (1 - r0.immune_at_start(mixed)))      # well mixed: who is immune does not matter
    # ... unless susceptibility differs by age too (review): the elderly twice as susceptible, the adults immune
    byage = r0.with_r0(v2(disease={"rel_sus_age": {"children": 0.2, "adults": 1, "elderly": 2}, "past_infection_frac": 0.8, "past_infection_min_age": 18},
                          run={"n_agents": 20000, "solver": "ode", "sim_dur_years": 0.1}), 3.0)
    sim = build_sim(byage)
    sim.run()
    rt = sim.diseases[0].Rt()
    assert r0.r_start(byage) == pytest.approx(float(getattr(rt, "values", rt)[0]), rel=0.01) and r0.r_start(byage) < 1 < 3.0 * (1 - r0.immune_at_start(byage))


def test_the_die_out_chance_grows_with_the_spread_of_the_infectious_period():
    """One seed at R0 2.5: 10.7% with a fixed period, 40% with a period as variable as its mean (simulated 39%)."""
    at = lambda dur: solver.dieout_chance(r0.with_r0(v2(disease={"dur_inf": dur, "seed": {"mode": "count", "value": 1}}), 2.5), 2.5)
    assert at({"mean_days": 7, "sd_days": None, "dist": "constant"}) == pytest.approx(0.107, abs=0.002)
    assert at({"mean_days": 7, "sd_days": 7.0, "dist": "gamma"}) == pytest.approx(0.4, abs=0.002)
    assert 0.107 < at(GAMMA(7)) < 0.15
    assert at({"mean_days": 7, "sd_days": 7.0, "dist": "lognormal"}) == pytest.approx(0.33, abs=0.01)       # simulated 34%: not the gamma's 40%
    three = r0.with_r0(v2(disease={"dur_inf": {"mean_days": 7, "sd_days": 7.0, "dist": "gamma"}, "seed": {"mode": "count", "value": 3}}), 2.5)
    assert "early_dieout" in [r["code"] for r in solver.recommend_solver(three)["reasons"]]         # 6%: the Poisson rule said 0.1%


def test_a_dated_measure_is_not_called_the_same_in_both_modes():
    codes = lambda p: [r["code"] for r in solver.recommend_solver(p)["reasons"]]
    closure = {"type": "contact_reduction", "scale": 0.3, "start_day": 20, "end_day": 60}
    assert codes(v2()) == ["same_answer"]
    assert codes(v2(interventions=[closure])) == ["dated_measure"]
    assert codes(v2(interventions=[{"type": "vaccine", "kind": "campaign", "coverage": 0.5, "start_day": 0, "end_day": 30}])) == ["dated_measure"]
    assert codes(v2(interventions=[{"type": "contact_reduction", "scale": 0.3}])) == ["same_answer"]          # from day 0, for good
    assert codes(v2(interventions=[{"type": "contact_reduction", "scale": 0.3, "start_day": 0, "end_day": 365}])) == ["same_answer"]      # to the end of the run
    assert codes(v2(interventions=[{"type": "behavior_response", "scale": 0.5, "start_day": 30, "end_day": 90}])) == ["dated_measure"]
    both = codes(v2(disease={"seed": {"mode": "count", "value": 1}}, interventions=[closure]))
    assert both[0] == "early_dieout" and both[-1] == "dated_measure"
    assert "dated_measure" not in solver.AGENT_CODES                 # adding a measure does not reopen the choice of mode


def test_a_treatment_or_an_isolation_with_a_latent_period_is_not_called_the_same_in_both_modes():
    """Review of 2026-12-11: as agents a case in a model with a latent period is first offered it a day later than in the
    compartmental run (2 to 4 points of people infected at a coverage of 50%), and the advice said "the same final size"."""
    codes = lambda p: [r["code"] for r in solver.recommend_solver(p)["reasons"]]
    isolation, treatment = {"type": "isolation", "coverage": 0.5}, {"type": "treatment", "coverage": 0.5}
    latent, plain = {"model": "seir", "dur_exp": {"mean_days": 3}}, {"model": "sir"}
    assert codes(v2(disease=latent, interventions=[isolation])) == ["case_measure"] == codes(v2(disease=latent, interventions=[treatment]))
    assert codes(v2(disease=plain, interventions=[isolation])) == ["same_answer"] == codes(v2(disease=plain, interventions=[treatment]))
    assert codes(v2(disease=latent, interventions=[{"type": "testing", "coverage": 0.2}])) == ["same_answer"]        # rounds: within a point
    assert codes(v2(disease=latent, interventions=[dict(isolation, start_day=30)])) == ["dated_measure", "case_measure"]
    few = codes(v2(disease=dict(latent, seed={"mode": "count", "value": 1}), interventions=[isolation]))
    assert few[0] == "early_dieout" and few[-1] == "case_measure" and "case_measure" not in solver.AGENT_CODES
    advice = solver.recommend_solver(v2(disease=latent, interventions=[isolation]))
    assert advice["recommended"] == "ode" and advice["required"] is False and "a day later" in advice["reasons"][0]["text"]


def test_a_compartmental_run_that_comes_back_from_under_one_person_says_so():
    """SIRS, R0 2.5, immunity for 180 days, three years, a million people: the infected fall to a fraction of one person after
    the first wave, and every later wave grows from that fraction."""
    sirs = lambda solver_: r0.with_r0(v2(disease={"model": "sirs", "dur_inf": GAMMA(7), "dur_immune": GAMMA(180)},
                                         run={"n_agents": 1_000_000 if solver_ == "ode" else 20_000, "sim_dur_years": 3, "solver": solver_}), 2.5)
    out, found = checks(sirs("ode"))
    d = found["sub_person_rebound"]
    assert d["evidence"]["lowest_infected"] < 1e-3 and d["evidence"]["later_peak"] > 1000
    assert d["levers"][0]["patch"] == {"run.solver": "abm"} and d["levers"][0]["label"] == "Rerun as agents"
    assert out["stats"]["repeat_infections"] and "well_mixed" not in found and "unfinished" not in found
    assert "sub_person_rebound" not in checks(sirs("abm"))[1]
    plain = r0.with_r0(v2(run={"n_agents": 1_000_000, "solver": "ode"}), 2.5)
    assert "sub_person_rebound" not in checks(plain)[1]              # one wave that ends: nothing comes back


def test_a_slow_epidemic_cut_off_by_the_run_gets_a_duration_that_shows_its_end():
    """TB-like (R0 2, 60 days latent, 180 infectious): 0.5% infected after one year of an epidemic that takes about seven."""
    tb = lambda years: r0.with_r0(v2(disease={"model": "seir", "dur_exp": GAMMA(60), "dur_inf": GAMMA(180)},
                                     run={"n_agents": 1_000_000, "sim_dur_years": years, "solver": "ode"}), 2.0)
    out, found = checks(tb(1))
    lever = found["unfinished"]["levers"][0]
    assert out["stats"]["total_infected"] < 20_000 and 5 <= lever["patch"]["run.sim_dur_years"] <= 14
    assert lever["label"] == f"Run for {lever['patch']['run.sim_dur_years']:g} years"
    # review: the suggested duration is long enough, on a faster epidemic too (R0 2, 100 days infectious, half a year run)
    fast = lambda years: r0.with_r0(v2(disease={"dur_inf": GAMMA(100)}, run={"n_agents": 1_000_000, "sim_dur_years": years, "solver": "ode"}), 2.0)
    again = checks(fast(0.5))[1]["unfinished"]["levers"][0]["patch"]["run.sim_dur_years"]
    assert 2.25 <= again <= 4 and "unfinished" not in checks(fast(again))[1]
    out, found = checks(tb(lever["patch"]["run.sim_dur_years"]))
    assert "unfinished" not in found and out["stats"]["total_infected"] > 700_000



def test_the_final_size_check_leaves_susceptibility_by_age_alone():
    p = r0.with_r0(v2(disease={"rel_sus_age": {"children": 0.2, "adults": 1, "elderly": 2}}, run={"n_agents": 100_000, "solver": "ode"}), 2.5)
    assert "final_size_gap" not in checks(p)[1]


def test_a_fixed_period_of_part_days_runs_at_the_configured_r0_in_both_modes():
    """Starsim 4.0.0 (its issue 1651): a compartmental model no longer rounds a fixed period to whole days (1.5 days ran as 1, so
    an R0 of 2 ran as 1.33), and Starsim's own R0() is the configured one in both modes. EpiChat refused such a period on a
    compartmental run and warned of it; both are gone."""
    p = r0.with_r0(v2(disease={"dur_inf": {"mean_days": 1.5, "sd_days": None, "dist": "constant"}}, run={"n_agents": 100_000, "solver": "ode"}), 2.0)
    out, found = checks(p)
    assert out["stats"]["r0_model"] == pytest.approx(2.0, abs=0.01) and "r0_differs" not in found
    assert out["stats"]["total_infected"] / 100_000 == pytest.approx(0.797, abs=0.005)             # the final size of an R0 of 2
    agents = r0.with_r0(v2(disease={"dur_inf": {"mean_days": 2.5, "sd_days": None, "dist": "constant"}, "seed": {"mode": "count", "value": 500}}, run={"n_agents": 50_000, "solver": "abm", "sim_dur_years": 0.6}), 1.5)
    out_agents, found_agents = checks(agents)
    assert out_agents["stats"]["r0_model"] == pytest.approx(1.5, abs=0.01)
    assert out_agents["stats"]["total_infected"] / 50_000 == pytest.approx(0.583, abs=0.02)
    sis = r0.with_r0(v2(disease={"model": "sis", "dur_inf": GAMMA(7), "initial_immune_frac": 0.3}, run={"n_agents": 100_000, "solver": "ode"}), 2.3)
    out, found = checks(sis)
    assert "unfinished" not in found
