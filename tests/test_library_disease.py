"""Starsim's library diseases run in place of EpiChat's own structures (the trial of 2026-12-05, COVID-19 first)."""
import pytest
from pydantic import ValidationError

from epichat.params import r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.sim.builder import build_sim, library_base_r0
from epichat.sim.diagnostics import diagnose
from epichat.sim.outputs import extract


def covid(**over) -> SimParamsV2:
    base = dict(disease=dict(library="covid", r0_target=2.5, seed=dict(mode="fraction", value=0.0005)),
                run=dict(n_agents=20000, sim_dur_years=1, solver="ode", rand_seed=1))
    for key, value in over.items():
        base[key] = {**base.get(key, {}), **value} if isinstance(value, dict) else value
    return SimParamsV2.model_validate(base)


def outcome(p: SimParamsV2) -> dict:
    sim = build_sim(p)
    sim.run()
    return extract(sim, p)


def test_the_transmission_rate_is_scaled_until_starsims_r0_is_the_target():
    for target in (1.5, 2.5, 6.0):
        sim = build_sim(covid(disease=dict(r0_target=target))).init()
        assert float(sim.diseases[0].R0()) == pytest.approx(target, rel=1e-6)
    assert r0.approx_r0(covid()) == 2.5 and not r0.r0_is_approximate(covid())
    assert r0.with_r0(covid(), 4.0).disease.r0_target == 4.0


def test_the_base_r0_ignores_interventions_and_initial_immunity():
    plain = library_base_r0(covid())
    busy = covid(disease=dict(initial_immune_frac=0.4), interventions=[dict(type="transmission_reduction", scale=0.5, start_day=0)])
    assert library_base_r0(busy) == pytest.approx(plain, rel=1e-9)


def test_a_run_reports_hospital_and_intensive_care_in_both_modes():
    ode = outcome(covid())
    stats, series = ode["stats"], ode["series"]
    assert stats["solver"] == "ode" and stats["library"] == "covid" and stats["r0_model"] == pytest.approx(2.5, rel=1e-6)
    assert stats["seeds_day0"] == 10 and stats["seeds"] == 10
    assert stats["peak_hospital"] > stats["peak_icu"] > 0 and stats["total_hospital"] > stats["total_icu"] > stats["total_deaths"] > 0
    assert stats["peak_hospital_day"] > stats["peak_day"]                  # severe disease follows infection
    assert 0.8 < stats["total_infected"] / 20000 < 0.95                    # R0 2.5
    for key in ("n_exposed", "n_infectious", "n_asymptomatic", "n_recovered", "n_hospital", "n_icu", "new_hospital", "new_icu", "cum_deaths"):
        assert len(series[key]) == len(series["day"]), key
    abm = outcome(covid(run=dict(solver="abm")))["stats"]
    assert abm["solver"] == "abm"
    assert abm["total_infected"] == pytest.approx(stats["total_infected"], rel=0.05)
    assert abm["total_hospital"] == pytest.approx(stats["total_hospital"], rel=0.25)


def test_a_countrys_ages_change_severity_at_the_same_r0_in_both_modes():
    young = outcome(covid(demographics=dict(age_source="un_wpp", country="KEN")))["stats"]
    old = outcome(covid(demographics=dict(age_source="un_wpp", country="JPN")))["stats"]
    assert young["r0_model"] == pytest.approx(2.5, rel=1e-6) and old["r0_model"] == pytest.approx(2.5, rel=1e-6)
    assert old["total_deaths"] > 4 * young["total_deaths"] and old["peak_hospital"] > 2 * young["peak_hospital"]
    agents = outcome(covid(demographics=dict(age_source="un_wpp", country="JPN"), run=dict(solver="abm")))["stats"]
    assert agents["total_deaths"] == pytest.approx(old["total_deaths"], rel=0.35)


def test_seeding_immunity_and_the_supported_interventions():
    base = outcome(covid())["stats"]
    count = outcome(covid(disease=dict(seed=dict(mode="count", value=7))))["stats"]
    assert count["seeds_day0"] == 7
    later = outcome(covid(disease=dict(seed=dict(mode="count", value=10, day=30))))["stats"]
    assert later["seeds_day0"] == 0 and later["seeds"] == 10 and later["peak_day"] > base["peak_day"] + 20
    immune = outcome(covid(disease=dict(initial_immune_frac=0.3)))["stats"]
    reduced = outcome(covid(interventions=[dict(type="transmission_reduction", scale=0.4, start_day=20, end_day=150)]))["stats"]
    vaccinated = outcome(covid(interventions=[dict(type="vaccine", kind="campaign", coverage=0.5, efficacy=0.9, start_day=5, end_day=40)]))["stats"]
    for run in (immune, reduced, vaccinated):
        assert run["total_infected"] < 0.85 * base["total_infected"] and run["peak_hospital"] < base["peak_hospital"]
    assert vaccinated["delivered"]["vaccine_0"] > 0
    seasonal = outcome(covid(interventions=[dict(type="seasonality", scale=0.3, shift=0)]))["stats"]
    assert seasonal["peak_infections"] != base["peak_infections"]


@pytest.mark.parametrize("over, message", [
    (dict(disease=dict(r0_target=None)), "r0_target is required"),
    (dict(disease=dict(r0_target=50)), "between 0.1 and 30"),
    (dict(disease=dict(rel_sus_cv=0.5)), "rel_sus_cv is not available"),
    (dict(network=dict(network_type="hybrid")), "random network"),
    (dict(network=dict(contact_duration_days=5)), "random network"),
    (dict(interventions=[dict(type="treatment", efficacy=0.5, start_day=0)]), "does not take treatment"),
    (dict(interventions=[dict(type="behavior_response", scale=0.5, half_prevalence=0.01)]), "does not take behavior_response"),
    (dict(run=dict(fit=dict(target="attack_rate", value=0.3))), "run.fit is not available"),
])
def test_what_a_library_disease_does_not_take_is_refused_with_the_reason(over, message):
    with pytest.raises(ValidationError, match=message):
        covid(**over)


def test_r0_target_without_a_library_is_refused_and_plain_scenarios_are_untouched():
    with pytest.raises(ValidationError, match="only for a library disease"):
        SimParamsV2.model_validate(dict(disease=dict(r0_target=2.0)))
    plain = SimParamsV2.model_validate({})
    assert plain.disease.library is None and plain.disease.r0_target is None


def test_diagnostics_of_a_library_run_suggest_none_of_epichats_parameters():
    p = covid()
    out = outcome(p)
    for found in diagnose(p, out["series"], out["stats"], None, "covid19"):
        assert found.id in ("unfinished", "high_variance")
        assert not any(path.startswith("disease.") for lever in found.levers for path in lever.patch)


def test_the_exported_description_is_what_the_installed_starsim_gives(tmp_path):
    """web/data/library_models.json is committed; a Starsim upgrade that changes the library's values must refresh it."""
    import importlib.util
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parent.parent
    spec = importlib.util.spec_from_file_location("export_library_models", root / "scripts" / "export_library_models.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    committed = json.loads((root / "web" / "data" / "library_models.json").read_text(encoding="utf-8"))
    assert module.payload() == committed, "run scripts/export_library_models.py"
    covid = committed["models"]["covid"]
    assert covid["disease"] == "covid19" and len(covid["age_groups"]) == 6 and "10.1016/j.mbs.2021.108648" in covid["citation"]


def test_the_service_scales_the_hospital_numbers_to_the_population():
    from sim.series import scale_stats

    scaled = scale_stats({"peak_hospital": 10, "peak_icu": 3, "total_hospital": 40, "total_icu": 9, "peak_hospital_day": 70}, 100.0)
    assert scaled == {"peak_hospital": 1000, "peak_icu": 300, "total_hospital": 4000, "total_icu": 900, "peak_hospital_day": 70}


def test_a_vaccines_age_limits_fall_on_the_librarys_own_groups():
    """Review: a compartmental run can target only whole groups, and a library disease's groups are fixed."""
    def vaccine(**ages):
        return [dict(type="vaccine", kind="campaign", coverage=0.8, efficacy=0.9, start_day=0, end_day=30, **ages)]

    with pytest.raises(ValidationError, match="must be one of 0, 5, 15, 35, 60, 80, not 65"):
        covid(interventions=vaccine(age_min=65))
    with pytest.raises(ValidationError, match="not 18"):
        covid(interventions=vaccine(age_max=18))
    base = outcome(covid())["stats"]
    for solver in ("ode", "abm"):
        older = outcome(covid(interventions=vaccine(age_min=60), run=dict(solver=solver)))["stats"]
        assert older["delivered"]["vaccine_0"] > 0
        assert older["total_deaths"] < 0.7 * base["total_deaths"]            # the oldest carry most of the deaths
        assert older["total_infected"] > 0.7 * base["total_infected"]        # and few of the infections


def test_hospital_numbers_keep_fractions_of_a_person_until_the_service_scales_them():
    """Review: rounded to whole agents first, a peak of 10.67 became 1,100 people at 100 people per agent, beside a curve at 1,067."""
    from sim.series import scale_stats

    out = outcome(covid(run=dict(n_agents=4000, sim_dur_years=0.5)))
    stats, series = out["stats"], out["series"]
    assert stats["peak_hospital"] == pytest.approx(max(series["n_hospital"]), abs=1e-3) and stats["peak_hospital"] != round(stats["peak_hospital"])
    assert scale_stats(stats, 100.0)["peak_hospital"] == pytest.approx(100 * max(series["n_hospital"]), abs=1)


def test_the_run_mode_rule_and_the_r0_hold_ignore_the_leftover_standard_model():
    from epichat.params.solver import recommend_solver

    leftover = covid(disease=dict(model="sirs", dur_immune=dict(mean_days=180.0)), run=dict(sim_dur_years=3, solver=None))
    assert "waning" not in [r["code"] for r in recommend_solver(leftover)["reasons"]]
    changed = covid(disease=dict(r0_target=4.0))
    assert r0.recalibrate_beta(changed, 2.5, covid()).disease.r0_target == 4.0


def test_seasonality_moves_the_peak_as_its_amplitude_says():
    high = outcome(covid(interventions=[dict(type="seasonality", scale=0.3, shift=0)]))["stats"]       # peak of the season at day 0
    low = outcome(covid(interventions=[dict(type="seasonality", scale=0.3, shift=0.5)]))["stats"]      # trough at day 0
    assert high["peak_day"] < outcome(covid())["stats"]["peak_day"] < low["peak_day"]
