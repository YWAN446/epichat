"""build_sim: a validated SimParamsV2 -> a Starsim 4 Sim.

Time runs in days from day 0. The disease is declared (model.py), so Starsim runs it as an ODE unless something needs agents: the
hybrid network, a random network with lasting contacts or Poisson contact counts, or a treatment or an isolation with a delay. Every intervention is
a Starsim delivery or modifier, so it works under either solver."""
from __future__ import annotations

import functools
import hashlib
import inspect
import math
import operator
import sys

import numpy as np
import pandas as pd
import scipy.stats
import starsim as ss
import starsim.library as ssl

from epichat.params import tables
from epichat.params.migrate import coerce_params
from epichat.params.r0 import AGE_BANDS, age_shares
from epichat.params.registry import LATENT_MODELS
from epichat.sim.model import LIBRARY, make_library_disease
from epichat.params.schema_v2 import LIBRARY_AGE_EDGES, SimParamsV2, sim_days
from epichat.params.solver import needs_agents, runs_as_agents, well_mixed

from .model import AGE_EDGES, age_edges, death_by_age, make_disease, needs_ages, routine_age_years, span

LAYERS = {"household": "h", "school": "s", "work": "w", "community": "c"}                           # the hybrid network's layers
SETTINGS = {"household": "home", "school": "school", "work": "work", "community": "community"}      # the age-structured network's (Prem)
IMPORTS = "imports"         # the name of the event that brings infections in from outside (disease.imports_per_day)


def resolve_seed(params: SimParamsV2, seed: int | None) -> int:
    """The explicit seed, else the scenario's, else 1."""
    if seed is not None:
        return int(seed)
    return int(params.run.rand_seed) if params.run.rand_seed is not None else 1


def build_network(params: SimParamsV2):
    """The contact matrix by age, Covasim's hybrid layers, a random network for lasting contacts, or nothing for well-mixed contact."""
    n = params.network
    if n.network_type == "age_structured":
        # EpiChat's rows are sources and columns targets; Starsim's matrix[i, j] is the contacts a person in i has with people in j
        if any(i.type == "contact_reduction" and i.layer != "all" for i in params.interventions):
            # a measure on one setting: the country's matrix as Prem's four settings, which add up to it (schema_v2 checked they
            # exist), each its own mixing so that ss.modify(beta, network=...) reaches one. Runs in both modes, the same as one matrix.
            # Only the settings a measure names are split off; the rest stay one mixing (as agents each mixing costs about as
            # much as the whole network: review).
            layers = tables.source_layers(n.contacts_source, n.contacts.as_rows())
            named = [layer for layer in tables.CONTACT_LAYERS
                     if any(i.type == "contact_reduction" and i.layer != "all" and SETTINGS[i.layer] == layer for i in params.interventions)]
            rest = sum(layers[layer] for layer in tables.CONTACT_LAYERS if layer not in named)
            nets = [ss.contacts(ages=list(AGE_EDGES), matrix=layers[layer].T, name=layer) for layer in named]
            return nets + ([ss.contacts(ages=list(AGE_EDGES), matrix=rest.T, name="other")] if len(named) < len(tables.CONTACT_LAYERS) else [])
        return ss.contacts(ages=list(AGE_EDGES), matrix=np.array(n.contacts.as_rows()).T, name="contacts")
    if n.network_type == "hybrid":
        # Starsim v4's hybrid population: schools and workplaces are fixed groups whose members all meet, of Poisson size, so the
        # configured contacts are the mean (a plain number would give everyone the same); the community is random
        contacts = dict(s=n.school_contacts, w=n.work_contacts, c=n.community_contacts)
        return ssl.HybridNet(household_size=ss.poisson(mean=n.household_size), clustered=True,
                             n_contacts={k: ss.poisson(mean=v) for k, v in contacts.items()},
                             school_ages=[n.school_age_min, n.school_age_max], work_ages=[n.work_age_min, n.work_age_max])
    if well_mixed(params):
        return None
    contacts = ss.poisson(mean=n.n_contacts) if n.contacts_dist == "poisson" else ss.constant(n.n_contacts)
    return ss.RandomNet(n_contacts=contacts, dur=ss.days(n.contact_duration_days), name="random")


def build_people(params: SimParamsV2, n: int):
    """For a run as agents: people drawn from the country's UN pyramid, or in the configured shares of the three age bands (uniform
    within each); otherwise Starsim's (or the strata's) ages."""
    g = params.demographics
    if g.age_source == "un_wpp" and g.country:
        hist = tables.age_histogram(g.country, g.demographics_year)
        if hist is not None:
            return ss.People(n, age_data=pd.DataFrame({"age": list(range(tables.MAX_AGE + 1)), "value": list(hist)}))
    if g.age_source == "shares":
        ages, weights = [], []
        for share, (lo, hi) in zip(age_shares(params), AGE_BANDS):
            years = list(range(int(lo), int(hi)))
            ages += years
            weights += [share / len(years)] * len(years)
        return ss.People(n, age_data=pd.DataFrame({"age": ages, "value": weights}))
    return None


LIFETABLE_LAST_AGE = 150      # where an agent's life table ends


def group_death_rates(mx: np.ndarray, hist: np.ndarray, edges: list[float]) -> list[float]:
    """The death rate of each age group (given by its lower edges; the last is open): its ages' rates weighted by the people at
    each age. Starsim's own life table takes a plain mean over the group, which overstates a wide group whose people are mostly young."""
    def rate(lo: float, hi: float) -> float:
        if lo >= tables.MAX_AGE:                     # a group that starts above the table's last age (a vaccine's age limit) takes its rate
            lo, hi = tables.MAX_AGE, tables.MAX_AGE + 1
        people = span(hist, lo, hi)                  # an edge can cut a year (the age a routine vaccine is given at)
        years = span(np.ones(len(mx)), lo, hi)
        return float((mx * people).sum() / people.sum()) if people.sum() > 0 else float((mx * years).sum() / years.sum())
    return [rate(lo, hi) for lo, hi in zip(edges, list(edges[1:]) + [tables.MAX_AGE + 1])]


def lifetable_deaths(mx: np.ndarray) -> np.ndarray:
    """The share of a birth cohort that dies at each single age 0 to LIFETABLE_LAST_AGE, from the death rates at ages 0 to 100.
    One-year age groups. Starsim gives a life table's last, open group a rate of 2 a year whatever the deaths in it, so the
    table goes on past 100 at the rate of the 100 and over, to an age almost nobody reaches (review)."""
    mx = np.concatenate([mx, np.full(LIFETABLE_LAST_AGE - tables.MAX_AGE, mx[-1])])
    q = 1 - np.exp(-mx)
    alive = np.concatenate([[1.0], np.cumprod(1 - q)[:-1]])
    deaths = alive * q
    deaths[-1] = alive[-1]                                          # everyone left dies in the last group
    return deaths


def build_deaths(params: SimParamsV2, agents: bool, edges: list[int] | None):
    """Deaths from other causes. By age where the scenario has the country's rates (death_by_age): as agents each person's age at
    death is drawn from them; a compartmental run takes one rate for each of its age groups. Otherwise the crude rate for everyone."""
    g = params.demographics
    mx = death_by_age(params)
    if mx is None or (not agents and not edges):
        return ss.death(rate=ss.peryear(g.death_rate / 1000))
    if agents:
        return ss.death(lifetable=ss.lifetable(ages=list(range(LIFETABLE_LAST_AGE + 1)), deaths=lifetable_deaths(mx)))
    hist = tables.age_histogram(g.country, g.demographics_year)
    return ss.death(rate=ss.by(age=[ss.peryear(r) for r in group_death_rates(mx, hist, edges)]))


def build_demographics(params: SimParamsV2, agents: bool = True, edges: list[int] | None = None) -> list | None:
    """Births at the crude rate per 1,000 a year (with a known country they follow WPP's projected series after the first year), and
    deaths (build_deaths). edges: the lower edges of the disease's age groups, for a compartmental run."""
    g = params.demographics
    if not g.use_demographics:
        return None
    rates = [g.birth_rate]
    if g.country and params.run.sim_dur_years > 1:
        series = tables.birth_rate_series(g.country, g.demographics_year, math.ceil(params.run.sim_dur_years))
        if series:
            rates += series[1:]
    births = ss.peryear(rates[0] / 1000) if len(rates) == 1 else ss.timeseries({ss.days(365 * y): ss.peryear(r / 1000) for y, r in enumerate(rates)})
    return [ss.birth(rate=births), build_deaths(params, agents, edges)]


def window(i, run_days: int) -> dict:
    """An intervention's start and stop, in days (end_day is inclusive; None is the run's end)."""
    out = dict(start=ss.days(i.start_day))
    if i.end_day is not None and i.end_day < run_days:
        out["stop"] = ss.days(i.end_day + 1)
    return out


def per_day(share: float, days: float) -> ss.Rate:
    """The constant daily rate that reaches this share of people over this many days."""
    return ss.perday(-math.log(max(1e-12, 1 - min(share, 0.999999))) / max(days, 1.0))


def treatment_rate(share: float, dur, delay_days: int, agents: bool = False) -> ss.Rate:
    """The daily rate of treatment, offered from delay_days after becoming infectious until recovery, at which this share of the
    cases still infectious at the delay are treated before they recover (the owner, 2026-12-07: a treatment's coverage is the share
    of cases treated over their illness; before, it was the chance on each day, so 50% treated nearly every case within days).
    With time T left at the delay the share is 1 - E[exp(-rate × T)]: exact for a constant period, solved over the period's
    distribution otherwise (a compartmental run's stages follow the same gamma closely). Agents are offered it once a day, the day
    of recovery included, so one day more than the time left (`agents`); not so with a latent period and no delay, where a person
    turns infectious after the day's offers and has as many as the days left (offers_extra_day)."""
    share = min(max(share, 0.0), 0.999999)
    if dur.dist == "constant":
        left = np.array([max(dur.mean_days - delay_days, 1.0)])
    else:
        q = (np.arange(4000) + 0.5) / 4000
        if dur.dist == "lognormal":
            sigma = math.sqrt(math.log(1 + (dur.sd_days / dur.mean_days) ** 2))
            periods = scipy.stats.lognorm.ppf(q, s=sigma, scale=dur.mean_days * math.exp(-sigma ** 2 / 2))
        else:
            periods = scipy.stats.gamma.ppf(q, a=(dur.mean_days / dur.sd_days) ** 2, scale=dur.sd_days ** 2 / dur.mean_days)
        left = periods[periods > delay_days] - delay_days
        if left.size == 0:                 # nobody is still infectious at the delay: nothing to solve
            left = np.array([1.0])
    left = left + 1.0 if agents else left
    lo, hi = 0.0, 1.0
    while 1 - np.exp(-hi * left).mean() < share and hi < 1e6:
        hi *= 2
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if 1 - np.exp(-mid * left).mean() < share else (lo, mid)
    return ss.perday(hi)


def offers_extra_day(params: SimParamsV2, delay_days: int, agents: bool) -> bool:
    """As agents, whether a case is offered a treatment or an isolation on one day more than its days left at the delay. True
    without a latent period, and with a delay. With a latent period and no delay a person turns infectious after that day's
    offers, so the offers are as many as the days left: counting one more made the pace too slow, and 46% were reached for a
    coverage of 50% (review of 2026-12-11; with the count right 50.5%, and the gap in people infected between the two modes
    falls from 4.3 points to 2.3 at R0 2.5). A library disease keeps the extra day: its states are its own and were not measured."""
    latent = params.disease.library is None and params.disease.model in LATENT_MODELS
    return agents and not (latent and delay_days == 0)


def cure_of(disease, states, efficacy: float, split: bool = False):
    """A treatment's cure, for the people in these states. Where the disease's recovery leads to two states (SIS with an immunity
    boost) Starsim needs to be told where the cured go: back to susceptible, with no boost from an illness cut short."""
    if split:
        return {state >> disease.S: efficacy for state in states}
    return {state: efficacy for state in states}


def age_condition(age_min: int | None, age_max: int | None):
    cond = None
    if age_min is not None:
        cond = ss.person.age >= age_min
    if age_max is not None:
        upper = ss.person.age < age_max
        cond = upper if cond is None else cond & upper
    return cond


def behavior_multiplier(disease: str, scale: float, half_prevalence: float, memory_days: int):
    """1 − scale × P / (half_prevalence + P), P the mean share of people infectious over the last memory_days days."""
    def multiplier(sim):
        res = sim.results[disease]
        ti = sim.ti
        lo = max(0, ti - memory_days + 1)
        window = lambda key: np.asarray(res[key].values[lo:ti + 1], dtype=float) if key in res else 0.0
        infectious = window("I") + window("A")
        alive = np.maximum(sum(window(key) for key in "SEIAR"), 1.0)
        share = float(np.mean(infectious / alive))
        return 1.0 - scale * share / (half_prevalence + share)
    return multiplier


def build_interventions(params: SimParamsV2, disease: ss.Disease, agents: bool = True) -> list:
    d = params.disease
    split = d.model == "sis" and d.sis_imm_boost > 0          # recovery leads to two states (model.py): the cured go back to susceptible
    run_days = sim_days(params.run.sim_dur_years)
    library = LIBRARY.get(d.library) if d.library else None
    S = disease.S
    I = getattr(disease, library["seed_state"]) if library else disease.I      # where a later seeding puts people: infectious
    A = getattr(disease, "A", None)
    out = []
    # Starsim skips a start after the end without a word; here it is a mistake to report
    late = [(f"the seeding (day {d.seed.day})", d.seed.day)] + [(f'"{i.type}_{k}" (day {i.start_day})', i.start_day) for k, i in enumerate(params.interventions)]
    for what, day in late:
        if day > run_days:
            raise ValueError(f"the start of {what} is outside the sim (day 0 to {run_days})")
    if d.seed.day > 0:
        how = dict(capacity=int(d.seed.value)) if d.seed.mode == "count" else dict(coverage=float(d.seed.value))
        out.append(ss.Delivery(S >> I, when=ss.days(d.seed.day), name="seed", **how))
    if d.imports_per_day > 0:
        # infections from outside, every day of the run: susceptible people become infectious with no source in the population;
        # the people stay the same number, as with the seeding. A round every day, not Starsim's routine form
        # (n=ss.perday(k) with no when=): that one remembers who was offered it, which doubles a compartmental model's groups
        # and took a three-year SIRS run from 0.06 s to 4 s and a fit from 2 s to 36 s, for the same numbers (review, 2026-12-15).
        out.append(ss.Event(S >> I, n=float(d.imports_per_day), when=ss.schedule(every=ss.days(1)), name=IMPORTS))
    for k, i in enumerate(params.interventions):
        name = f"{i.type}_{k}"
        if i.type == "vaccine":
            waning = ss.boxcar(plateau=ss.days(i.protection_days)) if i.protection_days else None
            product = ss.Vaccine(efficacy=i.efficacy, leaky=i.leaky, waning=waning, name=f"{name}_vaccine")
            who = age_condition(i.age_min, i.age_max)
            coverage = i.coverage or 0.0
            if i.kind == "routine":     # this share of each birth cohort, on reaching the age (Starsim's own routine delivery)
                months = round(routine_age_years(i) * 12)
                at = ss.at_age(ss.months(months)) if months % 12 else ss.at_age(ss.years(months // 12))
                out.append(ss.vaccinate(product, coverage=coverage, who=at, name=name, **window(i, run_days)))
            elif i.end_day is not None and i.end_day <= i.start_day:        # one day: the share of the eligible, at once
                out.append(ss.vaccinate(product, coverage=coverage, when=ss.days(i.start_day), who=who, name=name))
            else:                       # a campaign: the coverage reached evenly over its window (unset: the run's end)
                end = run_days if i.end_day is None else min(i.end_day, run_days)
                out.append(ss.vaccinate(product, rate=per_day(coverage, end - i.start_day + 1), who=who, name=name, **window(i, run_days)))
        elif i.type == "treatment":
            share = i.coverage if i.coverage is not None else 1.0
            capacity = ss.perday(i.capacity) if i.capacity is not None else None
            states = [I] if (i.symptomatic_only or A is None) else [I, A]   # still infectious, and symptomatic if asked
            if i.delay_days > 0:           # from delay_days after becoming infectious (time_in: Starsim runs this as agents)
                states = [s & (s.time_in >= ss.days(i.delay_days)) for s in states]
            eligible = functools.reduce(operator.or_, states)   # offered each day from the delay to recovery, at the rate that treats this share of them
            out.append(ss.treat(ss.Treatment(cure=cure_of(disease, [I] if A is None else [I, A], i.efficacy, split), name=f"{name}_product"), who=eligible, rate=treatment_rate(share, d.dur_inf, i.delay_days, offers_extra_day(params, i.delay_days, agents)), capacity=capacity,
                                name=name, **window(i, run_days)))
            if i.rel_trans_treated < 1:    # as if isolated from when treatment is offered (after any delay) until treated or recovered
                out.append(ss.modify(disease.rel_trans, multiply=i.rel_trans_treated, who=eligible, name=f"{name}_isolation", **window(i, run_days)))
        elif i.type == "isolation":
            # this share of cases, each once, from delay_days after becoming infectious to recovery, at the pace a treatment has
            # (treatment_rate). The isolated hold a product that cuts what they pass on by efficacy for as long as they are
            # infectious, and are not cured: they recover or die as the others do, and can be treated by a treatment entry too.
            # Held is a property of each agent, and a stratification of a compartmental model (twice its groups).
            states = [I] if (i.symptomatic_only or A is None) else [I, A]
            infectious = functools.reduce(operator.or_, states)
            if i.delay_days > 0:           # time_in: Starsim runs this as agents
                states = [s & (s.time_in >= ss.days(i.delay_days)) for s in states]
            product = ss.Treatment(efficacy=dict(transmission=i.efficacy), during=infectious, name=f"{name}_product")
            out.append(ss.treat(product, who=functools.reduce(operator.or_, states), rate=treatment_rate(i.coverage, d.dur_inf, i.delay_days, offers_extra_day(params, i.delay_days, agents)), name=name, **window(i, run_days)))
        elif i.type == "seasonality":
            out.append(ss.modify(disease.pars.beta, multiply=ss.seasonal(amplitude=i.scale, peak=i.shift), name=name))
        elif i.type == "testing":
            # a round of tests every every_days: this share of everyone, infectious or not; the positives are treated at once. Starsim's
            # screening and a treatment triggered by its positive result, in both run modes. The modes differ by some points of people
            # infected (review: 0.65 compartmental against 0.58-0.61 as agents for SIR, 0.69-0.71 for SEIR), from the order of the
            # steps within a day: an agent can be tested on the day of infection, or transmit on its first infectious day before the round.
            detects = {state: i.sensitivity for state in ([I] if A is None else [I, A])}
            test = ss.Diagnostic(sensitivity=detects, specificity=i.specificity, name=f"{name}_test")
            screening = ss.screen(test, coverage=i.coverage, when=ss.schedule(every=ss.days(i.every_days)), name=name, **window(i, run_days))
            out.append(screening)
            # the cure is for the states the test detects: a false positive in the latent period is not cured (review)
            out.append(ss.treat(ss.Treatment(cure=cure_of(disease, detects, i.efficacy, split), name=f"{name}_cure"), when=screening.positive, name=f"{name}_treatment"))
        elif i.type == "transmission_reduction":
            out.append(ss.modify(disease.pars.beta, multiply=1 - i.scale, name=name, **window(i, run_days)))
        elif i.type == "contact_reduction":
            names = LAYERS if params.network.network_type == "hybrid" else SETTINGS
            network = dict(network=names[i.layer]) if i.layer != "all" else {}
            out.append(ss.modify(disease.pars.beta, multiply=1 - i.scale, name=name, **network, **window(i, run_days)))
        elif i.type == "behavior_response":
            multiply = behavior_multiplier(disease.name, i.scale, i.half_prevalence, i.memory_days)
            out.append(ss.modify(disease.pars.beta, multiply=multiply, name=name, **window(i, run_days)))
    return out


def build_sim(params, seed: int | None = None, observe: dict | None = None) -> ss.Sim:
    """params: a SimParamsV2, or anything coerce_params accepts (a v1 dict or object). observe: see make_disease (a calibration)."""
    params = coerce_params(params)
    if params.disease.library is not None:
        return build_library_sim(params, seed)
    n = params.run.n_agents
    network = build_network(params)
    disease = make_disease(params, contacts_per_day=params.network.n_contacts if network is None and params.network.network_type == "random" else 1.0, observe=observe)
    agents = runs_as_agents(params)       # Starsim's own solver='auto' would pick the ODE whenever the model has a compartmental form
    kw = dict(solver="abm", n_agents=n, people=build_people(params, n)) if agents else dict(solver="ode", total_pop=n)
    edges = age_edges(params) if needs_ages(params) else None
    return ss.Sim(disease, networks=network, demographics=build_demographics(params, agents, edges), interventions=build_interventions(params, disease, agents) or None,
                  start=ss.days(0), stop=ss.days(sim_days(params.run.sim_dur_years)), dt=ss.days(1), aging=params.demographics.use_demographics,
                  rand_seed=resolve_seed(params, seed), verbose=0, cross_deliveries=CROSS_DELIVERIES, **kw)


@functools.lru_cache(maxsize=1)
def model_code() -> str | None:
    """A mark of the code that turns parameters into a Starsim model: this module, model.py and the run-mode rule. It is kept
    with each run (replicates.py), so that a run's Starsim script (script.py), which is written as the model is built today,
    can say whether the model was built the same way when the run was made. Any change to those files changes it. None where
    the source cannot be read (an install without it): a run is never failed for its mark."""
    from epichat.params import solver
    from . import model
    try:
        text = "".join(inspect.getsource(module) for module in (model, sys.modules[__name__], solver))
    except (OSError, TypeError):
        return None
    return hashlib.sha1(text.replace("\r\n", "\n").encode("utf-8")).hexdigest()[:12]


# Results by group are kept by every group the model has, those a vaccine adds included: Starsim's Rt() reads the people in each
# group from them, and fails on a model with ages and a vaccine when they are kept by age alone (noted for Starsim, 2026-12-11).
CROSS_DELIVERIES = True

ODE_AGE_SAMPLE = 20_000     # the people a compartmental run of a library disease is given, only for their ages


def library_base_r0(params: SimParamsV2) -> float:
    """Starsim's R0 for the library disease at a transmission rate of 1 a day, with the scenario's people and nothing else: no
    interventions, nobody immune. R0 is proportional to the rate, so the rate that gives a target R0 is target / this."""
    bare = params.model_copy(deep=True)
    bare.interventions = []
    bare.disease.initial_immune_frac = 0.0
    bare.disease.past_infection_frac = 0.0
    sim = _library_sim(bare, 1.0, seed=None).init()
    return float(sim.diseases[0].R0())


def _library_sim(params: SimParamsV2, beta_per_day: float, seed: int | None) -> ss.Sim:
    n = params.run.n_agents
    disease = make_library_disease(params, beta_per_day)
    agents = runs_as_agents(params)
    # The library's disease is stratified by age with its own groups, and takes each group's size from the sim's people, in
    # either mode (without people, the world's ages). A compartmental run needs them only for that, so it gets a sample.
    people = build_people(params, n if agents else min(n, ODE_AGE_SAMPLE))
    kw = dict(solver="abm", n_agents=n) if agents else dict(solver="ode", total_pop=n)
    if people is not None:
        kw["people"] = people
    return ss.Sim(disease, demographics=build_demographics(params, agents, list(LIBRARY_AGE_EDGES[params.disease.library])), interventions=build_interventions(params, disease, agents) or None,
                  start=ss.days(0), stop=ss.days(sim_days(params.run.sim_dur_years)), dt=ss.days(1), aging=params.demographics.use_demographics,
                  rand_seed=resolve_seed(params, seed), verbose=0, cross_deliveries=CROSS_DELIVERIES, **kw)


def build_library_sim(params: SimParamsV2, seed: int | None = None) -> ss.Sim:
    """A disease of Starsim's library at the scenario's target R0: its transmission rate is set from Starsim's own R0()."""
    base = library_base_r0(params)
    if not base > 0:
        raise ValueError("Starsim gives no R0 for this library disease, so its transmission rate cannot be set")
    return _library_sim(params, params.disease.r0_target / base, seed)


__all__ = ["build_sim", "build_network", "build_people", "build_demographics", "build_interventions", "resolve_seed", "needs_agents",
           "well_mixed", "age_edges"]
