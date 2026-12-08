"""Run audit, 2026-12-07: replicates that died out early are counted, and the shown run and the bands are of those that took off;
Starsim's note on a coarse step reaches the checks after a run."""
import warnings

from epichat.params import r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.diagnostics import as_dicts, diagnose
from epichat.sim.outputs import extract
from epichat.sim.replicates import run_replicates

warnings.filterwarnings("ignore")


def v2(**parts) -> SimParamsV2:
    return SimParamsV2.model_validate({"schema_version": 2, **parts})


def test_die_outs_are_marked_and_left_out_of_the_shown_run_and_the_bands():
    """R0 1.8 from one seed: about a third of outbreaks die out by chance."""
    p = r0.with_r0(v2(disease={"seed": {"mode": "count", "value": 1}}, run={"n_agents": 3000, "sim_dur_years": 0.6, "n_replicates": 12, "solver": "abm", "rand_seed": 1}), 1.8)
    out = run_replicates(p)
    stats = out["replicates"]["stats"]
    died = [s for s in stats if s.get("died_out")]
    took_off = [s for s in stats if not s.get("died_out")]
    assert 1 <= len(died) <= 8 and all(s["total_infected"] < 30 for s in died) and all(s["total_infected"] > 1000 for s in took_off)
    assert not out["stats"].get("died_out") and out["stats"]["total_infected"] > 1000            # the shown run took off
    low = out["replicates"]["bands"]["cum_infections"]["p10"][-1]
    assert low > 1000                                                                             # the band is of the take-offs
    one = run_replicates(p, n=1)
    assert "replicates" not in one and "died_out" not in one["stats"]


def test_a_scenario_held_down_on_purpose_has_no_die_outs():
    """Review: with R below 1, or a strong measure from day 0, small outbreaks are the scenario's result, not chance die-outs."""
    low = r0.with_r0(v2(disease={"seed": {"mode": "count", "value": 20}}, run={"n_agents": 3000, "sim_dur_years": 0.4, "n_replicates": 6, "solver": "abm"}), 0.4)
    held = r0.with_r0(v2(disease={"seed": {"mode": "count", "value": 2}}, interventions=[{"type": "transmission_reduction", "scale": 0.8}],
                         run={"n_agents": 3000, "sim_dur_years": 0.4, "n_replicates": 6, "solver": "abm"}), 2.5)
    for p in (low, held):
        out = run_replicates(p)
        assert not any(s.get("died_out") for s in out["replicates"]["stats"]) and "cum_infections" in out["replicates"]["bands"]


def test_most_replicates_dying_out_keeps_the_offer_of_more_seeds_and_one_take_off_has_no_band():
    p = r0.with_r0(v2(disease={"seed": {"mode": "count", "value": 1}}, run={"n_agents": 3000, "sim_dur_years": 1, "n_replicates": 12, "solver": "abm", "rand_seed": 1}), 1.25)
    out = run_replicates(p)
    stats = out["replicates"]["stats"]
    died = sum(1 for s in stats if s.get("died_out"))
    assert 6 <= died < 12 and not out["stats"].get("died_out")
    found = {d["id"]: d for d in as_dicts(diagnose(p, out["series"], out["stats"], out["replicates"], None))}
    assert found["most_died_out"]["title"] == f"{died} of 12 replicates died out early"
    assert found["most_died_out"]["levers"][0]["patch"]["disease.seed.value"] == 10 and "early_fadeout" not in found
    assert found.get("high_variance", {"evidence": {"faded_out_share": round(died / 12, 2)}})["evidence"]["faded_out_share"] == round(died / 12, 2)
    assert (out["replicates"]["bands"] == {}) == (12 - died == 1)


def test_a_coarse_step_is_noted_on_a_run_as_agents():
    flu = lambda solver, R=1.5, **run: r0.with_r0(v2(disease={"model": "seir", "seed": {"mode": "count", "value": 50}, "dur_exp": {"mean_days": 1, "sd_days": 0.3, "dist": "gamma"}, "dur_inf": {"mean_days": 1.5, "sd_days": 0.45, "dist": "gamma"}},
                                       run={"n_agents": 5000, "sim_dur_years": 0.3, "solver": solver, **run}), R)
    def found(p):
        sim = build_sim(p)
        sim.run()
        out = extract(sim, p)
        return {d["id"]: d for d in as_dicts(diagnose(p, out["series"], out["stats"], None, None))}
    for R in (1.5, 3.0):                # whatever is fastest in Starsim's own note (transmission at R0 3)
        d = found(flu("abm", R))["coarse_step"]
        assert d["severity"] == "info" and d["evidence"] == {"period": "latent", "mean_days": 1.0, "share_leaving_per_step": 0.63} and d["levers"][0]["patch"] == {"run.solver": "ode"}
    assert "coarse_step" not in found(flu("ode"))
    assert found(flu("abm", n_replicates=3))["coarse_step"]["levers"] == []          # replicates were asked for: a compartmental model has none
    sir = r0.with_r0(v2(disease={"dur_inf": {"mean_days": 2, "sd_days": 0.6, "dist": "gamma"}}, run={"n_agents": 5000, "sim_dur_years": 0.3, "solver": "abm"}), 2.0)
    assert found(sir)["coarse_step"]["evidence"]["period"] == "infectious"
    slow = r0.with_r0(v2(disease={"dur_inf": {"mean_days": 7, "sd_days": 2.1, "dist": "gamma"}}, run={"n_agents": 5000, "sim_dur_years": 0.3, "solver": "abm"}), 1.5)
    assert "coarse_step" not in found(slow) and "step_note" not in str(found(slow))
