"""A run as a Starsim script: the text of a Python file that builds the sim build_sim builds, with every value written out.

The script needs Starsim alone (and numpy, pandas and matplotlib, which it brings): what EpiChat reads from its own tables (a
country's ages, death rates and contacts) or works out (the share of people in each age group, the daily rate that reaches a
coverage, a library disease's transmission rate for its target R0) is in it as numbers. It holds the run, not what led to
it: a fit or a calibration has already moved the parameters it is written from.

This module mirrors model.py and builder.py function by function (make_disease -> _disease, build_network -> _network, and
so on), with the same expressions in the same order, so that Starsim is given the same objects. tests/test_sim_script.py runs
the script beside build_sim for every structure and compares every result of the two: a change to the builder that is not
made here fails there. Numbers are written with repr(), which Python reads back to the same float."""
from __future__ import annotations

import inspect
import math
import textwrap
from importlib.metadata import version

import numpy as np

from epichat.params import tables
from epichat.params.migrate import coerce_params
from epichat.params.r0 import AGE_BANDS, age_shares
from epichat.params.registry import DEATH_MODELS, LATENT_MODELS, WANING_MODELS
from epichat.params.schema_v2 import LIBRARY_AGE_EDGES, SimParamsV2, sim_days
from epichat.params.solver import runs_as_agents, well_mixed

from .builder import (CROSS_DELIVERIES, LAYERS, LIFETABLE_LAST_AGE, ODE_AGE_SAMPLE, SETTINGS, behavior_multiplier, group_death_rates,
                      library_base_r0, lifetable_deaths, model_code, offers_extra_day, per_day, resolve_seed, treatment_rate)
from .model import (AGE_EDGES, LIBRARY, MAX_STAGES, SUS_LEVELS, age_edges, age_group_shares, band_of, death_by_age, needs_ages,
                    routine_age_years, susceptibility_levels)

WIDTH = 118                 # the longest line of a list of numbers
MODEL_NAMES = {"sir": "SIR", "seir": "SEIR", "sis": "SIS", "sirs": "SIRS", "seirs": "SEIRS", "seiar": "SEIAR"}
LIBRARY_NAMES = {"covid": "COVID-19 (Starsim's library model)"}
INTERVENTION_NAMES = {"vaccine": "vaccination", "treatment": "treatment", "seasonality": "seasonality", "contact_reduction": "fewer contacts",
                      "transmission_reduction": "less transmission", "behavior_response": "a response of behavior to the infections",
                      "testing": "testing", "isolation": "isolation"}
HEADLINE = ("peak_infections", "peak_day", "total_infected", "total_deaths")


def num(x) -> str:
    """A number as Python reads it back, to the same value: an int stays an int."""
    if isinstance(x, (bool, np.bool_)):
        return str(bool(x))
    if isinstance(x, (int, np.integer)):
        return str(int(x))
    return repr(float(x))


def seq(values) -> str:
    """A list of numbers, wrapped under its opening bracket when it is long."""
    flat = "[" + ", ".join(num(v) for v in values) + "]"
    if len(flat) <= WIDTH - 30:
        return flat
    body = textwrap.fill(", ".join(num(v) for v in values), width=WIDTH - 4, initial_indent="    ", subsequent_indent="    ", break_long_words=False)
    return "[\n" + body + ",\n]"


def comment(line: str) -> list[str]:
    """A comment line, wrapped when it is long."""
    return textwrap.wrap(line, width=WIDTH - 4, subsequent_indent="# ") if line.startswith("# ") and len(line) > WIDTH - 4 else [line]


def repeated(values) -> str:
    """A list as runs of one value: [a] * 18 + [b] * 47."""
    runs: list[list] = []
    for v in values:
        if runs and runs[-1][0] == v:
            runs[-1][1] += 1
        else:
            runs.append([v, 1])
    return " + ".join(f"[{num(v)}] * {n}" for v, n in runs)


def call(target: str, function: str, args: list[str]) -> str:
    """target = function(args): on one line when it fits, else an argument a line."""
    flat = f"{target} = {function}({', '.join(args)})"
    if len(flat) + 4 <= WIDTH:
        return flat
    return f"{target} = {function}(\n" + "".join(f"    {arg},\n" for arg in args) + ")"


def share(x: float) -> str:
    """0.6 as 60%."""
    return f"{100 * x:g}%"


def matrix(m) -> str:
    return "np.array([" + ", ".join(seq(row) for row in np.asarray(m)) + "])"


def _dist(d, compartmental: bool) -> str:
    """model.to_dist."""
    mean = f"ss.days({num(d.mean_days)})"
    if d.dist == "constant":
        return f"ss.constant({mean})"
    sd = d.sd_days
    if compartmental and (d.mean_days / sd) ** 2 > MAX_STAGES:
        sd = d.mean_days / MAX_STAGES ** 0.5
    return f"ss.{'lognormal' if d.dist == 'lognormal' else 'gamma'}(mean={mean}, std=ss.days({num(sd)}))"


def _narrowed(d, compartmental: bool) -> str:
    """A note for a period whose spread a compartmental run cannot lay out."""
    if d.dist != "constant" and compartmental and (d.mean_days / d.sd_days) ** 2 > MAX_STAGES:
        return f"    # (a spread of {num(d.sd_days)} days was asked; a compartmental run lays a period out as at most {MAX_STAGES} stages, whose spread this is)"
    return ""


def _seeding(p: SimParamsV2, state: str) -> tuple[dict, dict, float]:
    """The people infectious on day 0, as a share (init) or a count (init_n) of `state`, and the share they are."""
    d = p.disease
    init, init_n = {}, {}
    if d.seed.day == 0 and d.seed.mode == "count":
        init_n[state] = num(int(d.seed.value))
        seeded = d.seed.value / p.run.n_agents
    else:                       # nobody infected at the start when the seeding is later (Starsim's default would be 1%)
        value = float(d.seed.value) if d.seed.day == 0 else 0.0
        init[state] = num(value)
        seeded = value
    return init, init_n, seeded


def _keywords(pairs: dict) -> str:
    return "dict(" + ", ".join(f"{k}={v}" for k, v in pairs.items()) + ")"


def _disease(p: SimParamsV2) -> list[str]:
    """model.make_disease, without a calibration's outcomes."""
    d = p.disease
    model = d.model
    latent, waning, deadly = model in LATENT_MODELS, model in WANING_MODELS, model in DEATH_MODELS
    immune_sis = model == "sis" and (d.sis_imm_boost > 0 or d.immune_at_start > 0)
    has_a, has_r = model == "seiar", model != "sis" or immune_sis
    compartmental = not runs_as_agents(p)
    out = ["# The disease: its states, and the transitions between them", 'S, I = ss.states("S I")']
    if latent:
        out.append('E = ss.State(name="E", label="Exposed")')
    if has_a:
        out.append('A = ss.State(name="A", label="Asymptomatic")')
    if has_r:
        out.append('R = ss.State(name="R", label="Recovered")')

    contacts_per_day = p.network.n_contacts if well_mixed(p) else 1.0
    parts = [f"beta {num(d.beta)}"] + ([f"network_beta {num(p.network.network_beta)}"] if p.network.network_beta != 1 else [])
    parts += [f"{num(p.network.n_contacts)} contacts a day"] if well_mixed(p) else []
    out.append(f'beta = ss.par(ss.peryear({num(d.beta * p.network.network_beta * contacts_per_day)}), name="beta")'
               f'    # transmission for each contact, a year{": " + " x ".join(parts) if len(parts) > 1 else ""}')
    force = "I"
    if has_a and d.rel_trans_asymp > 0:
        force += f" + {num(d.rel_trans_asymp)} * A"
    if latent and d.rel_trans_exposed > 0:
        force += f" + {num(d.rel_trans_exposed)} * E"
    rate = "beta"
    if p.network.network_type == "hybrid":                  # each layer's transmissibility relative to beta
        lb = p.network.layer_beta
        rate += f" * dict(h={num(lb.household)}, s={num(lb.school)}, w={num(lb.work)}, c={num(lb.community)})"
    rel_sus = d.rel_sus_age.as_tuple()
    if needs_ages(p) and rel_sus != (1.0, 1.0, 1.0):
        rate += f" * ss.by(age={seq([rel_sus[band_of(a)] for a in age_edges(p)])})"
    if d.rel_sus_cv > 0:
        rate += f" * ss.by(susceptibility={seq(susceptibility_levels(d.rel_sus_cv))})"
    if force != "I":
        out.append(f"force = {force}    # who passes the infection on, and how much")
        force = "force"
    if rate != "beta":
        out.append(f"rate = {rate}    # by network layer, age group or class of susceptibility")
        rate = "rate"
    transitions = {"infection": f"S >> {'E' if latent else 'I'} @ {rate} * {force}"}

    if latent:
        onset = f"{{A: {num(d.p_asymp)}, I: None}}" if has_a else "I"
        transitions["onset"] = f"E >> {onset} @ {_dist(d.dur_exp, compartmental)}"
        note = _narrowed(d.dur_exp, compartmental)
        if note:
            out.append(note.strip())
    out.append(f"dur_inf = {_dist(d.dur_inf, compartmental)}    # the infectious period{_narrowed(d.dur_inf, compartmental)}")
    if model == "sis":
        recovered = f"{{R: {num(d.sis_imm_boost)}, S: None}}" if immune_sis and d.sis_imm_boost > 0 else "S"
        transitions["recovery"] = f"I >> {recovered} @ dur_inf"
    elif deadly and (d.p_death > 0 or d.p_death_age.any_set()):
        if d.p_death_age.any_set():
            groups = [band_of(a) for a in age_edges(p)]
            death = f"ss.by(age={seq([d.death_probabilities()[g] for g in groups])})"
            survive = f"ss.by(age={seq([1 - d.death_probabilities()[g] for g in groups])})"
        else:
            death, survive = num(d.p_death), num(1 - d.p_death)
        transitions["recovery"] = f"ss.Transition(I, R, dur=dur_inf, p={survive})"
        transitions["death"] = f"ss.Transition(I, ss.dead, dur=dur_inf, p={death})"
    else:
        transitions["recovery"] = "I >> R @ dur_inf"
    if has_a:
        transitions["asymp_recovery"] = "A >> R @ dur_inf"
    if waning:
        transitions["waning"] = f"R >> S @ {_dist(d.dur_immune, compartmental)}"
        note = _narrowed(d.dur_immune, compartmental)
        if note:
            out.append(note.strip())
    elif immune_sis and d.sis_waning > 0:
        transitions["waning"] = f"R >> S @ ss.peryear({num(d.sis_waning)})"

    init, init_n, seeded = _seeding(p, "I")
    if d.immune_at_start > 0 and has_r:
        if d.immune_ages():             # by age group
            edges = age_edges(p)
            people = age_group_shares(p, edges)
            shares = [d.immune_share(lo, hi) if people[lo] > 0 else 0.0 for lo, hi in zip(edges, edges[1:] + [float("inf")])]
            if any(shares):
                init["R"] = f"ss.by(age={seq([share * (1 - seeded) for share in shares])})"
        else:
            init["R"] = num(float(d.immune_at_start) * (1 - seeded))

    states = ["S"] + (["E"] if latent else []) + ["I"] + (["A"] if has_a else []) + (["R"] if has_r else [])
    out.append("disease = ss.Disease(")
    out.append(f"    {', '.join(states)},")
    out += [f"    {name}={text}," for name, text in transitions.items()]
    if init:
        out.append(f"    init={_keywords(init)},        # the share of people in each state on day 0")
    if init_n:
        out.append(f"    init_n={_keywords(init_n)},        # the people in each state on day 0")
    out.append(f'    name="{model}",')
    out.append(")")
    if needs_ages(p):
        shares = age_group_shares(p, age_edges(p))
        body = ", ".join(f"{num(lo)}: {num(share)}" for lo, share in shares.items())
        out.append("# Age groups, each from its lowest age (in years), and the share of people in each")
        out.append(f"disease.stratify(age={{{body}}})")
    if d.rel_sus_cv > 0:
        body = ", ".join(f'"q{i + 1}": {num(1 / SUS_LEVELS)}' for i in range(SUS_LEVELS))
        out.append("# Classes of people who are more or less susceptible")
        out.append(f"disease.stratify(susceptibility={{{body}}})")
    return out


def _library_disease(p: SimParamsV2) -> list[str]:
    """model.make_library_disease at the transmission rate builder.build_library_sim sets."""
    d = p.disease
    spec = LIBRARY[d.library]
    base = library_base_r0(p)
    if not base > 0:
        raise ValueError("Starsim gives no R0 for this library disease, so its transmission rate cannot be set")
    init, init_n, seeded = _seeding(p, spec["seed_state"])
    if d.immune_at_start > 0:
        init["R"] = num(float(d.immune_at_start) * (1 - seeded))
    out = [f"# The disease: Starsim's library model, at the transmission rate that gives it an R0 of {num(d.r0_target)} here",
           f"disease = ssl.{spec['cls']}("]
    out.append(f"    beta=ss.perday({num(d.r0_target / base)}),")
    if init:
        out.append(f"    init={_keywords(init)},        # the share of people in each state on day 0")
    if init_n:
        out.append(f"    init_n={_keywords(init_n)},        # the people in each state on day 0")
    out.append(f'    name="{spec["name"]}",')
    out.append(")")
    return out


def _network(p: SimParamsV2) -> list[str]:
    """builder.build_network: the lines that set `network`, or none for well-mixed contact."""
    n = p.network
    ages = seq(list(AGE_EDGES))
    if n.network_type == "age_structured":
        head = "# Contacts by age group (children, adults, elderly): row i, column j is the contacts a day of a person in group i with people in group j"
        if any(i.type == "contact_reduction" and i.layer != "all" for i in p.interventions):
            layers = tables.source_layers(n.contacts_source, n.contacts.as_rows())
            named = [layer for layer in tables.CONTACT_LAYERS
                     if any(i.type == "contact_reduction" and i.layer != "all" and SETTINGS[i.layer] == layer for i in p.interventions)]
            rest = sum(layers[layer] for layer in tables.CONTACT_LAYERS if layer not in named)
            out = [head + ", in each setting a measure names and in the others together", "network = ["]
            out += [f'    ss.contacts(ages={ages}, matrix={matrix(layers[layer].T)}, name="{layer}"),' for layer in named]
            if len(named) < len(tables.CONTACT_LAYERS):
                out.append(f'    ss.contacts(ages={ages}, matrix={matrix(rest.T)}, name="other"),')
            return out + ["]"]
        return [head, f'network = ss.contacts(ages={ages}, matrix={matrix(np.array(n.contacts.as_rows()).T)}, name="contacts")']
    if n.network_type == "hybrid":
        contacts = dict(s=n.school_contacts, w=n.work_contacts, c=n.community_contacts)
        return ["# Households, schools, workplaces and the community: each a layer of contacts",
                "network = ssl.HybridNet(",
                f"    household_size=ss.poisson(mean={num(n.household_size)}), clustered=True,",
                f"    n_contacts=dict({', '.join(f'{k}=ss.poisson(mean={num(v)})' for k, v in contacts.items())}),",
                f"    school_ages={seq([n.school_age_min, n.school_age_max])}, work_ages={seq([n.work_age_min, n.work_age_max])},",
                ")"]
    if well_mixed(p):
        return []
    contacts = f"ss.poisson(mean={num(n.n_contacts)})" if n.contacts_dist == "poisson" else f"ss.constant({num(n.n_contacts)})"
    return ["# A random network: each person's contacts, and the days a contact lasts",
            f'network = ss.RandomNet(n_contacts={contacts}, dur=ss.days({num(n.contact_duration_days)}), name="random")']


def _people(p: SimParamsV2, n: str) -> list[str]:
    """builder.build_people: the lines that set `people`, or none for Starsim's own ages."""
    g = p.demographics
    if g.age_source == "un_wpp" and g.country:
        hist = tables.age_histogram(g.country, g.demographics_year)
        if hist is not None:
            return [f"# People with the ages of {g.country} (UN World Population Prospects): the people at each single age 0 to {tables.MAX_AGE}",
                    f"age_counts = {seq(list(hist))}",
                    f'people = ss.People({n}, age_data=pd.DataFrame({{"age": list(range({tables.MAX_AGE + 1})), "value": age_counts}}))']
    if g.age_source == "shares":
        ages, weights = [], []
        for share, (lo, hi) in zip(age_shares(p), AGE_BANDS):
            years = list(range(int(lo), int(hi)))
            ages += years
            weights += [share / len(years)] * len(years)
        span = f"list(range({ages[0]}, {ages[-1] + 1}))" if ages == list(range(ages[0], ages[-1] + 1)) else seq(ages)
        return ["# People in the scenario's shares of children, adults and elderly, evenly over the ages of each",
                f"age_weights = {repeated(weights)}",
                f'people = ss.People({n}, age_data=pd.DataFrame({{"age": {span}, "value": age_weights}}))']
    return []


def _deaths(p: SimParamsV2, agents: bool, edges) -> list[str]:
    """builder.build_deaths."""
    g = p.demographics
    mx = death_by_age(p)
    if mx is None or (not agents and not edges):
        return [f"deaths = ss.death(rate=ss.peryear({num(g.death_rate / 1000)}))    # deaths from other causes, a person a year"]
    if agents:
        return [f"# Deaths from other causes by age: of the people born, the share who die at each single age 0 to {LIFETABLE_LAST_AGE}",
                f"dying_at_age = {seq(lifetable_deaths(mx))}",
                f"deaths = ss.death(lifetable=ss.lifetable(ages=list(range({LIFETABLE_LAST_AGE + 1})), deaths=dying_at_age))"]
    rates = group_death_rates(mx, tables.age_histogram(g.country, g.demographics_year), edges)
    return ["# Deaths from other causes, a person a year, in each age group",
            f"deaths = ss.death(rate=ss.by(age=[{', '.join(f'ss.peryear({num(r)})' for r in rates)}]))"]


def _demographics(p: SimParamsV2, agents: bool, edges) -> list[str]:
    """builder.build_demographics: the lines that set `demographics`, or none."""
    g = p.demographics
    if not g.use_demographics:
        return []
    rates = [g.birth_rate]
    if g.country and p.run.sim_dur_years > 1:
        series = tables.birth_rate_series(g.country, g.demographics_year, math.ceil(p.run.sim_dur_years))
        if series:
            rates += series[1:]
    if len(rates) == 1:
        out = [f"births = ss.birth(rate=ss.peryear({num(rates[0] / 1000)}))    # births, a person a year"]
    else:
        steps = ", ".join(f"ss.days({365 * y}): ss.peryear({num(r / 1000)})" for y, r in enumerate(rates))
        out = ["# Births, a person a year, from the start of each year of the run", f"births = ss.birth(rate=ss.timeseries({{{steps}}}))"]
    return out + _deaths(p, agents, edges) + ["demographics = [births, deaths]"]


def _window(i, run_days: int) -> list[str]:
    """builder.window, as keyword arguments."""
    out = [f"start=ss.days({num(i.start_day)})"]
    if i.end_day is not None and i.end_day < run_days:
        out.append(f"stop=ss.days({num(i.end_day + 1)})")
    return out


def _age_condition(age_min, age_max) -> str | None:
    """builder.age_condition."""
    low = f"ss.person.age >= {num(age_min)}" if age_min is not None else None
    high = f"ss.person.age < {num(age_max)}" if age_max is not None else None
    if low and high:
        return f"({low}) & ({high})"
    return low or high


def _any_of(states: list[str]) -> str:
    return states[0] if len(states) == 1 else " | ".join(f"({s})" if " " in s else s for s in states)


def _cure(states: list[str], efficacy: float, split: bool) -> str:
    """builder.cure_of."""
    return "{" + ", ".join(f"{s} >> disease.S: {num(efficacy)}" if split else f"{s}: {num(efficacy)}" for s in states) + "}"


def _interventions(p: SimParamsV2, agents: bool) -> tuple[list[str], list[str]]:
    """builder.build_interventions: the lines that make each, and their names in order."""
    d = p.disease
    split = d.model == "sis" and d.sis_imm_boost > 0
    run_days = sim_days(p.run.sim_dur_years)
    library = LIBRARY.get(d.library) if d.library else None
    i_state = f"disease.{library['seed_state']}" if library else "disease.I"
    a_state = "disease.A" if library is None and d.model == "seiar" else None
    late = [(f"the seeding (day {d.seed.day})", d.seed.day)] + [(f'"{i.type}_{k}" (day {i.start_day})', i.start_day) for k, i in enumerate(p.interventions)]
    for what, day in late:
        if day > run_days:
            raise ValueError(f"the start of {what} is outside the sim (day 0 to {run_days})")
    out, names = [], []
    if d.seed.day > 0:
        how = f"capacity={num(int(d.seed.value))}" if d.seed.mode == "count" else f"coverage={num(float(d.seed.value))}"
        out += [f"# The first infections, on day {d.seed.day}",
                call("seed", "ss.Delivery", [f"disease.S >> {i_state}", f"when=ss.days({num(d.seed.day)})", 'name="seed"', how])]
        names.append("seed")
    for k, i in enumerate(p.interventions):
        name = f"{i.type}_{k}"
        named = f'name="{name}"'
        window = _window(i, run_days)
        infectious = [i_state] if (i.symptomatic_only or a_state is None) else [i_state, a_state]
        after = f", from {num(i.delay_days)} days after they become infectious" if i.delay_days > 0 else ""
        if i.type == "vaccine":
            waning = [f"waning=ss.boxcar(plateau=ss.days({num(i.protection_days)}))"] if i.protection_days else []
            vaccine = [f"efficacy={num(i.efficacy)}", f"leaky={i.leaky}"] + waning + [f'name="{name}_vaccine"']
            product = f"ss.Vaccine({', '.join(vaccine)})"
            who = _age_condition(i.age_min, i.age_max)
            who = [f"who={who}"] if who else []
            coverage = i.coverage or 0.0
            if i.kind == "routine":
                months = round(routine_age_years(i) * 12)
                at = f"ss.at_age(ss.months({months}))" if months % 12 else f"ss.at_age(ss.years({months // 12}))"
                out += [f"# Routine vaccination: {share(coverage)} of each birth cohort, on reaching the age",
                        call(name, "ss.vaccinate", [product, f"coverage={num(coverage)}", f"who={at}", named] + window)]
            elif i.end_day is not None and i.end_day <= i.start_day:
                out += [f"# A vaccination on one day: {share(coverage)} of the people eligible",
                        call(name, "ss.vaccinate", [product, f"coverage={num(coverage)}", f"when=ss.days({num(i.start_day)})"] + who + [named])]
            else:
                end = run_days if i.end_day is None else min(i.end_day, run_days)
                out += [f"# A vaccination campaign: the daily rate that reaches {share(coverage)} of the people eligible over its days",
                        call(name, "ss.vaccinate", [product, f"rate=ss.perday({num(per_day(coverage, end - i.start_day + 1).value)})"] + who + [named] + window)]
        elif i.type == "treatment":
            treated = i.coverage if i.coverage is not None else 1.0
            capacity = [f"capacity=ss.perday({num(i.capacity)})"] if i.capacity is not None else []
            states = infectious
            if i.delay_days > 0:
                states = [f"{s} & ({s}.time_in >= ss.days({num(i.delay_days)}))" for s in states]
            eligible = _any_of(states)
            cure = _cure([i_state] if a_state is None else [i_state, a_state], i.efficacy, split)
            rate = treatment_rate(treated, d.dur_inf, i.delay_days, offers_extra_day(p, i.delay_days, agents)).value
            out.append(f"# Treatment: offered each day while a person is infectious{after}, at the daily rate that treats {share(treated)} of them before they recover")
            if i.rel_trans_treated < 1:
                out.append(f"{name}_who = {eligible}")
                eligible = f"{name}_who"
            out.append(call(name, "ss.treat", [f'ss.Treatment(cure={cure}, name="{name}_product")', f"who={eligible}", f"rate=ss.perday({num(rate)})"] + capacity + [named] + window))
            if i.rel_trans_treated < 1:
                out += ["# and from then until treated or recovered they pass on less",
                        call(f"{name}_isolation", "ss.modify", ["disease.rel_trans", f"multiply={num(i.rel_trans_treated)}", f"who={eligible}", f'name="{name}_isolation"'] + window)]
                names += [name, f"{name}_isolation"]
                continue
        elif i.type == "isolation":
            during = _any_of(infectious)
            states = infectious
            if i.delay_days > 0:
                states = [f"{s} & ({s}.time_in >= ss.days({num(i.delay_days)}))" for s in states]
            rate = treatment_rate(i.coverage, d.dur_inf, i.delay_days, offers_extra_day(p, i.delay_days, agents)).value
            out += [f"# Isolation: {share(i.coverage)} of cases, each once{after}; while infectious they pass on {share(i.efficacy)} less",
                    call(f"{name}_product", "ss.Treatment", [f"efficacy=dict(transmission={num(i.efficacy)})", f"during={during}", f'name="{name}_product"']),
                    call(name, "ss.treat", [f"{name}_product", f"who={_any_of(states)}", f"rate=ss.perday({num(rate)})", named] + window)]
        elif i.type == "seasonality":
            out += ["# Seasonality: transmission rises and falls over the year",
                    call(name, "ss.modify", ["disease.pars.beta", f"multiply=ss.seasonal(amplitude={num(i.scale)}, peak={num(i.shift)})", named])]
        elif i.type == "testing":
            detected = [i_state] if a_state is None else [i_state, a_state]
            detects = "{" + ", ".join(f"{s}: {num(i.sensitivity)}" for s in detected) + "}"
            out += [f"# Testing: a round every {num(i.every_days)} days of {share(i.coverage)} of everyone; the positives are treated at once",
                    call(f"{name}_test", "ss.Diagnostic", [f"sensitivity={detects}", f"specificity={num(i.specificity)}", f'name="{name}_test"']),
                    call(name, "ss.screen", [f"{name}_test", f"coverage={num(i.coverage)}", f"when=ss.schedule(every=ss.days({num(i.every_days)}))", named] + window),
                    call(f"{name}_treatment", "ss.treat", [f'ss.Treatment(cure={_cure(detected, i.efficacy, split)}, name="{name}_cure")', f"when={name}.positive", f'name="{name}_treatment"'])]
            names += [name, f"{name}_treatment"]
            continue
        elif i.type == "transmission_reduction":
            out += [f"# {share(i.scale)} less transmission for each contact",
                    call(name, "ss.modify", ["disease.pars.beta", f"multiply={num(1 - i.scale)}", named] + window)]
        elif i.type == "contact_reduction":
            layers = LAYERS if p.network.network_type == "hybrid" else SETTINGS
            network = [f'network="{layers[i.layer]}"'] if i.layer != "all" else []
            out += [f"# {share(i.scale)} fewer contacts" + (f" in one setting ({i.layer})" if i.layer != "all" else ""),
                    call(name, "ss.modify", ["disease.pars.beta", f"multiply={num(1 - i.scale)}", named] + network + window)]
        elif i.type == "behavior_response":
            disease_name = library["name"] if library else d.model
            out += ["# People cut their contacts as more of them are infectious (behavior_multiplier, above)",
                    call(name, "ss.modify", ["disease.pars.beta", f'multiply=behavior_multiplier("{disease_name}", {num(i.scale)}, {num(i.half_prevalence)}, {num(i.memory_days)})', named] + window)]
        names.append(name)
    return out, names


def _summary(p: SimParamsV2) -> list[str]:
    """outputs.extract's headline numbers, as the script's own function."""
    d = p.disease
    library = LIBRARY.get(d.library) if d.library else None
    name = library["name"] if library else d.model
    out = ["def headline(sim):",
           '    """The numbers EpiChat shows first, in simulated people."""',
           f'    res = sim.results["{name}"]',
           "    infected = np.asarray(res.infected.values, dtype=float)        # everyone carrying the infection, on each day",
           "    new = np.asarray(res.infection.values, dtype=float)            # the new infections of each day"]
    if d.seed.day > 0:
        out.append(f"    new = new + np.asarray(sim.results.seed.delivered.values, dtype=float)     # and the people seeded on day {d.seed.day}")
    out.append(f"    new[0] += float(res.{library['seed_state'] if library else 'I'}.values[0])                            # and the people infectious at the start")
    if library:
        deaths = f'np.asarray(res["{library["deaths"]}"].values, dtype=float)'
    elif d.model in DEATH_MODELS and (d.p_death > 0 or d.p_death_age.any_set()):
        deaths = "np.asarray(res.death.values, dtype=float)"
    else:
        deaths = "np.zeros(len(new))"
    out += [f"    deaths = {deaths}        # the deaths from the disease of each day",
            "    return dict(peak_infections=int(round(infected.max())), peak_day=int(infected.argmax()),",
            "                total_infected=int(round(np.cumsum(new)[-1])), total_deaths=int(round(np.cumsum(deaths)[-1])))"]
    return out


def _count(n: float) -> str:
    return f"{int(round(n)):,}"


def results_file(about: dict) -> str:
    """The file the script saves its results to, named after the run so that two runs in one folder keep their own."""
    return f"epichat-run-{int(about['run'])}.csv" if about.get("run") else "epichat-run.csv"


def _header(p: SimParamsV2, agents: bool, seed: int, about: dict, starsim: str) -> list[str]:
    d = p.disease
    days = sim_days(p.run.sim_dur_years)
    scale = float(about.get("pop_scale") or 1.0)
    what = LIBRARY_NAMES[d.library] if d.library else f"An {MODEL_NAMES[d.model]} model"
    title = f"EpiChat run {about['run']}" if about.get("run") else "An EpiChat run"
    out = [f'"""{title} as a Starsim script{" (run made " + about["made"] + ")" if about.get("made") else ""}.', ""]
    people = f"{_count(p.run.n_agents)} simulated people" + (f" standing for {_count(p.run.n_agents * scale)}" if scale != 1 else "")
    out.append(f"{what}: {people} over {_count(days)} days, run {'as agents' if agents else 'as a compartmental model (ODE)'}.")
    kinds = list(dict.fromkeys(INTERVENTION_NAMES[i.type] for i in p.interventions))
    if kinds:
        out.append(f"Interventions: {', '.join(kinds)}.")
    out += ["",
            "To run it:",
            f"    pip install starsim=={starsim}",
            "    python <this file>",
            "",
            "The script builds the model EpiChat ran and runs it. Every value is written out: what EpiChat took from its",
            "data (a country's ages, death rates and contacts) or worked out (the share of people in each age group, the",
            "daily rate that reaches a coverage) is here as numbers, so the script needs Starsim alone. It prints the",
            f"headline numbers, saves every result by day to {results_file(about)}, and draws Starsim's own charts."]
    notes = []
    replicates = p.run.n_replicates if agents else 1
    first = int(p.run.rand_seed) if p.run.rand_seed is not None else 1
    if replicates > 1:
        which = (f"This script runs that one (random seed {seed})" if about.get("seed") is not None
                 else f"This script runs the first (random seed {seed}), so its numbers differ from those by chance")
        notes.append(f"EpiChat ran {replicates} replicates, with the random seeds {first} to {first + replicates - 1}, and drew the curve of the one in the middle "
                     f"by infections, among those where the outbreak took off. {which}; the end of the file says how to run them all.")
    shown = about.get("shown") or {}
    made_on = about.get("starsim_version")
    # The script is written as the model is built today. It gives the run's own numbers when the run was built by the same code
    # on the same Starsim (review, 2026-12-14: a run from before a change to the builder, or one stored before its version or
    # its run mode was, was promised the same numbers too).
    same = about.get("code") is not None and about.get("code") == model_code() and made_on == starsim
    # the numbers of the run this script repeats: not given when the replicate EpiChat drew is not known (a run stored before its seed was)
    numbers = all(isinstance(shown.get(key), (int, float)) and math.isfinite(shown[key]) for key in HEADLINE) and (replicates == 1 or about.get("seed") is not None)
    if numbers:
        notes.append(f"EpiChat's numbers for {'this run' if replicates == 1 else 'that replicate'}: a peak of {_count(shown['peak_infections'])} infected at once, on day {_count(shown['peak_day'])}; "
                     f"{_count(shown['total_infected'])} infections in all; {_count(shown['total_deaths'])} deaths from the disease."
                     + (f" With Starsim {starsim} this script should give the same." if same else ""))
    if made_on and made_on != starsim:
        notes.append(f"EpiChat made the run on Starsim {made_on}. This script is written for Starsim {starsim}, as EpiChat builds the model today, so its numbers can differ from the run's.")
    elif numbers and not same:
        notes.append("EpiChat's code for building the model has changed since this run was made, or the run is from before that code was recorded with it. "
                     "This script is written as EpiChat builds the model today, so its numbers can differ from the run's.")
    if p.run.calibration is not None:
        notes.append("Before the run EpiChat fitted the model to reported counts. The fitted values are the ones here; the fit is not repeated.")
    if p.run.fit is not None:
        notes.append("Before the run EpiChat fitted one value to a target outcome. The fitted value is the one here; the fit is not repeated.")
    if scale != 1:
        notes.append(f"Each simulated person stands for {scale:g} people (SCALE): the results are in simulated people, and the numbers printed are "
                     "multiplied by SCALE, as EpiChat's are.")
    for note in notes:
        out += [""] + textwrap.wrap(note, width=110)
    return out + ['"""']


def starsim_script(params, seed: int | None = None, about: dict | None = None) -> str:
    """The run of these parameters (a SimParamsV2, or anything coerce_params accepts) as a Python script for Starsim.
    seed: the random seed to run, else the scenario's (resolve_seed). about: what the header says of the run, each optional:
    "run" (its number in the conversation), "made" (the date), "pop_scale" (people for each simulated person), "starsim_version"
    (the version that ran it), "shown" (its headline numbers as EpiChat showed them: peak_infections, peak_day,
    total_infected, total_deaths), "seed" (the seed of the replicate shown, when it is known), "code" (builder.model_code()
    when the run was made).

    The parameters are the service's own, with counts in simulated people (agents): the web app, which keeps a seed count and
    a treatment's capacity in people, converts them back before it asks (web/lib/sim/scriptAbout.ts scriptParams)."""
    p = coerce_params(params)
    about = dict(about or {})
    if seed is None and about.get("seed") is not None:
        seed = int(about["seed"])
    seed = resolve_seed(p, seed)
    d = p.disease
    agents = runs_as_agents(p)
    library = LIBRARY.get(d.library) if d.library else None
    n, days = p.run.n_agents, sim_days(p.run.sim_dur_years)
    scale = float(about.get("pop_scale") or 1.0)
    starsim = version("starsim")

    if library:
        disease = _library_disease(p)
        network = []
        people = _people(p, "POPULATION" if agents else num(min(n, ODE_AGE_SAMPLE)))
        if people and not agents:
            people[0] += f" (a compartmental run takes its age groups from a sample of {_count(min(n, ODE_AGE_SAMPLE))} people)"
        edges = list(LIBRARY_AGE_EDGES[d.library])
    else:
        disease = _disease(p)
        network = _network(p)
        people = _people(p, "POPULATION") if agents else []
        edges = age_edges(p) if needs_ages(p) else None
    demographics = _demographics(p, agents, edges)
    interventions, names = _interventions(p, agents)
    behavior = any(i.type == "behavior_response" for i in p.interventions)

    lines = _header(p, agents, seed, about, starsim)
    lines += ["import matplotlib.pyplot as plt", "import numpy as np"]
    if people:
        lines.append("import pandas as pd")
    lines.append("import starsim as ss")
    if library or p.network.network_type == "hybrid":
        lines.append("import starsim.library as ssl")
    lines += ["",
              f"POPULATION = {n:_}        # simulated people",
              f"DAYS = {days}",
              f"SEED = {seed}        # the random seed" + ("" if agents else " (a compartmental model has no chance in it: every seed gives the same run)")]
    if scale != 1:
        lines.append(f"SCALE = {num(scale)}        # the people each simulated person stands for")
    if behavior:
        lines += ["", ""] + textwrap.dedent(inspect.getsource(behavior_multiplier)).rstrip().splitlines()
    lines += ["", "", "def make_sim(rand_seed=SEED):", '    """The simulation, ready to run."""']
    body = disease
    for block in (network, people, demographics, interventions):
        if block:
            body = body + [""] + block
    body += ["", "return ss.Sim(", "    disease,"]
    if network:
        body.append("    networks=network,")
    if demographics:
        body.append("    demographics=demographics,")
    if names:
        body.append(f"    interventions=[{', '.join(names)}],")
    body.append("    start=ss.days(0), stop=ss.days(DAYS), dt=ss.days(1),")
    if agents:
        body.append('    solver="abm", n_agents=POPULATION,' + (" people=people," if people else ""))
    else:
        body.append('    solver="ode", total_pop=POPULATION,' + (" people=people," if people else ""))
    body.append(f"    aging={p.demographics.use_demographics}, rand_seed=rand_seed, verbose=0, cross_deliveries={CROSS_DELIVERIES},")
    body.append(")")
    lines += [("    " + line if line else "") for block in body for part in block.split("\n") for line in comment(part)]
    lines += ["", ""] + _summary(p)

    shown = "{numbers[%r] * SCALE:,.0f}" if scale != 1 else "{numbers[%r]:,}"
    lines += ["", "",
              'if __name__ == "__main__":',
              "    sim = make_sim()",
              "    sim.run()",
              "    numbers = headline(sim)",
              f'    print(f"Peak: {shown % "peak_infections"} infected at once, on day {{numbers[\'peak_day\']}}")',
              f'    print(f"Infections in all: {shown % "total_infected"}")',
              f'    print(f"Deaths from the disease: {shown % "total_deaths"}")',
              f'    sim.to_df().to_csv("{results_file(about)}", index=False)        # every result of the run by day, in simulated people',
              f'    print("Every result by day is in {results_file(about)}")',
              "    sim.plot()        # Starsim's own charts",
              "    plt.show()"]
    replicates = p.run.n_replicates if agents else 1
    if replicates > 1:
        first = int(p.run.rand_seed) if p.run.rand_seed is not None else 1
        lines += ["",
                  f"    # The {replicates} replicates EpiChat ran:",
                  f"    # for seed in range({first}, {first + replicates}):",
                  "    #     sim = make_sim(seed)",
                  "    #     sim.run()",
                  "    #     print(seed, headline(sim))"]
    return "\n".join(lines) + "\n"
