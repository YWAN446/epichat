"""Owner's decision, 2026-12-07: a treatment's coverage is the share of cases treated, each once, delay_days after becoming
infectious: offered from then to recovery at the daily rate that treats that share (builder.treatment_rate), not a chance a day."""
import numpy as np
import pytest
import scipy.stats

from epichat.params.schema_v2 import SimParamsV2
from epichat.params.r0 import with_r0
from epichat.sim.builder import build_sim


def scenario(treatment, dur_inf=None, solver="abm", model="sir"):
    disease = dict(model=model, beta=0.3, dur_inf=dur_inf or dict(mean_days=8), seed=dict(mode="fraction", value=0.001))
    if model == "seir":
        disease["dur_exp"] = dict(mean_days=3)
    p = SimParamsV2.model_validate(dict(schema_version=2, disease=disease, network=dict(network_type="random"),
                                        run=dict(n_agents=20_000, sim_dur_years=1, rand_seed=1, solver=solver), interventions=[dict(type="treatment", **treatment)]))
    return with_r0(p, 2.5)


def treated_per_infection(p):
    sim = build_sim(p)
    sim.run()
    disease = sim.results[p.disease.model]
    total = float(np.asarray(disease.infection.values).sum())
    return float(np.asarray(sim.results["treatment_0"]["delivered"].values).sum()) / total, total


GAMMA = dict(mean_days=8, dist="gamma", sd_days=4)
WIDE = dict(mean_days=8, dist="gamma", sd_days=8)
LOGNORMAL = dict(mean_days=8, dist="lognormal", sd_days=5)


@pytest.mark.parametrize("model, dur_inf, delay, solver", [
    ("sir", None, 0, "abm"), ("sir", None, 2, "abm"), ("seir", None, 2, "abm"), ("sir", GAMMA, 2, "abm"), ("sir", LOGNORMAL, 3, "abm"),
    ("seir", None, 0, "abm"), ("seir", GAMMA, 0, "abm"),         # review, 2026-12-11: 46% were treated here, the pace counting a day of offers too many
    ("sir", None, 0, "ode"), ("seir", GAMMA, 0, "ode"), ("sir", WIDE, 0, "ode"), ("sir", LOGNORMAL, 0, "ode"),
])
def test_coverage_is_the_share_of_cases_treated(model, dur_inf, delay, solver):
    p = scenario(dict(coverage=0.5, delay_days=delay), dur_inf=dur_inf, model=model, solver=solver)
    share, total = treated_per_infection(p)
    d = p.disease.dur_inf
    still = 1.0 if d.dist == "constant" else SURVIVAL[d.dist](d, delay)      # recovered before the delay: never offered
    assert share == pytest.approx(0.5 * still, abs=0.02 if (model, delay, solver) == ("seir", 0, "abm") else 0.04), (share, still)
    assert total > 2000                                                       # the epidemic still happens (a chance a day of 0.5 stopped it)


SURVIVAL = {
    "gamma": lambda d, t: float(scipy.stats.gamma.sf(t, a=(d.mean_days / d.sd_days) ** 2, scale=d.sd_days ** 2 / d.mean_days)),
    "lognormal": lambda d, t: float(scipy.stats.lognorm.sf(t, s=np.sqrt(np.log(1 + (d.sd_days / d.mean_days) ** 2)),
                                                           scale=d.mean_days / np.sqrt(1 + (d.sd_days / d.mean_days) ** 2))),
}


def test_the_two_modes_agree_with_no_delay():
    # sir: 0.668 and 0.664 of people infected. A model with a latent period differs by 2 to 4 points (0.67 and 0.70; 0.73 before
    # the count of offers was put right, builder.offers_extra_day): as agents a person who becomes infectious is first offered
    # treatment a day later than in the compartmental run, which the advice on the run mode says (the case_measure reason).
    totals = [treated_per_infection(scenario(dict(coverage=0.5), dur_inf=GAMMA, solver=solver))[1] / 20_000 for solver in ("ode", "abm")]
    assert totals[0] == pytest.approx(totals[1], abs=0.03), totals


def test_agents_count_the_days_of_offers_by_the_model_and_the_delay():
    from epichat.sim.builder import offers_extra_day
    latent, plain = scenario(dict(coverage=0.5), model="seir"), scenario(dict(coverage=0.5))
    assert offers_extra_day(plain, 0, True) and offers_extra_day(plain, 2, True) and offers_extra_day(latent, 2, True)
    assert not offers_extra_day(latent, 0, True)                 # turns infectious after the day's offers
    assert not offers_extra_day(plain, 0, False) and not offers_extra_day(latent, 0, False)        # a compartmental run: continuous


def test_the_people_infectious_at_the_start_are_treated_too():
    p = scenario(dict(coverage=1.0, delay_days=2))
    p = p.model_copy(update=dict(disease=p.disease.model_copy(update=dict(beta=1e-6, seed=p.disease.seed.model_copy(update=dict(value=0.01))))))
    sim = build_sim(p)
    sim.run()
    given = np.asarray(sim.results["treatment_0"]["delivered"].values, dtype=float)
    assert given[:2].sum() == 0 and given.sum() == pytest.approx(200, abs=3)         # everyone, from the delay on


def test_a_capacity_turns_people_away_only_for_the_day():
    def given(**treatment):
        sim = build_sim(scenario(dict(coverage=0.5, delay_days=2, **treatment)))
        sim.run()
        return np.asarray(sim.results["treatment_0"]["delivered"].values, dtype=float)
    free, capped = given(), given(capacity=30)
    assert capped.max() <= 30 < free.max() and (capped == 30).sum() > 20            # full for weeks: those not served are offered again the next day


def test_treatment_rate_for_a_constant_period_is_exact():
    from epichat.params.schema_v2 import Duration
    from epichat.sim.builder import treatment_rate
    rate = treatment_rate(0.5, Duration(mean_days=8), 2)
    assert treatment_rate(0.5, Duration(mean_days=8), 2, agents=True).value < rate.value
    assert 1 - np.exp(-rate.value * 6) == pytest.approx(0.5, abs=1e-6)
