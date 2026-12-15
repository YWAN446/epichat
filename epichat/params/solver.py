"""How a scenario runs: as agents or as a compartmental model (docs/superpowers/specs/2026-11-20-run-mode-choice-design.md).

recommend_solver reads the settings and says which mode it recommends, whether agents are required, and why. It has no Starsim
import, and web/lib/sim/solver.ts mirrors it exactly (the parity fixture compares the two, texts included)."""
from __future__ import annotations

import math

from . import r0
from .registry import LATENT_MODELS, WANING_MODELS
from .schema_v2 import SimParamsV2, sim_days

REQUIRED_CODES = ("hybrid_network", "lasting_contacts", "poisson_contacts", "treatment_delay", "isolation_delay")
AGENT_CODES = ("waning", "births", "temporary_measure", "early_dieout", "replicates")
# Of those, the reasons that make agents the recommendation (the owner's decision, 2026-12-05): with few initial infections the
# outbreak may never start, which a compartmental model cannot show, and only agents vary between replicates. For the others
# (waning, births, a temporary measure) a compartmental model stays the recommendation and agents are the alternative to offer.
RECOMMEND_AGENTS_CODES = ("early_dieout", "replicates")
EARLY_DIEOUT_CHANCE = 0.05          # early_dieout fires when at least this share of outbreaks die out early by chance
BIRTHS_FACTOR = 3.0                 # births fires when the run outlasts this many times the years births need to restore 1/R0
                                    # susceptibles: a compartmental model's next wave comes at 2.6 to 2.8 times (R0 5 to 15)
WANING_FACTOR = 2.5                 # waning fires when the run outlasts this many mean immunity periods: a compartmental model's
                                    # next wave comes after 2 (gamma, lognormal) to 2.5 (constant) of them (SIRS, R0 2.5)

TEXTS = {
    "hybrid_network": "The hybrid network puts people in households, schools and workplaces, which only agents can represent.",
    "lasting_contacts": "Contacts last for days, so who meets whom has to be followed person by person.",
    "poisson_contacts": "The number of contacts varies from person to person, which only agents can represent.",
    "treatment_delay": "The treatment starts some days after each person becomes infectious, which needs each person's own clock.",
    "isolation_delay": "The isolation starts some days after each person becomes infectious, which needs each person's own clock.",
    "waning": "Immunity wanes within the run, so infections fall low between waves: agents can die out there, while a compartmental "
              "model always comes back.",
    "births": "Births bring back enough susceptible people within the run for infections to return: agents can die out first, while "
              "a compartmental model always comes back.",
    "temporary_measure": "A temporary measure holds R below 1 for a while: agents can end the outbreak, while a compartmental model "
                         "always rebounds when the measure ends.",
    "replicates": "Several replicates are asked for, and only agents vary from run to run.",
    "dated_measure": "A measure starts or ends on a set day. At their one-day step agents run behind a compartmental model (several days "
                     "without a latent period, about a day with one), so the measure meets a different stage of the epidemic in each "
                     "mode and the two can differ, by several points without a latent period: compare scenarios within one mode.",
    "case_measure": "A treatment or an isolation reaches people while they are infectious. With a latent period, agents at their one-day step "
                    "are first offered it a day later than in a compartmental model, so the two modes can differ by a few points of people "
                    "infected, more when the measure brings the spread close to the point where it stops: compare scenarios within one mode.",
    "same_answer": "Nothing here depends on chance, so both give the same final size (at their one-day step agents peak several days later without a latent period, about a day later with one): a compartmental model gives the epidemic as its exact "
                   "average curve, agents as individual people.",
}


def well_mixed(params: SimParamsV2) -> bool:
    """The random network with fresh, fixed contacts each day is well-mixed contact at n_contacts a day: no network needed."""
    n = params.network
    return n.network_type == "random" and n.contact_duration_days == 0 and n.contacts_dist == "constant"


def required_codes(p: SimParamsV2) -> list[str]:
    n = p.network
    fired = {
        "hybrid_network": n.network_type == "hybrid",
        "lasting_contacts": n.network_type == "random" and n.contact_duration_days > 0,
        "poisson_contacts": n.network_type == "random" and n.contacts_dist == "poisson",
        "treatment_delay": any(i.type == "treatment" and i.delay_days > 0 for i in p.interventions),
        "isolation_delay": any(i.type == "isolation" and i.delay_days > 0 for i in p.interventions),
    }
    return [code for code in REQUIRED_CODES if fired[code]]


def needs_agents(params: SimParamsV2) -> bool:
    """The scenarios that only agents can run: the hybrid network, a random network that is not well-mixed, a delayed treatment or isolation."""
    return bool(required_codes(params))


def escape_root(r0_value: float, period=None) -> float:
    """The root below 1 of s = exp(-R0 (1 - s)): the share left susceptible after an epidemic, and the chance that one chain of
    infection dies out by chance (Poisson offspring); 1 when R0 <= 1. With an infectious period that varies (a Duration), one case infects a
    Poisson number at a rate set by its own period, so s = E[exp(-R0 (1 - s) T / mean)] over the period T (r0.never_infected: a
    closed form for gamma, quadrature for lognormal): a widely varying period makes a die-out far likelier (39% against 11% at R0
    2.5 and a gamma period with CV 1; run audit, 2026-12-07).
    The same loop as the TypeScript, so the two agree."""
    if r0_value <= 1:
        return 1.0
    s = 0.0
    for _ in range(10_000):
        nxt = math.exp(-r0_value * (1.0 - s)) if period is None else r0.never_infected(period, r0_value * (1.0 - s) / period.mean_days)
        if abs(nxt - s) < 1e-12:
            return nxt
        s = nxt
    return s


def seed_count(p: SimParamsV2) -> float:
    seed = p.disease.seed
    return seed.value if seed.mode == "count" else seed.value * p.run.n_agents


def varying_period(p: SimParamsV2):
    """The infectious period when it varies; None for a constant one and for a library disease, whose durations are its own."""
    dur = p.disease.dur_inf
    return None if p.disease.library is not None or dur.dist == "constant" or not dur.sd_days else dur


DATED_TYPES = ("contact_reduction", "transmission_reduction", "vaccine", "testing", "treatment", "isolation", "behavior_response")


def dated(i, run_days: int) -> bool:
    """A measure that starts after day 0 or ends on a day within the run (not protection given on day 0 alone)."""
    if i.type not in DATED_TYPES:
        return False
    start, end = i.start_day or 0, i.end_day
    return start > 0 or (end is not None and start < end < run_days)


def reaches_cases_late(p: SimParamsV2) -> bool:
    """A treatment or an isolation in a model with a latent period (not a library disease, whose states are its own): as agents
    a case is first offered it a day later than in the compartmental run (2 to 4 points of people infected at R0 2.5 and a
    coverage of 50%, review of 2026-12-11). Without a latent period the two agree within a point, as they do for testing rounds."""
    return p.disease.library is None and p.disease.model in LATENT_MODELS and any(i.type in ("treatment", "isolation") for i in p.interventions)


DIEOUT_CODES = ("waning", "births", "temporary_measure", "early_dieout")     # the reasons that are about the infection dying out


def dieout_chance(p: SimParamsV2, r_start: float) -> float:
    """The chance that every seed's chain of infection dies out: s ** n for a count of seeds, and exp(-n (1 - s)) for a fraction,
    which a run as agents draws per agent (a Poisson number of seeds with mean n)."""
    s, n = escape_root(r_start, varying_period(p)), seed_count(p)
    return s ** n if p.disease.seed.mode == "count" else math.exp(-n * (1.0 - s))


def agent_reasons(p: SimParamsV2) -> list[dict]:
    R0 = r0.approx_r0(p)
    d, run_days, out = p.disease, sim_days(p.run.sim_dur_years), []
    r_start = r0.r_start(p)       # R at the start, for what happens early: die-out, a measure from the start
    own = d.library is None      # a library disease has its own states and durations: the model and dur_* here are not its
    if own and R0 > 1 and d.model in WANING_MODELS and d.dur_immune is not None and run_days > WANING_FACTOR * d.dur_immune.mean_days:
        out.append("waning")
    g = p.demographics
    if (R0 > 1 and g.use_demographics and p.run.sim_dur_years > 1
            and p.run.sim_dur_years > BIRTHS_FACTOR * (1 / R0 - escape_root(R0)) / (g.birth_rate / 1000)):
        out.append("births")
    # (a reduction on one setting leaves most contacts: a school closure takes R0 down by 3% to 20%, never below 1 on its own)
    if own and any(i.type in ("contact_reduction", "transmission_reduction") and i.layer == "all" and i.end_day is not None and i.end_day < run_days
           and i.end_day - i.start_day >= d.dur_inf.mean_days and r_start > 1
           and r0.r0_reduced(p, i.scale) * r_start / R0 < 1 for i in p.interventions):
        out.append("temporary_measure")
    seeds = seed_count(p)
    chance = dieout_chance(p, r_start)
    # not asked of a calibration that fits the start day (test on real counts, 2026-12-12): its counts are of an outbreak that did
    # take off, its seed is the outbreak's first cases (one person unless the user gave them: configure_simulation), and the fitted
    # day places the counts on the compartmental curve from that seed, which agents would leave at a different day in each replicate
    fitted_start = p.run.calibration is not None and p.run.calibration.fit_start
    if r_start > 1 and chance >= EARLY_DIEOUT_CHANCE and not fitted_start:
        out.append("early_dieout")
    if d.imports_per_day > 0:
        # with cases from outside every day (manual testing, 2026-12-15) an infection that dies out is brought back by the next
        # arrival, as agents too: dying out is then no reason for agents
        out = [code for code in out if code not in DIEOUT_CODES]
    if p.run.n_replicates > 1:
        out.append("replicates")
    texts = dict(TEXTS, early_dieout=f"With {round(seeds)} initial infections, about {round(100 * chance)} in 100 outbreaks die out "
                                     "early by chance, which only agents show.")
    return [{"code": code, "text": texts[code]} for code in out]


def recommend_solver(p: SimParamsV2) -> dict:
    """{recommended, required, reasons}. A compartmental model is recommended (the owner's decision, 2026-12-05, replacing agents
    for every scenario, 2026-11-20): it is exact, repeatable and has no agent count. Agents are required where only they can
    represent the scenario, and recommended where a compartmental model would mislead (RECOMMEND_AGENTS_CODES); the other reasons
    say why chance matters here, or that both give the same epidemic."""
    required = required_codes(p)
    if required:
        return {"recommended": "abm", "required": True, "reasons": [{"code": c, "text": TEXTS[c]} for c in required]}
    reasons = agent_reasons(p)
    # not reasons for either mode: with a dated measure, or one that reaches cases in a model with a latent period, the two
    # differ, so "the same final size" would be untrue
    note = [{"code": "dated_measure", "text": TEXTS["dated_measure"]}] if any(dated(i, sim_days(p.run.sim_dur_years)) for i in p.interventions) else []
    if reaches_cases_late(p):
        note.append({"code": "case_measure", "text": TEXTS["case_measure"]})
    if not reasons:
        return {"recommended": "ode", "required": False, "reasons": note or [{"code": "same_answer", "text": TEXTS["same_answer"]}]}
    agents = any(r["code"] in RECOMMEND_AGENTS_CODES for r in reasons)
    return {"recommended": "abm" if agents else "ode", "required": False, "reasons": reasons + note}



def runs_as_agents(p: SimParamsV2) -> bool:
    """Agents when the scenario needs them, when they were chosen, or, with nothing chosen, when the rule recommends them."""
    return needs_agents(p) or p.run.solver == "abm" or (p.run.solver is None and recommend_solver(p)["recommended"] == "abm")


__all__ = ["REQUIRED_CODES", "AGENT_CODES", "RECOMMEND_AGENTS_CODES", "well_mixed", "needs_agents", "escape_root", "recommend_solver", "runs_as_agents"]
