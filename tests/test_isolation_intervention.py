"""Retest of the automated test run, 2026-12-11 (the owner: "Fix those open items"): isolation beside a treatment became weekly
tests of everyone, because isolation had no entry of its own and stood in the one treatment entry. An isolation entry: a share of
cases, each once, from delay_days after becoming infectious, who pass on less or nothing until they recover and are not cured
(Starsim's ss.treat with a treatment held while infectious, whose effect is on transmission). It runs in both modes."""
import numpy as np
import pytest

from epichat.params.r0 import with_r0
from epichat.params.schema_v2 import SimParamsV2
from epichat.params.solver import needs_agents, required_codes
from epichat.schema import Intervention
from epichat.sim.builder import build_sim
from epichat.sim.outputs import extract, reproduction_number

ISO = dict(type="isolation", coverage=0.5)


def scenario(*interventions, solver="ode", model="seir", n=20_000, r0=1.8, **disease):
    d = dict(model=model, beta=0.3, dur_inf=dict(mean_days=7), seed=dict(mode="fraction", value=0.001), **disease)
    if model in ("seir", "seirs", "seiar"):
        d["dur_exp"] = dict(mean_days=2)
    p = SimParamsV2.model_validate(dict(schema_version=2, disease=d, network=dict(network_type="random"), run=dict(n_agents=n, sim_dur_years=0.5, rand_seed=1, solver=solver),
                                        interventions=list(interventions)))
    return with_r0(p, r0)


def ran(p):
    sim = build_sim(p)
    sim.run()
    out = extract(sim, p)
    return sim, (out["stats"] if isinstance(out, dict) else out.stats)


def stats(p):
    return ran(p)[1]


def test_the_entry_and_its_defaults():
    i = Intervention(type="case_isolation", coverage=0.4)
    assert (i.type, i.delay_days, i.efficacy, i.symptomatic_only) == ("isolation", 0, 1.0, False)
    assert Intervention(type="isolate", coverage=0.4).type == "isolation"
    with pytest.raises(ValueError, match="isolation needs coverage"):
        Intervention(type="isolation")
    assert not needs_agents(scenario(ISO))
    delayed = scenario(dict(ISO, delay_days=2), solver="abm")
    assert needs_agents(delayed) and required_codes(delayed) == ["isolation_delay"]
    with pytest.raises(ValueError, match="does not take isolation"):
        SimParamsV2.model_validate(dict(schema_version=2, disease=dict(library="covid", r0_target=3.0), interventions=[ISO]))
    fitted = lambda delay: SimParamsV2.model_validate(dict(schema_version=2, run=dict(sim_dur_years=0.5, calibration=dict(cases=[5, 9, 20, 44, 80, 130, 160, 140])),
                                                           interventions=[dict(ISO, delay_days=delay)]))
    fitted(0)
    with pytest.raises(ValueError, match="cannot delay an isolation"):
        fitted(2)


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_the_share_of_cases_is_isolated_and_passes_on_less(solver):
    base = stats(scenario(solver=solver))["total_infected"]
    s = stats(scenario(ISO, solver=solver))
    assert s["delivered"]["isolation_0"] == pytest.approx(0.5 * s["total_infected"], rel=0.12)      # half of the cases, each once
    assert s["total_infected"] < 0.8 * base
    part = stats(scenario(dict(ISO, efficacy=0.5), solver=solver))
    assert s["total_infected"] < part["total_infected"] < base                                       # a partial isolation does less
    none = stats(scenario(dict(ISO, efficacy=0.0), solver=solver))
    assert none["total_infected"] == pytest.approx(base, rel=0.001)                                  # isolated in name only: nothing changes
    assert none["delivered"]["isolation_0"] == pytest.approx(0.5 * base, rel=0.12)


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_nobody_is_cured_so_the_isolated_die_as_the_others_do(solver):
    # as a treatment entry (how isolation was run before) the isolated counted as cured, and none of them died
    base = stats(scenario(solver=solver, p_death=0.1))
    isolated = stats(scenario(ISO, solver=solver, p_death=0.1))
    treated = stats(scenario(dict(type="treatment", coverage=0.5), solver=solver, p_death=0.1))
    share = lambda s: s["total_deaths"] / s["total_infected"]
    assert share(isolated) == pytest.approx(share(base), abs=0.012)
    assert share(treated) < 0.7 * share(base)


@pytest.mark.parametrize("solver", ["ode", "abm"])
def test_it_stands_beside_a_treatment(solver):
    treatment = dict(type="treatment", coverage=0.5)
    alone = stats(scenario(treatment, solver=solver))["total_infected"]
    both = stats(scenario(treatment, dict(type="isolation", coverage=0.4), solver=solver))
    d = both["delivered"]
    assert both["total_infected"] < 0.8 * alone
    assert d["treatment_0"] == pytest.approx(0.5 * both["total_infected"], rel=0.15)                # the isolated can still be treated
    assert 0.15 * both["total_infected"] < d["isolation_1"] < 0.4 * both["total_infected"]           # the cured are no longer there to isolate


def test_a_delay_runs_as_agents_and_nobody_is_isolated_before_it():
    p = scenario(dict(type="isolation", coverage=1.0, delay_days=2), solver="abm", model="sir")
    p = p.model_copy(update=dict(disease=p.disease.model_copy(update=dict(beta=1e-6, seed=p.disease.seed.model_copy(update=dict(value=0.01))))))
    sim, _ = ran(p)
    given = np.asarray(sim.results["isolation_0"]["delivered"].values, dtype=float)
    seeds = float(np.asarray(sim.results["sir"].I.values, dtype=float)[0])                             # a draw per agent: about 200
    assert given[:2].sum() == 0 and given.sum() == pytest.approx(seeds, abs=3) and 150 < seeds < 250   # everyone, from the delay on
    with_delay = stats(scenario(dict(ISO, delay_days=2), solver="abm"))
    assert stats(scenario(ISO, solver="abm"))["total_infected"] < with_delay["total_infected"] < stats(scenario(solver="abm"))["total_infected"]


def test_a_window():
    sim, s = ran(scenario(dict(ISO, start_day=30, end_day=90)))
    given = np.asarray(sim.results["isolation_0"]["delivered"].values, dtype=float)
    assert given[:30].sum() == 0 and given[91:].sum() == 0 and given[30:91].sum() > 1000
    assert s["total_infected"] > stats(scenario(ISO))["total_infected"]


def test_the_other_models():
    models = (("sir", {}), ("seiar", dict(p_asymp=0.4)), ("sis", {}), ("sis", dict(sis_imm_boost=0.5)), ("sirs", dict(dur_immune=dict(mean_days=60))),
              ("seirs", dict(dur_immune=dict(mean_days=60))))
    for model, extra in models:
        for solver in ("ode", "abm"):
            s = stats(scenario(ISO, solver=solver, model=model, n=5000, r0=2.5, **extra))
            assert s["delivered"]["isolation_0"] > 0, (model, solver)
            if solver == "ode":                # as agents a wave that comes back or dies out by chance moves the count either way
                assert s["total_infected"] < stats(scenario(solver=solver, model=model, n=5000, r0=2.5, **extra))["total_infected"], model
    every = stats(scenario(ISO, model="seiar", r0=2.5, p_asymp=0.4))
    symptomatic = stats(scenario(dict(ISO, symptomatic_only=True), model="seiar", r0=2.5, p_asymp=0.4))
    assert symptomatic["delivered"]["isolation_0"] < every["delivered"]["isolation_0"] and symptomatic["total_infected"] > every["total_infected"]


def test_the_two_modes_agree_without_a_latent_period():
    # with a latent period they differ by a few points, as a treatment's do (an agent is first offered it a day later), which the
    # advice on the run mode says (the case_measure reason): 0.73 and 0.76 of people infected at R0 2.5
    totals = [stats(scenario(ISO, solver=solver, model="sir", r0=2.5))["total_infected"] / 20_000 for solver in ("ode", "abm")]
    assert totals[0] == pytest.approx(totals[1], abs=0.03), totals


def test_no_rt_line_since_starsim_does_not_count_it():
    # measured 2026-12-11: Rt() stayed at 1.8 all along with 99% of cases isolated, and was 1.35 at the peak with half
    sim, _ = ran(scenario(ISO))
    assert reproduction_number(sim, scenario(ISO)) is None
    sim, _ = ran(scenario())
    assert reproduction_number(sim, scenario()) is not None
