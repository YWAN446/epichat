"""EpiChat's six models as one declared Starsim disease.

Every model is states and transitions: S, I and (except SIS without immunity) R, with E in the latent models and A in SEIAR.
Starsim runs the declared disease as an ODE unless something in the sim needs agents (the hybrid network, lasting contacts, or a
treatment delay), in which case the same disease runs as agents. Age groups and susceptibility classes are stratifications of the
disease, and susceptibility and fatality by group are values by level (ss.by) in its rates, so they hold under either solver."""
from __future__ import annotations

import numpy as np
import starsim as ss
from scipy import stats

from epichat.params import tables
from epichat.params.r0 import AGE_BANDS, age_shares
from epichat.params.registry import DEATH_MODELS, LATENT_MODELS, WANING_MODELS
from epichat.params.schema_v2 import Duration, SimParamsV2
from epichat.params.solver import runs_as_agents

AGE_EDGES = (0, 18, 65)     # children, adults, elderly
SUS_LEVELS = 5              # equal-probability classes that stand for a gamma-distributed susceptibility


MAX_STAGES = 50             # the most Erlang stages a compartmental run lays a duration out as (Starsim's own limit)


def to_dist(d: Duration, compartmental: bool = False):
    """A duration in days as Starsim's own distribution: agents draw it exactly; a compartmental run lays a non-exponential one out
    as Erlang stages, k = round((mean/sd)²) from 1 to 50, and Starsim notes the approximation (so above a CV of about 0.82 it runs
    as an exponential there).

    Before 4.0.0 Starsim's limit of 50 stages did not hold for a gamma whose (mean/sd)² is a whole number, which it took as exact:
    7 days with an sd of 0.5 ran as 196 stages, six times slower a run than 50 and a fit that lost its interval (live test,
    2026-12-08; Starsim issue 1654, fixed in 4.0.0, which now limits every spread itself). A compartmental run is still given the
    spread of 50 stages here when the one asked is narrower, so the run's narrow_spread note and Starsim's limit are one number. For an infectious period the peak moves by
    about 1%; a much narrower latent period loses more (10 days with an sd of 0.5: a peak 14% lower, two days later) and so does
    an immunity period (later waves days early), which the run's narrow_spread note says (review, 2026-12-08)."""
    mean = ss.days(d.mean_days)
    if d.dist == "constant":
        return ss.constant(mean)
    sd = d.sd_days
    if compartmental and (d.mean_days / sd) ** 2 > MAX_STAGES:
        sd = d.mean_days / MAX_STAGES ** 0.5
    if d.dist == "lognormal":
        return ss.lognormal(mean=mean, std=ss.days(sd))
    return ss.gamma(mean=mean, std=ss.days(sd))


# Extra age groups for a compartmental run whose deaths are by age. People leave a compartmental age group at a constant rate, not
# at its upper age, so the old groups fill too fast and deaths drift from a run as agents over the years. These groups reduce the
# drift without removing it (review, against 400,000 agents at year 20: Kenya's deaths +20% instead of +46% and its population
# -2% instead of -5%; Japan's deaths +0.1% instead of -20%). A run of many years where deaths matter is better run as agents.
DEATH_AGE_EDGES = (5, 30, 45, 55, 75, 85)


def death_by_age(p: SimParamsV2) -> np.ndarray | None:
    """The death rate (per person per year) at each single age 0 to 100, for a scenario with births and deaths, a country's UN
    pyramid and its death rates by age: the UN's pattern across ages, scaled so that on the scenario's pyramid the deaths add up
    to its crude death rate. The crude rate so stays the level, and the one the user edits. None otherwise: then everyone has the
    crude rate."""
    g = p.demographics
    if not g.use_demographics or g.age_source != "un_wpp" or not g.country:
        return None
    hist, mx = tables.age_histogram(g.country, g.demographics_year), tables.death_rates_by_age(g.country, g.demographics_year)
    if hist is None or mx is None:
        return None
    crude = float((mx * hist).sum() / hist.sum())
    return mx * (g.death_rate / 1000) / crude if crude > 0 else None


ROUTINE_AGE_MONTHS = 12     # routine vaccination with no age given


def routine_age_years(i) -> float:
    """The age, in years, at which a routine vaccine is given."""
    return (ROUTINE_AGE_MONTHS if i.at_age_months is None else i.at_age_months) / 12


def span(values: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """The part of each single year of age (values[a] is for ages a to a+1) that lies in [lo, hi): whole years, and the fraction of a
    year an edge cuts (a routine vaccine's age in months), taking people as even within a year."""
    ages = np.arange(len(values))
    return values * np.clip(np.minimum(hi, ages + 1) - np.maximum(lo, ages), 0.0, 1.0)


def age_edges(p: SimParamsV2) -> list[float]:
    """The lower edges of the age groups: the three bands, plus the age limits of any vaccine, so its eligibility is a group (the age
    a routine vaccine is given at can be a fraction of a year), plus finer groups for a compartmental run whose deaths are by age."""
    edges = set(AGE_EDGES)
    if p.disease.library is None and not runs_as_agents(p) and death_by_age(p) is not None:
        edges |= set(DEATH_AGE_EDGES)
    for i in p.interventions:
        if i.type == "vaccine":
            edges |= {a for a in (i.age_min, i.age_max) if a is not None}
            if i.kind == "routine":
                age = routine_age_years(i)
                edges.add(int(age) if age == int(age) else age)
    if p.disease.library is None:
        edges |= set(p.disease.immune_ages())       # the ages a share immune at the start holds for
    return sorted(edges)


def age_group_shares(p: SimParamsV2, edges: list[float]) -> dict[float, float]:
    """The share of people in each age group: from the UN pyramid when the scenario has one, else the three shares, uniform within
    each band."""
    g = p.demographics
    hist = tables.age_histogram(g.country, g.demographics_year) if g.age_source == "un_wpp" and g.country else None
    bounds = list(zip(edges, edges[1:] + [tables.MAX_AGE + 1]))
    if hist is not None:
        hist = np.asarray(hist, dtype=float) / np.sum(hist)
        shares = [span(hist, lo, hi).sum() for lo, hi in bounds]
    else:
        band_shares = age_shares(p)
        shares = [sum(s * max(0.0, min(hi, b) - max(lo, a)) / (b - a) for s, (a, b) in zip(band_shares, AGE_BANDS)) for lo, hi in bounds]
    total = sum(shares)
    return {lo: share / total for lo, share in zip(edges, shares)}


def band_of(age: int) -> int:
    """The index of the band (children, adults, elderly) an age group starting at this age belongs to."""
    return 0 if age < 18 else 1 if age < 65 else 2


def needs_ages(p: SimParamsV2) -> bool:
    d = p.disease
    return (p.network.network_type == "age_structured" or d.rel_sus_age.as_tuple() != (1.0, 1.0, 1.0) or d.p_death_age.any_set()
            or any(i.type == "vaccine" and (i.age_min is not None or i.age_max is not None or i.kind == "routine") for i in p.interventions)
            or p.demographics.use_demographics or bool(d.immune_ages()))


def susceptibility_levels(cv: float) -> list[float]:
    """The mean of each of SUS_LEVELS equal-probability classes of a gamma with mean 1 and coefficient of variation cv."""
    a = 1.0 / cv ** 2
    edges = stats.gamma.ppf(np.linspace(0, 1, SUS_LEVELS + 1), a, scale=1 / a)
    # The mean of a gamma(a) over [x0, x1] is (a/rate) × (F_{a+1}(x1) − F_{a+1}(x0)) / (F_a(x1) − F_a(x0)); each class holds 1/SUS_LEVELS
    upper = stats.gamma.cdf(edges, a + 1, scale=1 / a)
    return list(np.diff(upper) * SUS_LEVELS)


def make_disease(p: SimParamsV2, contacts_per_day: float = 1.0, observe: dict | None = None) -> ss.Disease:
    """The scenario's disease. contacts_per_day multiplies beta when people mix with no network (each contact transmits at
    network_beta × beta per year). observe (a calibration, sim/calibrate.py): {"rate", "likelihood", "seed"} adds the result
    "cases", the share rate of the new infections with the likelihood of a reported count, and takes the share seeded on day 0
    from "seed" when it is given; rate and seed are Starsim parameters, so a fit can move them. "deaths": {"rate", "likelihood", "delay" (the time from the death to its report, or None)}
    adds the result "reported_deaths" the same way from the deaths; "rate" may be None for deaths alone."""
    d = p.disease
    model = d.model
    latent, waning, deadly = model in LATENT_MODELS, model in WANING_MODELS, model in DEATH_MODELS
    immune_sis = model == "sis" and (d.sis_imm_boost > 0 or d.immune_at_start > 0)
    S, I = ss.states("S I")
    E = ss.State(name="E", label="Exposed") if latent else None
    A = ss.State(name="A", label="Asymptomatic") if model == "seiar" else None
    R = ss.State(name="R", label="Recovered") if model != "sis" or immune_sis else None

    beta = ss.par(ss.peryear(d.beta * p.network.network_beta * contacts_per_day), name="beta")
    force = I
    if A is not None and d.rel_trans_asymp > 0:
        force = force + d.rel_trans_asymp * A
    if E is not None and d.rel_trans_exposed > 0:
        force = force + d.rel_trans_exposed * E
    rate = beta
    if p.network.network_type == "hybrid":                  # each layer's transmissibility relative to beta
        lb = p.network.layer_beta
        rate = rate * dict(h=lb.household, s=lb.school, w=lb.work, c=lb.community)
    rel_sus = d.rel_sus_age.as_tuple()
    if needs_ages(p) and rel_sus != (1.0, 1.0, 1.0):      # susceptibility by age group
        rate = rate * ss.by(age=[rel_sus[band_of(a)] for a in age_edges(p)])
    if d.rel_sus_cv > 0:                                    # variation in susceptibility: SUS_LEVELS equal classes
        rate = rate * ss.by(susceptibility=susceptibility_levels(d.rel_sus_cv))
    transitions = dict(infection=S >> (I if E is None else E) @ rate * force)
    compartmental = not runs_as_agents(p)

    if E is not None:
        onset = {A: d.p_asymp, I: None} if A is not None else I
        transitions["onset"] = E >> onset @ to_dist(d.dur_exp, compartmental)

    dur_inf = to_dist(d.dur_inf, compartmental)
    if model == "sis":
        recovered = {R: d.sis_imm_boost, S: None} if immune_sis and d.sis_imm_boost > 0 else S
        transitions["recovery"] = I >> recovered @ dur_inf
    elif deadly and (d.p_death > 0 or d.p_death_age.any_set()):
        if d.p_death_age.any_set():
            groups = [band_of(a) for a in age_edges(p)]
            death = ss.by(age=[d.death_probabilities()[g] for g in groups])
            survive = ss.by(age=[1 - d.death_probabilities()[g] for g in groups])
        else:
            death, survive = d.p_death, 1 - d.p_death
        transitions["recovery"] = ss.Transition(I, R, dur=dur_inf, p=survive)
        transitions["death"] = ss.Transition(I, ss.dead, dur=dur_inf, p=death)
    else:
        transitions["recovery"] = I >> R @ dur_inf
    if A is not None:
        transitions["asymp_recovery"] = A >> R @ dur_inf
    if waning:
        transitions["waning"] = R >> S @ to_dist(d.dur_immune, compartmental)
    elif immune_sis and d.sis_waning > 0:
        transitions["waning"] = R >> S @ ss.peryear(d.sis_waning)

    init, init_n = {}, {}
    seeded = 0.0                # the share seeded on day 0
    if d.seed.day == 0 and d.seed.mode == "count":
        init_n["I"] = int(d.seed.value)
        seeded = d.seed.value / p.run.n_agents
    else:                       # nobody infected at the start when the seeding is later (Starsim's default would be 1%)
        init["I"] = float(d.seed.value) if d.seed.day == 0 else 0.0
        seeded = init["I"]
    if observe is not None and observe.get("seed") is not None:
        # the fit's own parameter, so that the immune share below, a share of the people not seeded, follows the seed as the
        # fit moves it: as a number it stayed at the seed the fit started from, and the fit was of another model than the
        # run at the fitted seed (review, 2026-12-13: 90% immune and a seed fitted from 0.05% to 0.7%, the R0 17.0 for a true 15)
        init_n, seeded = {}, observe["seed"]
        init["I"] = observe["seed"]
    if d.immune_at_start > 0 and R is not None:
        if d.immune_ages():             # by age group: each group is on one side of each age limit, which is one of the edges
            edges = age_edges(p)
            people = age_group_shares(p, edges)           # Starsim refuses a share for a group with nobody in it
            shares = [d.immune_share(lo, hi) if people[lo] > 0 else 0.0 for lo, hi in zip(edges, edges[1:] + [float("inf")])]
            if any(shares):
                # (Starsim takes a parameter's factor outside ss.by(), not inside it)
                init["R"] = ss.by(age=[share * (1 - seeded) for share in shares]) if isinstance(seeded, float) else ss.by(age=shares) * (1 - seeded)
        else:
            init["R"] = float(d.immune_at_start) * (1 - seeded)      # a share of the people not seeded

    states = [s for s in (S, E, I, A, R) if s is not None]
    if observe is not None and observe.get("rate") is not None:
        states.append(ss.outcome(observe["rate"] * transitions["infection"], name="cases", delay=observe.get("delay"), likelihood=observe["likelihood"]))
    if observe is not None and observe.get("deaths") is not None:       # the reported share of the deaths from the disease
        states.append(ss.outcome(observe["deaths"]["rate"] * transitions["death"], name="reported_deaths", delay=observe["deaths"].get("delay"), likelihood=observe["deaths"]["likelihood"]))      # not "deaths": births and deaths have a result of that name
    disease = ss.Disease(*states, **transitions, init=init or None, init_n=init_n or None, name=model)

    if needs_ages(p):
        disease.stratify(age=age_group_shares(p, age_edges(p)))
    if d.rel_sus_cv > 0:
        disease.stratify(susceptibility={f"q{i + 1}": 1 / SUS_LEVELS for i in range(SUS_LEVELS)})
    return disease


# Starsim's library diseases EpiChat can run in place of its own structures (the trial of 2026-12-05). For each: the class, the
# state its seeds enter (infectious from the start, as EpiChat's own seeds are), and the states and flows its outputs are read from.
LIBRARY = {
    "covid": dict(
        cls="COVID", name="covid", seed_state="INS",
        exposed=("E",), infectious=("INS", "ISy"), without_symptoms=("INS",), recovered=("R",),
        hospital="ISev", icu="ICr", deaths="outcome.dead", hospital_admissions="severe.ISev", icu_admissions="critical.ICr",
    ),
}


def make_library_disease(p: SimParamsV2, beta_per_day: float = 1.0) -> ss.Disease:
    """The library's disease with its own values, at a transmission rate of beta_per_day (the builder scales it to the target R0),
    seeded and with initial immunity as the scenario says. The people's ages come from the sim's people, not from here."""
    import starsim.library as ssl

    d = p.disease
    spec = LIBRARY[d.library]
    init, init_n = {}, {}
    seeded = 0.0
    if d.seed.day == 0 and d.seed.mode == "count":
        init_n[spec["seed_state"]] = int(d.seed.value)
        seeded = d.seed.value / p.run.n_agents
    else:
        init[spec["seed_state"]] = float(d.seed.value) if d.seed.day == 0 else 0.0
        seeded = init[spec["seed_state"]]
    if d.immune_at_start > 0:
        init["R"] = float(d.immune_at_start) * (1 - seeded)
    return getattr(ssl, spec["cls"])(beta=ss.perday(beta_per_day), init=init or None, init_n=init_n or None, name=spec["name"])
