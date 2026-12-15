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


KENYA = {"use_demographics": True, "country": "KEN", "birth_rate": 27.1, "death_rate": 7.2, "age_pct_under18": 44, "age_pct_18_64": 53, "age_pct_over65": 3}
SPLIT = [
    {"network": {"network_type": "age_structured"}},
    {"disease_extra": {"rel_sus_cv": 0.8}},
    {"demographics": KENYA},
    {"demographics": {**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, "disease_extra": {"p_death": 0.01}},         # nine age groups
    {"network": {"network_type": "age_structured"}, "n": 5000, "solver": "abm"},
]


def with_disease(p, extra):
    return SimParamsV2.model_validate({**p.model_dump(), "disease": {**p.disease.model_dump(), **extra}}) if extra else p


@pytest.mark.parametrize("parts", SPLIT)
def test_a_model_split_by_age_or_by_susceptibility_carries_rt(parts):
    """Starsim 4.0.0 (its issue 1641): Rt() of such a model takes milliseconds a day, where it took half a minute a year."""
    parts = dict(parts)
    p = with_disease(scenario(**{k: v for k, v in parts.items() if k != "disease_extra"}), parts.get("disease_extra"))
    series = run_replicates(p)["series"]
    rt = series["rt"]
    assert len(rt) == len(series["day"]) and rt[0] == pytest.approx(2.5, abs=0.06) and rt[-1] < 1
    # everyone infected, the latent too, peaks about where Rt crosses 1: on that day with contacts by age (1.00), a few days
    # later where the groups differ in susceptibility or people are born and age (0.89 to 0.94; Rt falls about 0.03 a day there)
    peak = int(np.argmax(series["n_infected"]))
    assert rt[peak] == pytest.approx(1.0, abs=0.12) and rt[max(0, peak - 12)] > 1.05


def test_rt_of_a_model_with_age_mixing_drops_while_contacts_are_cut():
    cut = [{"type": "contact_reduction", "scale": 0.5, "start_day": 20, "end_day": 50}]
    rt = run_replicates(scenario(network={"network_type": "age_structured"}, interventions=cut))["series"]["rt"]
    assert rt[25] < 0.6 * rt[19] and rt[52] > 1.5 * rt[49]


CAMPAIGN = {"type": "vaccine", "kind": "campaign", "coverage": 0.5, "start_day": 10, "end_day": 30}


@pytest.mark.parametrize("parts", [
    {"network": {"network_type": "age_structured"}, "interventions": [CAMPAIGN]},
    {"interventions": [{**CAMPAIGN, "age_min": 5, "age_max": 17}]},
    {"interventions": [{**CAMPAIGN, "age_min": 5, "age_max": 17}], "n": 5000, "solver": "abm"},
])
def test_a_model_split_by_age_carries_rt_with_a_vaccine_too(parts):
    """Starsim's Rt() reads the people in each group from the results, which are kept by every group, the vaccine's included
    (builder.CROSS_DELIVERIES): kept by age alone, it failed on such a model."""
    rt = run_replicates(scenario(**parts))["series"]["rt"]
    assert rt[0] == pytest.approx(2.5, abs=0.06) and rt[31] < rt[9] - 0.2 and rt[-1] < 1


@pytest.mark.parametrize("parts, why", [
    ({"network": {"network_type": "hybrid"}, "n": 3000, "solver": "abm"}, "agents"),
    ({"demographics": {**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, "run": {"sim_dur_years": 10},
      "interventions": [{"type": "vaccine", "coverage": 0.8, "start_day": 1, "at_age_months": 9}]}, "long"),                    # ten age groups, each in four by the vaccine, over ten years
    ({"interventions": [{"type": "testing", "coverage": 0.5, "start_day": 0}]}, "measures"),
    # isolation after a delay runs as agents too, on contacts that are well mixed: the measure is the reason (review, 2026-12-15)
    ({"interventions": [{"type": "isolation", "coverage": 0.5, "start_day": 0, "delay_days": 2}], "n": 3000, "solver": "abm"}, "measures"),
])
def test_no_rt_where_starsim_gives_none_or_takes_long(parts, why):
    """The hybrid network has no compartmental form; and Rt() takes longer with more groups, so a long run of many has none,
    even worked out on some of the days. The run says why it has none (manual testing, 2026-12-15: the runs compared drew
    one run's Rt with no word about the other)."""
    out = run_replicates(scenario(**parts))
    assert "rt" not in out["series"] and out["stats"]["rt_missing"] == why


@pytest.mark.parametrize("parts", [
    {"demographics": {**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, "run": {"sim_dur_years": 10}},             # 9 age groups over ten years
    {"demographics": {**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, "run": {"sim_dur_years": 3},
     "interventions": [{"type": "vaccine", "coverage": 0.8, "start_day": 1, "at_age_months": 9}]},                              # ten age groups, each in four by the vaccine
])
def test_a_long_run_of_many_groups_carries_rt(parts):
    """Manual testing, 2026-12-15: ten years of influenza in Brazil (nine age groups) had no Rt view, and the runs compared
    drew the one-year run's alone. Rt is worked out on some of the days there, spread over the run."""
    out = run_replicates(scenario(**parts))
    rt = out["series"]["rt"]
    assert len(rt) == len(out["series"]["day"]) and rt[0] == pytest.approx(2.5, abs=0.06) and "rt_missing" not in out["stats"]


def test_the_days_of_a_long_run_follow_the_susceptible(monkeypatch):
    """Spread over the run, half of the days are where the susceptible move: a sharp epidemic's Rt falls within days, and
    days set evenly would draw that fall as a slope (measured 2026-12-15: off by 1.4 on a measles-like run of ten years)."""
    from epichat.sim import outputs
    from epichat.sim.builder import build_sim

    p = r0.with_r0(scenario(demographics={**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, run={"sim_dur_years": 2}), 12)
    sim = build_sim(p).run()
    results = sim.results[sim.diseases[0].name]
    n, groups = len(results.S), outputs.group_count(sim)
    monkeypatch.setattr(outputs, "RT_SPLIT_SECONDS", outputs.rt_seconds(n, groups, p) / 12)          # as if it took twelve times the time allowed
    step = outputs.rt_step(n, groups, p)
    assert outputs.RT_MAX_STEP < step <= outputs.RT_LONG_STEP
    susceptible = np.asarray(results.S.values, dtype=float)
    days = outputs.rt_days(n, step, p, outputs.rt_moves(sim, p))
    assert len(days) <= n / step + 2 and {0, n - 1} <= set(days.tolist()) and np.diff(days).max() <= 2 * step
    fall = int(np.argmin(np.diff(susceptible)))                         # the day the susceptible fall fastest
    assert np.sum(np.abs(days - fall) <= step) >= 5                     # where evenly there would be two or three
    rt, why = outputs.rt_or_reason(sim, p)
    every_day = np.asarray(sim.diseases[0].Rt().values, dtype=float)
    assert why is None and len(rt) == n and np.abs(np.array(rt) - every_day).max() < 0.25       # 2% of R0, on a twelfth of the days
    evenly = outputs.rt_days(n, step, p)
    line = np.interp(np.arange(n), evenly, outputs._rt_on(sim, evenly))
    assert np.abs(line - every_day).max() > 3 * np.abs(np.array(rt) - every_day).max()


@pytest.mark.parametrize("parts", [
    {"interventions": [{"type": "vaccine", "kind": "campaign", "coverage": 0.8, "start_day": 20, "end_day": 100}]},       # the susceptible pass to the vaccine's group while their total stays
    {"network": {"network_type": "age_structured"}, "interventions": [{"type": "behavior_response", "scale": 0.6, "half_prevalence": 0.002, "start_day": 0}]},     # moves with the infectious, in the growth, before the susceptible have
])
def test_the_days_of_a_long_run_follow_a_vaccine_and_a_behavior_response_too(monkeypatch, parts):
    """Review, 2026-12-15: placed by the susceptible as one total, the days missed what moves Rt while that total barely does:
    a campaign's people passing to the vaccine's group, and a behavior response in the growth of an epidemic. Measured on a
    year at the widest spacing against Rt day by day: the campaign 0.14 by the total and 0.05 by each group; the response
    0.19 and 0.07."""
    from epichat.sim import outputs
    from epichat.sim.builder import build_sim

    p = scenario(run={"sim_dur_years": 1}, **parts)
    sim = build_sim(p).run()
    results = sim.results[sim.diseases[0].name]
    n, groups = len(results.S), outputs.group_count(sim)
    monkeypatch.setattr(outputs, "RT_SPLIT_SECONDS", outputs.rt_seconds(n, groups, p) / (outputs.RT_LONG_STEP - 0.5))
    assert outputs.rt_step(n, groups, p) == outputs.RT_LONG_STEP
    every_day = np.asarray(sim.diseases[0].Rt().values, dtype=float)
    rt, why = outputs.rt_or_reason(sim, p)
    assert why is None and len(rt) == n
    error = np.abs(np.array(rt) - every_day).max()
    total = outputs.rt_days(n, outputs.RT_LONG_STEP, p, [np.asarray(results.S.values, dtype=float)])        # as before: by the total alone
    by_total = np.abs(np.interp(np.arange(n), total, outputs._rt_on(sim, total)) - every_day).max()
    assert error < 0.1 and error < 0.6 * by_total, (error, by_total)


def test_why_a_run_has_no_rt_is_said_of_the_run_and_not_of_one_replicate():
    """Review, 2026-12-15: the reason was put in the shown replicate's own stats, so one row of the replicates' list carried it."""
    payload = run_replicates(scenario(n=3000, solver="abm", run={"n_replicates": 3}, network={"network_type": "hybrid"}))
    assert payload["stats"]["rt_missing"] == "agents" and "rt" not in payload["series"]
    assert len(payload["replicates"]["stats"]) == 3 and not any("rt_missing" in row for row in payload["replicates"]["stats"])


ROUTINE = {"type": "vaccine", "coverage": 0.8, "start_day": 1, "at_age_months": 9}


def test_a_model_of_many_groups_has_rt_worked_out_every_few_days():
    """Test run of 2026-12-11: a campaign for the under-fives on a country's nine age groups had no Rt view (18 groups, 8
    seconds a year). Rt is now worked out every few days there, and on each day around a measure's start and end."""
    from epichat.sim.builder import build_sim
    from epichat.sim.outputs import RT_MAX_STEP, group_count, reproduction_number, rt_days, rt_step

    cut = {"type": "contact_reduction", "scale": 0.5, "start_day": 20, "end_day": 50}
    p = scenario(demographics={**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, network={"network_type": "age_structured"}, run={"sim_dur_years": 1},
                 interventions=[ROUTINE, cut])
    sim = build_sim(p).run()
    results = sim.results[sim.diseases[0].name]
    n, groups = len(results.S), group_count(sim)
    step = rt_step(n, groups, p)
    assert groups == 40 and 1 < step <= RT_MAX_STEP
    days = rt_days(n, step, p)
    assert len(days) < n / step + 12 and {0, 19, 20, 21, 22, 49, 50, 51, 52, n - 1} <= set(days.tolist())
    shapes = {name: np.shape(result.strata) for name, result in results.items() if getattr(result, "strata", None) is not None}
    rt = np.array(reproduction_number(sim, p))
    # the results by group are as they were: every day, for the By age view and for Starsim's own Rt()
    assert shapes and all(np.shape(results[name].strata) == shape and results[name].group_ti is None for name, shape in shapes.items())
    every_day = np.asarray(sim.diseases[0].Rt().values, dtype=float)
    assert len(rt) == n == len(every_day) and np.abs(rt - every_day).max() < 0.05
    assert rt[0] == pytest.approx(2.5, abs=0.06) and rt[-1] < 1
    assert rt[21] < 0.6 * rt[19] and rt[52] > 1.5 * rt[50]             # the measure's jump stays a jump


def test_the_results_by_group_are_put_back_when_starsim_gives_no_rt(monkeypatch):
    from epichat.sim.builder import build_sim
    from epichat.sim.outputs import reproduction_number, rt_step

    p = scenario(demographics={**KENYA, "age_source": "un_wpp", "demographics_year": 2024}, network={"network_type": "age_structured"}, run={"sim_dur_years": 1}, interventions=[ROUTINE])
    sim = build_sim(p).run()
    results = sim.results[sim.diseases[0].name]
    assert rt_step(len(results.S), 40, p) > 1
    shapes = {name: np.shape(result.strata) for name, result in results.items() if getattr(result, "strata", None) is not None}
    seen = {}

    def fails():
        seen.update({name: np.shape(results[name].strata) for name in shapes})          # as Rt() finds them: kept on some days
        raise RuntimeError("no Rt")

    monkeypatch.setattr(sim.diseases[0], "Rt", fails)
    assert reproduction_number(sim, p) is None
    assert any(seen[name][0] < shapes[name][0] for name in shapes)
    assert all(np.shape(results[name].strata) == shape and results[name].group_ti is None for name, shape in shapes.items())


def test_rt_is_worked_out_each_day_where_that_is_quick():
    from epichat.sim.outputs import rt_days, rt_step

    p = scenario()
    assert rt_step(366, 1, p) == 1 and rt_step(3660, 1, p) == 1 and rt_step(366, 9, p) == 1          # no groups, or quick enough
    assert rt_step(366, 18, p) == 2 and rt_step(1096, 9, p) == 3 and rt_step(366, 40, p) == 3
    assert rt_step(3651, 9, p) == 7 and rt_step(1096, 40, p) == 9                                    # ten years; three with routine vaccination: spread
    assert rt_step(3651, 40, p) is None and rt_step(7301, 18, p) is None                             # ten years with routine vaccination; twenty of 18 groups
    assert rt_days(10, 4, p).tolist() == [0, 4, 8, 9]
    # beyond four days apart, and given the susceptible: half the days evenly, half where the susceptible move (here days 40 to 49)
    susceptible = [100.0] * 40 + [100.0 - 10 * k for k in range(1, 11)] + [0.0] * 50
    assert rt_days(100, 10, p, [susceptible]).tolist() == [0, 20, 40, 42, 44, 47, 49, 60, 80, 99]
    assert rt_days(100, 10, p).tolist() == list(range(0, 100, 10)) + [99] and rt_days(100, 4, p, [susceptible]).tolist() == list(range(0, 100, 4)) + [99]
    assert rt_days(100, 10, p, [[50.0] * 100]).tolist() == list(range(0, 100, 10)) + [99]            # nobody moves: every tenth day, as without
    # by group: people who pass from one group to another on days 70 to 79 (a vaccine) move Rt though their total stays
    groups = [[100.0, 0.0]] * 70 + [[100.0 - 10 * k, 10.0 * k] for k in range(1, 11)] + [[0.0, 100.0]] * 20
    assert rt_days(100, 10, p, [groups]).tolist() == [0, 20, 40, 60, 72, 74, 77, 79, 80, 99]
    assert rt_days(100, 10, p, [np.sum(groups, axis=1)]).tolist() == list(range(0, 100, 10)) + [99]
    # two series: each weighs the same, however large its numbers (the second moves on day 20 alone, and takes half the days placed)
    small, large = ([v] * 20 + [0.0] * 80 for v in (1e-3, 1e6))
    assert rt_days(100, 10, p, [susceptible, small]).tolist() == rt_days(100, 10, p, [susceptible, large]).tolist()
    assert len([d for d in rt_days(100, 10, p, [susceptible, small]) if 40 < d < 50]) < len([d for d in rt_days(100, 10, p, [susceptible]) if 40 < d < 50])
    late = scenario(interventions=[{"type": "transmission_reduction", "scale": 0.5, "start_day": 145, "end_day": None}])
    assert rt_days(147, 50, late).tolist() == [0, 50, 100, 144, 145, 146]                            # no day past the run
    # a vaccine's protection ends at once, so many days after the campaign's days: those days are worked out too
    waning = scenario(interventions=[{**CAMPAIGN, "protection_days": 60}])
    assert rt_days(147, 200, waning).tolist() == [0, 9, 10, 11, 12, 29, 30, 31, 32, 69, 70, 71, 72, 89, 90, 91, 92, 146]


def test_the_time_rt_is_expected_to_take_grows_with_the_days_and_the_groups():
    from epichat.sim.builder import build_sim
    from epichat.sim.outputs import RT_SPLIT_SECONDS, compartments, group_count, rt_seconds

    p = scenario()
    assert rt_seconds(366, 9, p) < RT_SPLIT_SECONDS < rt_seconds(366, 40, p) and rt_seconds(1096, 9, p) > RT_SPLIT_SECONDS
    count = lambda **parts: group_count(build_sim(scenario(**parts)).run())
    assert count() == 1 and count(network={"network_type": "age_structured"}) == 3
    assert count(interventions=[{**CAMPAIGN, "age_min": 5, "age_max": 17}]) == 10          # five age groups, vaccinated or not
    # the compartments are those of the model as an ODE, a period as its stages; more of them, and a library disease, take longer
    assert compartments(p) == build_sim(p).init().diseases[0].engine.y.shape[0] == 24
    narrow = with_disease(p, {"dur_inf": {"mean_days": 6, "sd_days": 0.6, "dist": "gamma"}, "dur_exp": {"mean_days": 3, "sd_days": 0.3, "dist": "gamma"}})
    assert compartments(narrow) == build_sim(narrow).init().diseases[0].engine.y.shape[0] == 102
    assert rt_seconds(366, 3, narrow) > 1.8 * rt_seconds(366, 3, p)
    library = SimParamsV2.model_validate({"schema_version": 2, "disease": {"library": "covid", "r0_target": 2.5}})
    assert compartments(library) == 7 and rt_seconds(366, 6, library) == pytest.approx(2.5 * 366 * (1.5 + 6 * (0.6 + 0.02 * 7)) / 1000)


def test_rt_starts_at_r0_with_a_vaccine_whose_campaign_has_not_begun():
    """Review, 2026-12-11: with the results kept without the vaccine's groups, Starsim's Rt() of a plain model with a campaign
    began at 1.25 where R0 is 2.5 and nobody was vaccinated yet (0.68 with a waning vaccine). Kept by every group, it is right."""
    for extra in ({}, {"protection_days": 60}):
        rt = run_replicates(scenario(interventions=[{**CAMPAIGN, **extra}]))["series"]["rt"]
        assert rt[0] == pytest.approx(2.5, abs=0.02) and rt[9] > 2.3 and rt[31] < rt[9] - 0.3


def test_a_run_of_replicates_has_the_rt_of_the_one_shown_whichever_it_is():
    """Review, 2026-12-11: each replicate had its own Rt until a time budget ran out, so a late representative had none."""
    payload = run_replicates(scenario(n=4000, solver="abm", run={"n_replicates": 5}, network={"network_type": "age_structured"}))
    rt, own = payload["series"]["rt"], payload["series"]["n_infected"]
    assert len(rt) == len(own) and rt[0] == pytest.approx(2.5, abs=0.1)
    peak = int(np.argmax(own))
    assert rt[peak] == pytest.approx(1.0, abs=0.2)             # of this replicate's own curve


def test_a_plain_model_keeps_rt_with_a_vaccine_and_on_a_long_run():
    assert "rt" in run_replicates(scenario(interventions=[CAMPAIGN], run={"sim_dur_years": 3}))["series"]


def test_rt_is_not_scaled_to_the_population():
    _, series = scaled_outcome({"peak_infections": 5}, {"day": [0, 1], "n_infected": [1.0, 2.0], "rt": [2.5, 1.25]}, 100.0)
    assert series["rt"] == [2.5, 1.25] and series["n_infected"] == [100, 200]


@pytest.mark.parametrize("measure", [{"type": "treatment", "coverage": 0.9, "start_day": 0}, {"type": "testing", "coverage": 0.5, "start_day": 0}])
def test_a_run_with_treatment_or_testing_carries_no_rt(measure):
    """Review, 2026-12-08: they shorten the infectious period, which Starsim's Rt() does not count: its line stayed at R0."""
    assert "rt" not in run_replicates(scenario(interventions=[measure]))["series"]
