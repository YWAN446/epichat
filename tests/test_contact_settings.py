"""Network audit, 2026-12-07: the age-structured network has Prem's four settings (home, school, work, community) while its matrix
is a country's own, read from Starsim's data into epichat/data/contact_matrices.csv. A measure on one setting then runs there in
either mode, where it used to need the hybrid network and agents."""
import numpy as np
import pytest

from epichat.params import tables
from epichat.params.r0 import with_r0
from epichat.params.schema_v2 import ContactMatrix, SimParamsV2
from epichat.sim.builder import build_sim
from epichat.sim.outputs import extract

N = 30_000


def scenario(iso3="KEN", solver="ode", interventions=(), source=None, cells=None):
    s = tables.age_shares(iso3)
    matrix = tables.contact_matrix(iso3) if cells is None else cells
    p = SimParamsV2.model_validate(dict(
        schema_version=2, disease=dict(model="seir", dur_exp=dict(mean_days=2), dur_inf=dict(mean_days=4), seed=dict(mode="fraction", value=0.002)),
        network=dict(network_type="age_structured", contacts=ContactMatrix.from_rows(matrix).model_dump(), contacts_source=source or f"{tables.contact_study(iso3)}:{iso3}"),
        demographics=dict(country=iso3, age_source="un_wpp", age_pct_under18=round(100 * s[0], 1), age_pct_18_64=round(100 * s[1], 1), age_pct_over65=round(100 * s[2], 1)),
        interventions=list(interventions), run=dict(n_agents=N, sim_dur_years=1, rand_seed=1, solver=solver)))
    return with_r0(p, 1.5)


def attack(p):
    sim = build_sim(p)
    sim.run()
    return extract(sim, p)["stats"]["total_infected"] / N


def reduce(layer, scale=1.0):
    return dict(type="contact_reduction", layer=layer, scale=scale, start_day=30, end_day=120)


def test_the_table_has_four_settings_that_add_up_and_ten_more_places():
    assert len(tables._contacts()) == 187
    for iso3 in ("KEN", "GBR", "JPN", "AUS"):
        layers = tables.contact_layers(iso3)
        assert tuple(layers) == tables.CONTACT_LAYERS and np.allclose(sum(layers.values()), tables.contact_matrix(iso3), atol=1e-9)
    assert tables.contact_study("KEN") == "prem_2021" and tables.contact_study("JPN") == "prem_2017" and tables.contact_study("SOM") is None
    kenya = tables.contact_layers("KEN")
    assert kenya["school"][0, 0] > 10 * kenya["school"][2, 2] and kenya["work"][1, 1] > 10 * kenya["work"][0, 0]       # schools are children's, work adults'


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_a_school_closure_runs_on_the_countrys_contacts_in_both_modes(solver):
    base = attack(scenario(solver=solver))
    closed = attack(scenario(solver=solver, interventions=[reduce("school")]))
    everything = attack(scenario(solver=solver, interventions=[reduce("all")]))
    assert everything + 0.1 < closed < base - 0.05                                 # Kenya: 58% to about 48%, far from closing every contact
    assert closed < attack(scenario(solver=solver, interventions=[reduce("work", 0.5)])) < base - 0.02


def test_the_four_settings_together_are_the_whole_matrix():
    every = [reduce(layer, 0.4) for layer in ("household", "school", "work", "community")]
    assert attack(scenario(interventions=every)) == pytest.approx(attack(scenario(interventions=[reduce("all", 0.4)])), abs=1e-6)
    assert attack(scenario()) == pytest.approx(attack(scenario(interventions=[reduce("school", 0.0)])), abs=1e-6)       # four mixings are the one


def test_a_setting_needs_a_countrys_own_matrix():
    for kwargs in (dict(source="user"), dict(source="polymod_default"), dict(source="prem_2021:GBR"), dict(cells=tables.contact_matrix("KEN") * 1.2), dict(source="prem_2017:KEN")):
        with pytest.raises(ValueError, match="needs contacts by setting"):
            scenario(interventions=[reduce("school")], **kwargs)
    assert scenario(interventions=[reduce("all")], source="user") is not None
    assert scenario("JPN", interventions=[reduce("school")]).network.contacts_source == "prem_2017:JPN"


def test_only_the_settings_a_measure_names_are_split_off():
    sim = build_sim(scenario(solver="abm", interventions=[reduce("school"), reduce("work", 0.5)]))
    sim.init()
    assert sorted(n.name for n in sim.networks.values()) == ["other", "school", "work"]
    whole = build_sim(scenario(solver="abm"))
    whole.init()
    assert [n.name for n in whole.networks.values()] == ["contacts"]


def test_a_reduction_on_one_setting_is_not_taken_for_one_that_stops_the_epidemic():
    from epichat.params.solver import recommend_solver
    codes = lambda p: [r["code"] for r in recommend_solver(p)["reasons"]]
    short = dict(start_day=30, end_day=72)
    assert "temporary_measure" not in codes(scenario(interventions=[dict(type="contact_reduction", layer="school", scale=1.0, **short)]))    # R stays about 1.34
    assert "temporary_measure" in codes(scenario(interventions=[dict(type="contact_reduction", layer="all", scale=0.6, **short)]))


def test_the_suggestions_after_a_run_offer_a_school_closure_on_a_countrys_contacts():
    from epichat.sim.diagnostics import as_dicts, diagnose
    p = scenario()
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    labels = [lever.get("label") or "" for d in as_dicts(diagnose(p, out["series"], out["stats"], None, "influenza")) for lever in d.get("levers", [])]
    assert any("Close schools" in label for label in labels), labels
