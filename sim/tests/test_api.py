import importlib
from importlib.metadata import version

import pytest
from fastapi.testclient import TestClient

from epichat.params.migrate import coerce_params
from epichat.params.schema_v2 import SimParamsV2
from service import Outcome

GOOD_SERIES = {"day": list(range(5)), "n_infectious": [1.0, 4.0, 3.0, 2.0, 1.0], "n_infected": [1.0, 4.0, 3.0, 2.0, 1.0],
               "cum_infections": [1.0, 5.0, 8.0, 10.0, 11.0], "cum_deaths": [0.0, 0.0, 0.0, 1.0, 1.0]}
GOOD_STATS = {"peak_infections": 4, "peak_day": 1, "total_infected": 11, "total_deaths": 1, "n_agents": 1000, "sim_days": 5, "seeds_day0": 1, "seeds": 1}
PARAMS = {"disease_type": "sir", "beta": 0.05, "n_agents": 1000, "sim_dur_years": 0.1, "rand_seed": 1}
V2 = {"schema_version": 2, "disease": {"beta": 0.05}, "run": {"n_agents": 1000, "sim_dur_years": 0.1, "rand_seed": 1}}
AUTH = {"Authorization": "Bearer test"}


@pytest.fixture
def main(monkeypatch):
    monkeypatch.setenv("SIM_SHARED_SECRET", "test")
    import main as module
    importlib.reload(module)
    return module


@pytest.fixture
def client(main):
    return TestClient(main.app)


def _fake_simulate(outcome: Outcome):
    calls = []

    def fake(params, context_text, settings, run=None, repair=None):
        calls.append((params, context_text, settings))
        return outcome

    fake.calls = calls
    return fake


def _success(params: SimParamsV2) -> Outcome:
    return Outcome(True, 200, params, stats={**GOOD_STATS, "n_agents": params.run.n_agents}, series=GOOD_SERIES, attempts=1)


def test_health_needs_no_bearer_and_reports_versions(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True and body["starsim_version"] == version("starsim")
    assert body["python_version"].startswith("3.") and body["cold_start"] is True


def test_simulate_rejects_missing_and_wrong_bearer(client):
    assert client.post("/simulate", json={"params": PARAMS}).status_code == 401
    r = client.post("/simulate", json={"params": PARAMS}, headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401
    assert r.json() == {"ok": False, "error": {"kind": "unauthorized"}}


def test_demographics_rejects_missing_bearer(client):
    assert client.get("/demographics/KEN").status_code == 401


def test_missing_secret_fails_closed(monkeypatch):
    monkeypatch.delenv("SIM_SHARED_SECRET", raising=False)
    import main as module
    importlib.reload(module)
    r = TestClient(module.app).post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r.status_code == 500
    assert r.json() == {"ok": False, "error": {"kind": "misconfigured"}}


def test_invalid_params_is_422_with_field_errors(client):
    r = client.post("/simulate", json={"params": {"disease_type": "seir", "beta": 0.05}}, headers=AUTH)
    assert r.status_code == 422
    body = r.json()
    assert body["ok"] is False and body["error"]["kind"] == "invalid_params"
    assert any("dur_exp" in e["msg"] for e in body["error"]["detail"])
    r2 = client.post("/simulate", json={"params": "not an object"}, headers=AUTH)
    assert r2.status_code == 422 and r2.json()["error"]["kind"] == "invalid_params"
    r3 = client.post("/simulate", json={"params": PARAMS, "pop_scale": 0.5}, headers=AUTH)
    assert r3.status_code == 422


def test_too_large_is_422_naming_the_cap(client, monkeypatch, main):
    monkeypatch.setenv("SIM_MAX_AGENT_YEARS", "1000")
    r = client.post("/simulate", json={"params": {**V2, "run": {"n_agents": 2000, "sim_dur_years": 1.0, "solver": "abm"}}}, headers=AUTH)
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["kind"] == "too_large" and err["cap"] == 1000 and err["agent_years"] == 2000
    assert "reduce n_agents, sim_dur_years or n_replicates" in err["detail"]


def test_success_scales_thins_and_flips_cold_start(client, main, monkeypatch):
    params = coerce_params(PARAMS)
    fake = _fake_simulate(_success(params))
    monkeypatch.setattr(main, "simulate", fake)
    monkeypatch.setenv("SIM_SERIES_MAX_POINTS", "3")
    r = client.post("/simulate", json={"params": PARAMS, "pop_scale": 100, "context_text": "hi"}, headers=AUTH)
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] and body["cold_start"] is True and body["attempts"] == 1
    assert body["population"] == 100000 and body["pop_scale"] == 100
    assert body["stats_agents"]["total_infected"] == 11 and body["stats"]["total_infected"] == 1100
    assert body["stats"]["peak_day"] == 1 and body["stats"]["sim_days"] == 5
    assert body["series"]["day"] == [0, 2, 4] and body["series"]["cum_infections"] == [100, 800, 1100]
    assert body["effective_params"]["run"]["n_agents"] == 1000 and body["repairs"] == [] and body["replicates"] is None
    assert body["starsim_version"] == version("starsim") and body["duration_ms"] >= 0
    assert fake.calls[0][1] == "hi"
    assert client.get("/health").json()["cold_start"] is False
    r2 = client.post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r2.json()["cold_start"] is False


def test_execution_failed_and_timeout_bodies(client, main, monkeypatch):
    params = coerce_params(PARAMS)
    repairs = [{"attempt": 1, "error": "e1", "changes": [], "usage": {"model": "m", "input_tokens": 1, "output_tokens": 1}}]
    monkeypatch.setattr(main, "simulate", _fake_simulate(Outcome(False, 500, params, repairs=repairs, attempts=2, error="e2")))
    r = client.post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r.status_code == 500
    assert r.json() == {"ok": False, "error": {"kind": "execution_failed", "detail": "e2", "repairs": repairs, "attempts": 2}}
    monkeypatch.setattr(main, "simulate", _fake_simulate(Outcome(False, 504, params, attempts=1, error="t", timed_out=True)))
    r = client.post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r.status_code == 504
    assert r.json() == {"ok": False, "error": {"kind": "timeout", "seconds": 270, "repairs": [], "attempts": 1}}


def test_v2_body_is_accepted_and_the_answer_is_v2(client, main, monkeypatch):
    params = coerce_params(V2)
    fake = _fake_simulate(_success(params))
    monkeypatch.setattr(main, "simulate", fake)
    r = client.post("/simulate", json={"params": V2}, headers=AUTH)
    assert r.status_code == 200 and r.json()["effective_params"]["schema_version"] == 2
    assert fake.calls[0][0] == params
    r2 = client.post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r2.json()["effective_params"]["disease"]["model"] == "sir"


def test_invalid_v2_body_names_the_path(client):
    r = client.post("/simulate", json={"params": {**V2, "disease": {"seed": {"mode": "count", "value": 5000}}}}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["kind"] == "invalid_params"
    assert any("disease.seed.value" in e["msg"] for e in r.json()["error"]["detail"])
    assert all(e["loc"][0] == "params" for e in r.json()["error"]["detail"])


def test_too_large_counts_replicates(client, monkeypatch):
    monkeypatch.setenv("SIM_MAX_AGENT_YEARS", "1000")
    r = client.post("/simulate", json={"params": {**V2, "run": {"n_agents": 300, "sim_dur_years": 1.0, "n_replicates": 5}}}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["agent_years"] == 1500
    assert "n_replicates" in r.json()["error"]["detail"]


def test_a_compartmental_run_is_not_counted_against_the_cap(client, monkeypatch):
    """2026-12-05: it runs once and its time does not depend on the population."""
    monkeypatch.setenv("SIM_MAX_AGENT_YEARS", "1000")
    r = client.post("/simulate", json={"params": {**V2, "run": {"n_agents": 200000, "sim_dur_years": 0.1, "solver": "ode"}}}, headers=AUTH)
    assert r.status_code == 200


def test_replicates_are_scaled_like_the_stats_and_thinned_like_the_series(client, main, monkeypatch):
    params = coerce_params({**V2, "run": {**V2["run"], "n_replicates": 2}})
    outcome = _success(params)
    outcome.replicates = {"n": 2, "seeds": [1, 2], "representative": 2, "stats": [outcome.stats] * 2,
                          "bands": {"n_infectious": {"p10": [1.0, 2.0, 3.0, 2.0, 1.0], "p90": [1.0, 4.0, 3.0, 2.0, 1.0]}, "cum_infections": {"p10": [1.0] * 5, "p90": [2.0] * 5}}}
    monkeypatch.setattr(main, "simulate", _fake_simulate(outcome))
    monkeypatch.setenv("SIM_SERIES_MAX_POINTS", "3")
    body = client.post("/simulate", json={"params": PARAMS, "pop_scale": 100}, headers=AUTH).json()
    assert body["replicates"]["n"] == 2 and body["replicates"]["stats"][0]["total_infected"] == 1100    # people, like stats
    assert body["replicates"]["stats"][0]["seeds_day0"] == 100 and body["stats"]["seeds_day0"] == 100
    assert body["replicates"]["bands"]["n_infectious"]["p10"] == [100, 300, 100]                         # scaled, thinned like the series


def test_context_text_is_capped(client):
    r = client.post("/simulate", json={"params": PARAMS, "context_text": "x" * 6001}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["kind"] == "invalid_params"


def test_unexpected_exception_keeps_the_json_error_contract(client, main, monkeypatch):
    def exploding(params, context_text, settings, run=None, repair=None):
        raise KeyError("n_infected")

    monkeypatch.setattr(main, "simulate", exploding)
    # Starlette re-raises unhandled exceptions into the test client after the handler answers;
    # the client here must behave like a real client and only see the response.
    r = TestClient(main.app, raise_server_exceptions=False).post("/simulate", json={"params": PARAMS}, headers=AUTH)
    assert r.status_code == 500
    assert r.headers["content-type"].startswith("application/json")
    body = r.json()
    assert body["ok"] is False and body["error"]["kind"] == "execution_failed"
    assert "KeyError" in body["error"]["detail"]


def test_absurd_pop_scale_is_rejected(client):
    r = client.post("/simulate", content='{"params": %s, "pop_scale": 1e999}' % __import__("json").dumps(PARAMS),
                    headers={**AUTH, "content-type": "application/json"})
    assert r.status_code == 422 and r.json()["error"]["kind"] == "invalid_params"


def test_demographics_from_the_csv_with_cache_redirected(client, monkeypatch, tmp_path):
    monkeypatch.setenv("EPICHAT_CACHE_DIR", str(tmp_path / "cache"))
    r = client.get("/demographics/ken", headers=AUTH)
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] and body["iso3"] == "KEN"
    assert 20 < body["birth_rate"] < 40 and 3 < body["death_rate"] < 15
    assert "WPP" in body["source"]
    assert list((tmp_path / "cache").glob("KEN_*.json"))


def test_demographics_unknown_code_is_404(client, monkeypatch, tmp_path):
    monkeypatch.setenv("EPICHAT_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setattr("epichat.data_loaders.demographics._fetch_data360", lambda *a, **k: None)
    r = client.get("/demographics/XXX", headers=AUTH)
    assert r.status_code == 404
    assert r.json() == {"ok": False, "error": {"kind": "not_found"}}


def test_success_carries_diagnostics_computed_on_the_full_series(client, main, monkeypatch):
    params = coerce_params(PARAMS)
    monkeypatch.setattr(main, "simulate", _fake_simulate(_success(params)))
    monkeypatch.setenv("SIM_SERIES_MAX_POINTS", "3")
    body = client.post("/simulate", json={"params": PARAMS, "pop_scale": 100}, headers=AUTH).json()
    # round-1 spec 10: the fake run ends with one infectious agent, which is not an epidemic still going
    assert [d["id"] for d in body["diagnostics"]] == ["sharp_curve"]
    # three of the five full days sit at or above half the peak; the thinned series the client gets has one
    assert body["diagnostics"][0]["evidence"] == {"days_at_half_peak": 3, "dur_inf_mean_days": 10.0}
    assert body["series"]["day"] == [0, 2, 4]


def test_the_disease_reaches_the_diagnostics(client, main, monkeypatch):
    fatal = {**PARAMS, "p_death": 0.2}
    monkeypatch.setattr(main, "simulate", _fake_simulate(_success(coerce_params(fatal))))
    with_disease = client.post("/simulate", json={"params": fatal, "disease": "measles"}, headers=AUTH).json()
    cfr = next(d for d in with_disease["diagnostics"] if d["id"] == "cfr_out_of_range")
    assert cfr["levers"][0]["basis"] == "disease_db" and cfr["levers"][0]["patch"] == {"disease.p_death": 0.015}
    without = client.post("/simulate", json={"params": fatal}, headers=AUTH).json()
    assert "cfr_out_of_range" not in [d["id"] for d in without["diagnostics"]]
    assert client.post("/simulate", json={"params": PARAMS, "disease": "x" * 81}, headers=AUTH).status_code == 422


def test_a_malformed_v1_body_is_422_not_500(client):
    body = {"params": {**PARAMS, "interventions": [{"type": "vaccine", "coverage": 0.5, "start_day": "soon"}]}}
    r = client.post("/simulate", json=body, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["kind"] == "invalid_params"
    detail = r.json()["error"]["detail"]
    assert detail[0]["loc"] == ["params"] and "soon" in detail[0]["msg"]


def test_a_request_exactly_at_the_cap_is_accepted(client, main, monkeypatch):
    """Pins the strict comparison (spec 19); a pin passes before any change, which is its point."""
    monkeypatch.setenv("SIM_MAX_AGENT_YEARS", "1000")
    at_cap = {**PARAMS, "n_agents": 1000, "sim_dur_years": 1.0}
    monkeypatch.setattr(main, "simulate", _fake_simulate(_success(coerce_params(at_cap))))
    assert client.post("/simulate", json={"params": at_cap}, headers=AUTH).status_code == 200


def test_the_health_probe_body_runs_as_agents_and_is_counted(client, monkeypatch, main):
    """Review of 2026-12-05: the probe (web/lib/sim/health.ts) names agents, so it times what the cap limits; a body with no
    mode follows the recommendation, a compartmental model, and is not counted."""
    monkeypatch.setenv("SIM_MAX_AGENT_YEARS", "1000")
    probe = {"schema_version": 2, "disease": {"model": "sir", "beta": 0.05}, "run": {"n_agents": 2000, "sim_dur_years": 1, "rand_seed": 1, "solver": "abm"}}
    r = client.post("/simulate", json={"params": probe, "pop_scale": 1, "context_text": "health probe"}, headers=AUTH)
    assert r.status_code == 422 and r.json()["error"]["kind"] == "too_large"
    v1 = client.post("/simulate", json={"params": {"disease_type": "sir", "beta": 0.05, "n_agents": 2000, "sim_dur_years": 0.1, "rand_seed": 1}}, headers=AUTH)
    assert v1.status_code == 200 and v1.json()["stats"]["solver"] == "ode"


def test_a_library_disease_runs_through_the_service_with_hospital_numbers_in_people(client):
    """The trial of 2026-12-05: Starsim's COVID-19 model, as agents with replicates and as a compartmental model."""
    disease = {"library": "covid", "r0_target": 2.5, "seed": {"mode": "fraction", "value": 0.002}}
    for run in ({"solver": "ode"}, {"solver": "abm", "n_replicates": 3}):
        body = {"params": {"schema_version": 2, "disease": disease, "run": {"n_agents": 4000, "sim_dur_years": 0.5, "rand_seed": 1, **run}},
                "pop_scale": 100, "context_text": "covid library"}
        r = client.post("/simulate", json=body, headers=AUTH)
        assert r.status_code == 200, r.text
        out = r.json()
        stats, series = out["stats"], out["series"]
        assert stats["library"] == "covid" and stats["solver"] == run["solver"] and stats["r0_model"] == pytest.approx(2.5, rel=1e-6)
        assert stats["peak_hospital"] > stats["peak_icu"] > 0 and stats["peak_hospital"] == pytest.approx(max(series["n_hospital"]), abs=100)
        assert stats["total_infected"] > 0.5 * 400_000                       # people, at 100 people per agent
        assert len(series["n_hospital"]) == len(series["day"]) == len(series["n_icu"])
        assert (out.get("replicates") or {}).get("n") == (3 if run["solver"] == "abm" else None)


def test_a_compartmental_run_takes_the_whole_population_and_agents_stay_within_their_limit(client):
    """The owner's decision of 2026-12-05: a compartmental run is sent the real population as its size, counts in people, scale 1."""
    kenya = {"age_source": "un_wpp", "country": "KEN", "use_demographics": True, "birth_rate": 27.0, "death_rate": 5.0,
             "age_pct_under18": 44.0, "age_pct_18_64": 53.0, "age_pct_over65": 3.0}
    scenarios = {
        "sir": {"disease": {"beta": 91.25, "seed": {"mode": "count", "value": 20}}},
        "ages, a vaccine and a treatment": {
            "disease": {"model": "seir", "beta": 60.0, "dur_exp": {"mean_days": 5.0}, "seed": {"mode": "count", "value": 20}},
            "network": {"network_type": "age_structured"}, "demographics": kenya,
            "interventions": [{"type": "vaccine", "kind": "campaign", "coverage": 0.3, "efficacy": 0.9, "start_day": 30, "end_day": 90, "age_min": 65},
                              {"type": "treatment", "coverage": 0.5, "efficacy": 0.8, "capacity": 30000, "start_day": 0}]},
        "the covid library": {"disease": {"library": "covid", "r0_target": 3.0, "seed": {"mode": "count", "value": 20}}, "demographics": kenya},
    }
    for name, scenario in scenarios.items():
        body = {"params": {"schema_version": 2, **scenario, "run": {"n_agents": 55_000_000, "sim_dur_years": 1.0, "rand_seed": 1, "solver": "ode"}}, "pop_scale": 1}
        r = client.post("/simulate", json=body, headers=AUTH)
        assert r.status_code == 200, f"{name}: {r.text[:300]}"
        out = r.json()
        assert out["population"] == 55_000_000 and out["stats"]["solver"] == "ode", name
        assert out["stats"]["seeds_day0"] == 20, name                                 # the cases asked, exactly
        assert out["stats"]["total_infected"] > 5_000_000, name
        assert out["duration_ms"] < 20_000, name
    for run, network in (({"solver": "abm"}, {}), ({}, {}), ({"solver": "ode"}, {"network_type": "hybrid"})):
        body = {"params": {"schema_version": 2, "network": network, "run": {"n_agents": 2_000_000, "sim_dur_years": 0.1, **run}}}
        r = client.post("/simulate", json=body, headers=AUTH)
        assert r.status_code == 422 and "only for a compartmental run" in r.text, (run, network)


def test_the_limit_for_agents_follows_the_run_mode_rule():
    """Review: lasting or Poisson contacts need agents only on the random network, as params/solver.py says."""
    from epichat.params.schema_v2 import SimParamsV2, structure_needs_agents
    from epichat.params.solver import needs_agents

    networks = [dict(network_type=t, contact_duration_days=d, contacts_dist=c) for t in ("random", "age_structured", "hybrid") for d in (0, 3) for c in ("constant", "poisson")]
    for network in networks:
        for interventions in ([], [dict(type="treatment", coverage=0.3, delay_days=2)]):
            p = SimParamsV2.model_validate(dict(network=network, interventions=interventions))
            assert structure_needs_agents(p) == needs_agents(p), (network, interventions)
    SimParamsV2.model_validate(dict(network=dict(network_type="age_structured", contact_duration_days=3), run=dict(n_agents=55_000_000, solver="ode")))



def test_a_runs_script_is_python_that_builds_the_run(client):
    """The owner, 2026-12-14: a run's Starsim code, to download and run again."""
    about = {"run": 2, "made": "2026-12-14", "pop_scale": 250.0, "starsim_version": "4.0.0", "seed": 1, "code": "0123abcd4567",
             "sources": [{"kind": "Data", "what": "Birth rate", "value": "27.4", "source": "UN WPP 2024, Kenya\nimport os"}],
             "shown": {"peak_infections": 5000, "peak_day": 30, "total_infected": 20000, "total_deaths": 0}}
    r = client.post("/script", json={"params": V2, "about": about}, headers=AUTH)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "text/x-python; charset=utf-8"
    text = r.text
    assert text.startswith('"""EpiChat run 2 as a Starsim script (run made 2026-12-14).') and "import starsim as ss" in text
    assert "POPULATION = 1_000 " in text and "SCALE = 250.0" in text and "a peak of 5,000 infected at once, on day 30" in text
    compile(text, "epichat-run-2.py", "exec")
    assert "- Birth rate: 27.4. UN WPP 2024, Kenya import os" in text and "\nimport os" not in text          # a citation stays a comment on one line
    v1 = client.post("/script", json={"params": PARAMS}, headers=AUTH)            # a run stored in the first shape, and nothing known of it
    assert v1.status_code == 200 and v1.text.startswith('"""An EpiChat run as a Starsim script.') and "SCALE" not in v1.text


def test_a_script_needs_the_bearer_and_parameters_and_facts_it_can_read(client):
    assert client.post("/script", json={"params": V2}).status_code == 401
    bad = client.post("/script", json={"params": {**V2, "disease": {"beta": -1}}}, headers=AUTH)
    assert bad.status_code == 422 and bad.json()["error"]["kind"] == "invalid_params"
    # what the header is told is written into a Python file: a date, numbers and a version, nothing else
    for about in ({"made": '2026-12-14"""\nimport os'}, {"starsim_version": "4.0.0 or so"}, {"shown": {"note": 1}}, {"run": "three"}, {"pop_scale": 0.5}, {"seed": -1},
                  {"code": "0123ABCD; import os"}, {"shown": {"peak_day": -1}}, {"sources": [{"what": "x" * 161, "source": "s"}]}, {"sources": [{"what": "x"}]},
                  {"sources": [{"what": "x", "source": "s"}] * 81}):
        refused = client.post("/script", json={"params": V2, "about": about}, headers=AUTH)
        assert refused.status_code == 422, about
