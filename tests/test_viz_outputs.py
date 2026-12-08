"""Visualization round 2, 2026-12-08: the model's diagram, results by age group, and each replicate's own curve."""
import pytest

from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.replicates import CURVES, run_replicates
from sim.series import scaled_outcome, thin

SEIRS = {"model": "seirs", "dur_inf": {"mean_days": 6}, "dur_exp": {"mean_days": 3}, "dur_immune": {"mean_days": 200}, "p_death": 0.01}


def scenario(solver="ode", disease=None, run=None, **parts):
    return SimParamsV2.model_validate({"schema_version": 2, "disease": disease or SEIRS, "run": {"n_agents": 5000, "solver": solver, "sim_dur_years": 0.3, **(run or {})}, **parts})


def test_the_diagram_is_starsims_own_states_and_transitions():
    diagram = run_replicates(scenario())["stats"]["diagram"]
    assert sorted(diagram["states"]) == ["E", "I", "R", "S"]
    flows = {(f["from"], f["to"]): f for f in diagram["flows"]}
    assert set(flows) == {("S", "E"), ("E", "I"), ("I", "R"), ("I", None), ("R", "S")}
    assert flows[("S", "E")]["transmission"] and flows[("S", "E")]["name"] == "infection"
    assert flows[("I", None)]["name"] == "death" and "0.01" in flows[("I", None)]["detail"]
    assert not flows[("R", "S")]["transmission"] and "200 days" in flows[("R", "S")]["detail"]


def test_a_library_disease_has_its_own_diagram():
    diagram = run_replicates(scenario(disease={"library": "covid", "r0_target": 2.5}))["stats"]["diagram"]
    assert diagram["states"] == ["S", "E", "INS", "ISy", "ISev", "ICr", "R"]
    assert any(f["from"] == "ICr" and f["to"] is None for f in diagram["flows"])


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_a_model_split_by_age_reports_each_group(solver):
    payload = run_replicates(scenario(solver, network={"network_type": "age_structured"}))
    ages, series, stats = payload["stats"]["by_age"], payload["series"], payload["stats"]
    assert ages["groups"] == ["0-17", "18-64", "65+"]
    assert sum(ages["people"]) == pytest.approx(stats["n_agents"], rel=0.001)
    # the groups' infections are the infection flow's: the total also counts the people seeded
    assert sum(ages["infections"]) == pytest.approx(stats["total_infected"] - stats["seeds"], abs=2)
    assert sum(ages["deaths"]) == pytest.approx(stats["total_deaths"], abs=1)
    assert all(i <= p * 1.001 for i, p in zip(ages["infections"], ages["people"]))
    for k in range(3):
        assert len(series[f"new_infections_age{k}"]) == len(series["day"])
        assert sum(series[f"new_infections_age{k}"]) == pytest.approx(ages["infections"][k], abs=0.01)


def test_a_model_without_age_groups_reports_none():
    payload = run_replicates(scenario())
    assert "by_age" not in payload["stats"] and not [k for k in payload["series"] if "_age" in k]


def test_a_library_disease_reports_its_six_age_groups_with_deaths():
    ages = run_replicates(scenario(disease={"library": "covid", "r0_target": 2.5}, run={"n_agents": 200_000}))["stats"]["by_age"]
    assert len(ages["groups"]) == 6 and sum(ages["deaths"]) > 0
    assert ages["deaths"][-1] / ages["infections"][-1] > ages["deaths"][2] / ages["infections"][2]        # the oldest die most


def test_the_age_counts_are_scaled_to_the_population_with_the_rest():
    payload = run_replicates(scenario(network={"network_type": "age_structured"}))
    stats, series = scaled_outcome(payload["stats"], payload["series"], 100.0)
    assert stats["by_age"]["groups"] == ["0-17", "18-64", "65+"]
    assert sum(stats["by_age"]["people"]) == pytest.approx(500_000, rel=0.001)
    assert sum(series["new_infections_age1"]) == pytest.approx(100 * sum(payload["series"]["new_infections_age1"]), rel=0.01)
    assert len(thin(series, 20)["new_infections_age0"]) == len(thin(series, 20)["day"])


def test_each_replicate_has_its_own_curve_up_to_a_cap():
    payload = run_replicates(scenario("abm", run={"n_agents": 2000, "n_replicates": 4}))
    reps = payload["replicates"]
    assert reps["curves"] == reps["seeds"] and len(reps["curves"]) == 4
    for k, seed in enumerate(reps["curves"]):
        curve = payload["series"][f"n_infected_rep{k}"]
        assert len(curve) == len(payload["series"]["day"])
        assert max(curve) == pytest.approx(reps["stats"][reps["seeds"].index(seed)]["peak_infections"], abs=1)
    assert payload["series"][f"n_infected_rep{reps['seeds'].index(reps['representative'])}"] == payload["series"]["n_infected"]
    many = run_replicates(scenario("abm", run={"n_agents": 300, "n_replicates": CURVES + 5, "sim_dur_years": 0.1}))
    assert len(many["replicates"]["curves"]) == CURVES and len([k for k in many["series"] if "_rep" in k]) == CURVES
    assert many["replicates"]["curves"][0] == many["replicates"]["seeds"][0] and many["replicates"]["curves"][-1] == many["replicates"]["seeds"][-1]


def test_one_run_has_no_replicate_curves():
    payload = run_replicates(scenario())
    assert not [k for k in payload["series"] if "_rep" in k] and "replicates" not in payload
