"""A run as a Starsim script: the text of a Python file that builds the sim build_sim builds, with every value written out.

The script needs Starsim alone (and numpy, pandas and matplotlib, which it brings): what EpiChat reads from its own tables (a
country's ages, death rates and contacts) or works out (the share of people in each age group, the daily rate that reaches a
coverage, a library disease's transmission rate for its target R0) is in it as numbers. It holds the run, not what led to
it: a fit or a calibration has already moved the parameters it is written from.

This module mirrors model.py and builder.py function by function (make_disease -> _disease, build_network -> _network, and
so on), with the same expressions in the same order, so that Starsim is given the same objects. tests/test_sim_script.py runs
the script beside build_sim for every structure and compares every result of the two: a change to the builder that is not
made here fails there. Numbers are written with repr(), which Python reads back to the same float.

The script is for a reader who has neither EpiChat nor Starsim's reference open: every value in it carries a comment saying
what it is (the owner, 2026-12-14: "enough comments to explain each parameters and settings"). A value added here is added
with its comment (explained)."""
from __future__ import annotations

import inspect
import math
import textwrap
from importlib.metadata import version

import numpy as np

from epichat.params import tables
from epichat.params.migrate import coerce_params
from epichat.params.r0 import AGE_BANDS, age_shares, approx_r0
from epichat.params.registry import DEATH_MODELS, LATENT_MODELS, WANING_MODELS
from epichat.params.schema_v2 import LIBRARY_AGE_EDGES, SimParamsV2, sim_days
from epichat.params.solver import runs_as_agents, well_mixed

from .builder import (CROSS_DELIVERIES, IMPORTS, LAYERS, LIFETABLE_LAST_AGE, ODE_AGE_SAMPLE, SETTINGS, behavior_multiplier, group_death_rates,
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
# Where EpiChat's bundled tables come from (epichat/params/tables.py), named beside each table the script holds
UN_WPP = "UN World Population Prospects 2024"
PREM = {"prem_2021": "Prem et al. 2021", "prem_2017": "Prem et al. 2017"}
MAX_SOURCES, MAX_SOURCE_TEXT = 80, 600
# The states of a library disease as the chart of the people in each state names them
LIBRARY_STATES = {"covid": (("S", "Susceptible"), ("E", "Exposed"), ("INS", "Infectious, no symptoms"), ("ISy", "Infectious, with symptoms"),
                            ("ISev", "In hospital"), ("ICr", "In intensive care"), ("R", "Recovered"))}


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


def share(x: float) -> str:
    """0.6 as 60%."""
    return f"{100 * x:g}%"


def days(n) -> str:
    """1 day, 2 days."""
    return f"{n:g} day" if n == 1 else f"{n:g} days"


def plain(text, limit: int = MAX_SOURCE_TEXT) -> str:
    """A text from outside (a citation, a title, a link) as one line that can stand in a comment: what is not printable, a line
    break of any kind included, becomes a space, so nothing in it can end the comment and start a line of code."""
    kept = "".join(ch if ch.isprintable() else " " for ch in str(text))
    return " ".join(kept.split())[:limit].strip()


def contacts_origin(p: SimParamsV2) -> str:
    """Where an age-structured network's contacts came from, when that can be told from the values themselves."""
    n = p.network
    study, _, iso3 = n.contacts_source.partition(":")
    if study in PREM and tables.source_layers(n.contacts_source, n.contacts.as_rows()) is not None:
        return f" Source: the synthetic contact matrices of {PREM[study]} for {iso3.upper()}, summed to these three age groups."
    if n.contacts == type(n.contacts)():
        return " Source: EpiChat's default, values like those of the POLYMOD surveys in Europe; an assumption, not a country's own data."
    return ""


def matrix(m) -> str:
    return "np.array([" + ", ".join(seq(row) for row in np.asarray(m)) + "])"


def explained(head: str, args: list[tuple[str, str]]) -> list[str]:
    """head, an argument a line, and the closing bracket: each argument with what it is, beside it when that fits and above it
    when it does not. The script says what every value is; a reader should not need EpiChat or Starsim's reference to tell."""
    out = [head]
    for arg, note in args:
        line = f"    {arg},"
        if not note:
            out.append(line)
        elif len(line) + len(note) + 12 <= WIDTH:           # 4 for make_sim's indent, 4 before the comment, and "# " twice over
            out.append(f"{line}    # {note}")
        else:
            out += textwrap.wrap(note, width=WIDTH - 4, initial_indent="    # ", subsequent_indent="    # ")
            out.append(line)
    return out + [")"]


def _dist(d, compartmental: bool) -> str:
    """model.to_dist."""
    mean = f"ss.days({num(d.mean_days)})"
    if d.dist == "constant":
        return f"ss.constant({mean})"
    sd = d.sd_days
    if compartmental and (d.mean_days / sd) ** 2 > MAX_STAGES:
        sd = d.mean_days / MAX_STAGES ** 0.5
    return f"ss.{'lognormal' if d.dist == 'lognormal' else 'gamma'}(mean={mean}, std=ss.days({num(sd)}))"


def _period(d, compartmental: bool) -> str:
    """A period in words: its mean, and how it varies between people."""
    mean = f"a mean of {days(d.mean_days)}"
    if d.dist == "constant":
        return f"{mean}, the same for everyone"
    said = f"{mean}, varying between people as a {d.dist} distribution with a standard deviation of {days(d.sd_days)}"
    if compartmental and (d.mean_days / d.sd_days) ** 2 > MAX_STAGES:
        said += (f" (a compartmental run lays a period out as at most {MAX_STAGES} stages, so the standard deviation it runs is "
                 f"{d.mean_days / MAX_STAGES ** 0.5:.3g} days)")
    return said


def _r0(p: SimParamsV2) -> float | None:
    """EpiChat's R0 for the scenario, for a comment: None where its formula gives none."""
    try:
        r0 = float(approx_r0(p))
    except (ValueError, ZeroDivisionError, OverflowError):
        return None
    return r0 if math.isfinite(r0) and r0 > 0 else None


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


def _start(p: SimParamsV2, state: str, init: dict, init_n: dict, by_age: bool = False) -> list[tuple[str, str]]:
    """The arguments that say who is in which state on day 0, each with what it is."""
    d = p.disease
    out = []
    if init:
        said = []
        if state in init:
            said.append(f"{state}: the share of people infectious" if d.seed.day == 0 else f"{state}: nobody is infected yet (the first infections come on day {d.seed.day}, below)")
        if "R" in init:
            said.append("R: the share of people immune" + (", in each age group" if by_age else ""))
        out.append((f"init={_keywords(init)}", "on day 0, " + "; ".join(said)))
    if init_n:
        out.append((f"init_n={_keywords(init_n)}", f"on day 0, {state}: the simulated people infectious"))
    return out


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
    out = [f"# The disease, an {MODEL_NAMES[model]} model. Each person is in one of its states.",
           f'S, I = ss.states("S I")        # susceptible, and infectious{" with symptoms" if has_a else ""}']
    if latent:
        out.append('E = ss.State(name="E", label="Exposed")        # infected, not yet infectious')
    if has_a:
        out.append('A = ss.State(name="A", label="Asymptomatic")        # infectious without symptoms')
    if has_r:
        out.append('R = ss.State(name="R", label="Recovered")        # recovered and immune')

    contacts_per_day = p.network.n_contacts if well_mixed(p) else 1.0
    value = d.beta * p.network.network_beta * contacts_per_day
    scaled = f" x network_beta {num(p.network.network_beta)}" if p.network.network_beta != 1 else ""
    if well_mixed(p):
        said = (f"# Transmission (beta): the rate at which one infectious person infects others when everyone else is susceptible, by the year "
                f"({value / 365:.4g} a day). It is EpiChat's rate for each contact, {num(d.beta)} a year, x {num(p.network.n_contacts)} contacts a day{scaled}. "
                "There is no network of contacts: everyone mixes with everyone.")
    else:
        said = (f"# Transmission (beta): the rate at which the infection passes along one contact between an infectious and a susceptible person, "
                f"by the year ({value / 365:.4g} a day)" + (f". It is EpiChat's rate {num(d.beta)} a year{scaled}" if scaled else "") + ".")
    r0 = _r0(p)
    if r0 is not None:
        said += f" By EpiChat's formula it gives this scenario an R0 of about {r0:.3g}, before any intervention or immunity."
    out += ["", said, f'beta = ss.par(ss.peryear({num(value)}), name="beta")']

    force = "I"
    passers = ["the infectious (I)"]
    if has_a and d.rel_trans_asymp > 0:
        force += f" + {num(d.rel_trans_asymp)} * A"
        passers.append(f"people without symptoms (A) at {share(d.rel_trans_asymp)} of that")
    if latent and d.rel_trans_exposed > 0:
        force += f" + {num(d.rel_trans_exposed)} * E"
        passers.append(f"the exposed (E) at {share(d.rel_trans_exposed)} of that")
    rate = "beta"
    factors = []
    if p.network.network_type == "hybrid":                  # each layer's transmissibility relative to beta
        lb = p.network.layer_beta
        rate += f" * dict(h={num(lb.household)}, s={num(lb.school)}, w={num(lb.work)}, c={num(lb.community)})"
        factors.append("how easily a contact transmits in each layer, relative to beta (h household, s school, w work, c community)")
    rel_sus = d.rel_sus_age.as_tuple()
    if needs_ages(p) and rel_sus != (1.0, 1.0, 1.0):
        rate += f" * ss.by(age={seq([rel_sus[band_of(a)] for a in age_edges(p)])})"
        factors.append("the susceptibility of each age group, where 1 leaves it as it is (the age groups are set below)")
    if d.rel_sus_cv > 0:
        rate += f" * ss.by(susceptibility={seq(susceptibility_levels(d.rel_sus_cv))})"
        factors.append(f"the susceptibility of each of {SUS_LEVELS} equal classes of people, some more and some less susceptible (a coefficient of variation of {num(d.rel_sus_cv)})")
    if force != "I":
        out += [f"# Who passes the infection on: {', '.join(passers)}.", f"force = {force}"]
        force = "force"
    if rate != "beta":
        out += [f"# The rate of infection: beta times {'; times '.join(factors)}.", f"rate = {rate}"]
        rate = "rate"
    by_age = d.p_death_age.any_set()
    steps = {"infection": (f"S >> {'E' if latent else 'I'} @ {rate} * {force}",
                           f"a susceptible person is infected at this rate, and becomes {'exposed' if latent else 'infectious'}")}

    if latent:
        onset = f"{{A: {num(d.p_asymp)}, I: None}}" if has_a else "I"
        steps["onset"] = (f"E >> {onset} @ {_dist(d.dur_exp, compartmental)}",
                          f"the latent period, from infection to infectious: {_period(d.dur_exp, compartmental)}"
                          + (f"; {share(d.p_asymp)} of infections never show symptoms (A), the rest do (I)" if has_a else ""))
    out += ["", f"# The infectious period: {_period(d.dur_inf, compartmental)}.", f"dur_inf = {_dist(d.dur_inf, compartmental)}"]
    if model == "sis":
        recovered = f"{{R: {num(d.sis_imm_boost)}, S: None}}" if immune_sis and d.sis_imm_boost > 0 else "S"
        steps["recovery"] = (f"I >> {recovered} @ dur_inf",
                             f"at the end of the infectious period {share(d.sis_imm_boost)} become immune (R), the rest are susceptible again"
                             if recovered != "S" else "at the end of the infectious period a person is susceptible again")
    elif deadly and (d.p_death > 0 or d.p_death_age.any_set()):
        if d.p_death_age.any_set():
            groups = [band_of(a) for a in age_edges(p)]
            death = f"ss.by(age={seq([d.death_probabilities()[g] for g in groups])})"
            survive = f"ss.by(age={seq([1 - d.death_probabilities()[g] for g in groups])})"
        else:
            death, survive = num(d.p_death), num(1 - d.p_death)
        where = ", in each age group" if by_age else ""
        steps["recovery"] = (f"ss.Transition(I, R, dur=dur_inf, p={survive})", f"p: the share of cases who recover at the end of the infectious period{where}")
        steps["death"] = (f"ss.Transition(I, ss.dead, dur=dur_inf, p={death})", f"p: the share of cases who die of the disease at its end{where}")
    else:
        steps["recovery"] = ("I >> R @ dur_inf", "at the end of the infectious period a person recovers, immune")
    if has_a:
        steps["asymp_recovery"] = ("A >> R @ dur_inf", "people without symptoms recover after the same period, and do not die of the disease")
    if waning:
        steps["waning"] = (f"R >> S @ {_dist(d.dur_immune, compartmental)}", f"immunity is lost after {_period(d.dur_immune, compartmental)}")
    elif immune_sis and d.sis_waning > 0:
        steps["waning"] = (f"R >> S @ ss.peryear({num(d.sis_waning)})", "the rate, a year, at which immunity is lost")

    init, init_n, seeded = _seeding(p, "I")
    immune_by_age = False
    if d.immune_at_start > 0 and has_r:
        if d.immune_ages():             # by age group
            edges = age_edges(p)
            people = age_group_shares(p, edges)
            shares = [d.immune_share(lo, hi) if people[lo] > 0 else 0.0 for lo, hi in zip(edges, edges[1:] + [float("inf")])]
            if any(shares):
                init["R"] = f"ss.by(age={seq([share * (1 - seeded) for share in shares])})"
                immune_by_age = True
        else:
            init["R"] = num(float(d.immune_at_start) * (1 - seeded))

    states = ["S"] + (["E"] if latent else []) + ["I"] + (["A"] if has_a else []) + (["R"] if has_r else [])
    args = [(", ".join(states), "its states")]
    args += [(f"{name}={text}", note) for name, (text, note) in steps.items()]
    args += _start(p, "I", init, init_n, immune_by_age)
    args.append((f'name="{model}"', f'its results are sim.results["{model}"]'))
    out += [""] + explained("disease = ss.Disease(", args)
    if needs_ages(p):
        shares = age_group_shares(p, age_edges(p))
        body = ", ".join(f"{num(lo)}: {num(share)}" for lo, share in shares.items())
        out.append("# Age groups, each from its lowest age (in years), with the share of people in it: the model counts people by these groups")
        out.append(f"disease.stratify(age={{{body}}})")
    if d.rel_sus_cv > 0:
        body = ", ".join(f'"q{i + 1}": {num(1 / SUS_LEVELS)}' for i in range(SUS_LEVELS))
        out.append(f"# The {SUS_LEVELS} classes of susceptibility (q1 to q{SUS_LEVELS}, with the values above in that order), with the share of people in each")
        out.append(f"disease.stratify(susceptibility={{{body}}})")
    return out


def _library_disease(p: SimParamsV2) -> list[str]:
    """model.make_library_disease at the transmission rate builder.build_library_sim sets."""
    d = p.disease
    spec = LIBRARY[d.library]
    base = library_base_r0(p)
    if not base > 0:
        raise ValueError("Starsim gives no R0 for this library disease, so its transmission rate cannot be set")
    state = spec["seed_state"]
    init, init_n, seeded = _seeding(p, state)
    if d.immune_at_start > 0:
        init["R"] = num(float(d.immune_at_start) * (1 - seeded))
    args = [(f"beta=ss.perday({num(d.r0_target / base)})",
             f"the transmission rate, a day, that gives the model an R0 of {num(d.r0_target)} here: Starsim's R0 for it with these people is {base:.4g} at a rate of 1 a day, and is proportional to the rate")]
    args += _start(p, state, init, init_n)
    args.append((f'name="{spec["name"]}"', f'its results are sim.results["{spec["name"]}"]'))
    return [f"# The disease: Starsim's library model (ssl.{spec['cls']}), with its own states, durations and severity by age. EpiChat sets its transmission "
            "rate and who is infectious or immune at the start."] + explained(f"disease = ssl.{spec['cls']}(", args)


def _network(p: SimParamsV2) -> list[str]:
    """builder.build_network: the lines that set `network`, or none for well-mixed contact."""
    n = p.network
    ages = seq(list(AGE_EDGES))
    if n.network_type == "age_structured":
        head = ("# Contacts by age group (children, adults, elderly; ages gives the lowest age of each). In a matrix, row i, column j is the "
                "contacts a day of a person in group i with people in group j")
        origin = contacts_origin(p)
        if any(i.type == "contact_reduction" and i.layer != "all" for i in p.interventions):
            layers = tables.source_layers(n.contacts_source, n.contacts.as_rows())
            named = [layer for layer in tables.CONTACT_LAYERS
                     if any(i.type == "contact_reduction" and i.layer != "all" and SETTINGS[i.layer] == layer for i in p.interventions)]
            rest = sum(layers[layer] for layer in tables.CONTACT_LAYERS if layer not in named)
            out = [head + ". There is a matrix for each setting a measure below names, and one for the other settings together." + origin, "network = ["]
            out += [f'    ss.contacts(ages={ages}, matrix={matrix(layers[layer].T)}, name="{layer}"),' for layer in named]
            if len(named) < len(tables.CONTACT_LAYERS):
                out.append(f'    ss.contacts(ages={ages}, matrix={matrix(rest.T)}, name="other"),')
            return out + ["]"]
        return [head + "." + origin, f'network = ss.contacts(ages={ages}, matrix={matrix(np.array(n.contacts.as_rows()).T)}, name="contacts")']
    if n.network_type == "hybrid":
        contacts = dict(s=n.school_contacts, w=n.work_contacts, c=n.community_contacts)
        return ["# Contacts in four layers: households (h), schools (s), workplaces (w) and the community (c)"] + explained("network = ssl.HybridNet(", [
            (f"household_size=ss.poisson(mean={num(n.household_size)}), clustered=True",
             "the mean size of a household; clustered: a school or a workplace is a group whose members all meet"),
            (f"n_contacts=dict({', '.join(f'{k}=ss.poisson(mean={num(v)})' for k, v in contacts.items())})",
             "the mean contacts a day of a person at school, at work and in the community"),
            (f"school_ages={seq([n.school_age_min, n.school_age_max])}, work_ages={seq([n.work_age_min, n.work_age_max])}",
             "who is at school and at work: from the first age, to below the second")])
    if well_mixed(p):
        return []
    contacts = f"ss.poisson(mean={num(n.n_contacts)})" if n.contacts_dist == "poisson" else f"ss.constant({num(n.n_contacts)})"
    varies = "varying from day to day around this mean" if n.contacts_dist == "poisson" else "the same for everyone"
    return [f"# A random network. n_contacts: each person's contacts a day ({varies}); dur: the days a contact lasts before it is replaced "
            "(0: new contacts every day)",
            f'network = ss.RandomNet(n_contacts={contacts}, dur=ss.days({num(n.contact_duration_days)}), name="random")']


def _people(p: SimParamsV2, n: str) -> list[str]:
    """builder.build_people: the lines that set `people`, or none for Starsim's own ages."""
    g = p.demographics
    if g.age_source == "un_wpp" and g.country:
        hist = tables.age_histogram(g.country, g.demographics_year)
        if hist is not None:
            return [f"# People with the ages of {g.country}: the people (in thousands) at each single age 0 to {tables.MAX_AGE}. Source: {UN_WPP}, population by single year of age.",
                    f"age_counts = {seq(list(hist))}",
                    f'people = ss.People({n}, age_data=pd.DataFrame({{"age": list(range({tables.MAX_AGE + 1})), "value": age_counts}}))']
    if g.age_source == "shares":
        ages, weights = [], []
        for share, (lo, hi) in zip(age_shares(p), AGE_BANDS):
            years = list(range(int(lo), int(hi)))
            ages += years
            weights += [share / len(years)] * len(years)
        span = f"list(range({ages[0]}, {ages[-1] + 1}))" if ages == list(range(ages[0], ages[-1] + 1)) else seq(ages)
        return ["# People in the scenario's shares of children, adults and elderly, evenly over the ages of each: the weight of each single age",
                f"age_weights = {repeated(weights)}",
                f'people = ss.People({n}, age_data=pd.DataFrame({{"age": {span}, "value": age_weights}}))']
    return []


def _deaths(p: SimParamsV2, agents: bool, edges) -> list[str]:
    """builder.build_deaths."""
    g = p.demographics
    mx = death_by_age(p)
    if mx is None or (not agents and not edges):
        return [f"# Deaths from other causes: {g.death_rate:g} a year for each 1,000 people, written for one person",
                f"deaths = ss.death(rate=ss.peryear({num(g.death_rate / 1000)}))"]
    if agents:
        return [f"# Deaths from other causes by age: of the people born, the share who die at each single age 0 to {LIFETABLE_LAST_AGE}, worked out from {g.country}'s "
                f"death rates by age. Source: {UN_WPP}.",
                f"dying_at_age = {seq(lifetable_deaths(mx))}",
                f"deaths = ss.death(lifetable=ss.lifetable(ages=list(range({LIFETABLE_LAST_AGE + 1})), deaths=dying_at_age))"]
    rates = group_death_rates(mx, tables.age_histogram(g.country, g.demographics_year), edges)
    return [f"# Deaths from other causes in each age group: the deaths a year for one person, from {g.country}'s death rates by age. Source: {UN_WPP}.",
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
        out = [f"# Births: {rates[0]:g} a year for each 1,000 people, written for one person",
               f"births = ss.birth(rate=ss.peryear({num(rates[0] / 1000)}))"]
    else:
        steps = ", ".join(f"ss.days({365 * y}): ss.peryear({num(r / 1000)})" for y, r in enumerate(rates))
        out = [f"# Births: the births a year for one person, from the day each year of the run starts. The first is the scenario's; the later years are "
               f"{g.country}'s projected crude birth rates. Source: {UN_WPP}.",
               f"births = ss.birth(rate=ss.timeseries({{{steps}}}))"]
    return out + _deaths(p, agents, edges) + ["demographics = [births, deaths]"]


def _window(i, run_days: int) -> list[tuple[str, str]]:
    """builder.window, as keyword arguments, each with what it is."""
    out = [(f"start=ss.days({num(i.start_day)})", f"from day {i.start_day}")]
    if i.end_day is not None and i.end_day < run_days:
        out.append((f"stop=ss.days({num(i.end_day + 1)})", f"through day {i.end_day}: stop is the first day without it"))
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
        how = ((f"capacity={num(int(d.seed.value))}", "this many simulated people") if d.seed.mode == "count"
               else (f"coverage={num(float(d.seed.value))}", "this share of them"))
        out += [f"# The first infections, on day {d.seed.day}"] + explained("seed = ss.Delivery(", [
            (f"disease.S >> {i_state}", "susceptible people become infectious"), (f"when=ss.days({num(d.seed.day)})", "on this day"), ('name="seed"', ""), how])
        names.append("seed")
    if d.imports_per_day > 0:
        out += ["# Infections brought in from outside, every day of the run"] + explained("imports = ss.Event(", [
            (f"disease.S >> {i_state}", "susceptible people become infectious, with no source in the population"),
            (f"n={num(float(d.imports_per_day))}", "this many simulated people each time (below 1: one every so many times)"),
            ("when=ss.schedule(every=ss.days(1))", "every day of the run"), (f'name="{IMPORTS}"', "")])
        names.append("imports")        # the variable; the sim knows it as IMPORTS
    for k, i in enumerate(p.interventions):
        name = f"{i.type}_{k}"
        named = (f'name="{name}"', "its name in the sim")
        window = _window(i, run_days)
        infectious = [i_state] if (i.symptomatic_only or a_state is None) else [i_state, a_state]
        cases = "infectious people" + ("" if a_state is None else " with symptoms" if i.symptomatic_only else ", with or without symptoms")
        cases += f", from {days(i.delay_days)} after they become infectious" if i.delay_days > 0 else ""
        cured = "they are susceptible again" if split or d.model == "sis" else "their infection ends at once"
        if out:
            out.append("")
        if i.type == "vaccine":
            waning = [f"waning=ss.boxcar(plateau=ss.days({num(i.protection_days)}))"] if i.protection_days else []
            vaccine = [f"efficacy={num(i.efficacy)}", f"leaky={i.leaky}"] + waning + [f'name="{name}_vaccine"']
            protects = (f"leaky: every vaccinated person keeps {share(1 - i.efficacy)} of their susceptibility" if i.leaky
                        else f"not leaky: {share(i.efficacy)} of the people vaccinated are fully protected, the rest not at all")
            lasts = f"waning: the protection lasts {days(i.protection_days)}, then ends" if i.protection_days else "the protection does not wane"
            product = (f"ss.Vaccine({', '.join(vaccine)})", f"the vaccine. efficacy: its protection against infection (1 is full); {protects}; {lasts}")
            who = _age_condition(i.age_min, i.age_max)
            who = [(f"who={who}", "the ages vaccinated")] if who else []
            coverage = i.coverage or 0.0
            if i.kind == "routine":
                months = round(routine_age_years(i) * 12)
                at = f"ss.at_age(ss.months({months}))" if months % 12 else f"ss.at_age(ss.years({months // 12}))"
                out += ["# Routine vaccination"] + explained(f"{name} = ss.vaccinate(", [
                    product, (f"coverage={num(coverage)}", "the share of each birth cohort vaccinated"), (f"who={at}", "on reaching this age"), named] + window)
            elif i.end_day is not None and i.end_day <= i.start_day:
                out += ["# A vaccination on one day"] + explained(f"{name} = ss.vaccinate(", [
                    product, (f"coverage={num(coverage)}", "the share of the people eligible who are vaccinated"), (f"when=ss.days({num(i.start_day)})", "on this day")] + who + [named])
            else:
                end = run_days if i.end_day is None else min(i.end_day, run_days)
                out += ["# A vaccination campaign"] + explained(f"{name} = ss.vaccinate(", [
                    product, (f"rate=ss.perday({num(per_day(coverage, end - i.start_day + 1).value)})",
                              f"the share of the people eligible vaccinated each day: over the campaign's {end - i.start_day + 1} days it reaches {share(coverage)} of them")]
                    + who + [named] + window)
        elif i.type == "treatment":
            treated = i.coverage if i.coverage is not None else 1.0
            capacity = [(f"capacity=ss.perday({num(i.capacity)})", "at most this many simulated people treated a day")] if i.capacity is not None else []
            states = infectious
            if i.delay_days > 0:
                states = [f"{s} & ({s}.time_in >= ss.days({num(i.delay_days)}))" for s in states]
            eligible = _any_of(states)
            cure = _cure([i_state] if a_state is None else [i_state, a_state], i.efficacy, split)
            rate = treatment_rate(treated, d.dur_inf, i.delay_days, offers_extra_day(p, i.delay_days, agents)).value
            out.append("# Treatment")
            if i.rel_trans_treated < 1:
                out += [f"# who is offered it: {cases}", f"{name}_who = {eligible}"]
                eligible = f"{name}_who"
            out += explained(f"{name} = ss.treat(", [
                (f'ss.Treatment(cure={cure}, name="{name}_product")', f"cure: the share of the people treated who are cured ({cured})"),
                (f"who={eligible}", f"who is offered it: {cases}" if i.rel_trans_treated >= 1 else "who is offered it (above)"),
                (f"rate=ss.perday({num(rate)})", f"the share of them treated each day: the rate that treats {share(treated)} of cases before they recover")]
                + capacity + [named] + window)
            if i.rel_trans_treated < 1:
                out += ["# and from when treatment is offered until treated or recovered, a person passes on less, as if isolated"]
                out += explained(f"{name}_isolation = ss.modify(", [
                    ("disease.rel_trans", "how much a person passes on"), (f"multiply={num(i.rel_trans_treated)}", "is multiplied by this"),
                    (f"who={eligible}", "for the same people"), (f'name="{name}_isolation"', "")] + window)
                names += [name, f"{name}_isolation"]
                continue
        elif i.type == "isolation":
            during = _any_of(infectious)
            states = infectious
            if i.delay_days > 0:
                states = [f"{s} & ({s}.time_in >= ss.days({num(i.delay_days)}))" for s in states]
            rate = treatment_rate(i.coverage, d.dur_inf, i.delay_days, offers_extra_day(p, i.delay_days, agents)).value
            out += ["# Isolation"] + explained(f"{name}_product = ss.Treatment(", [
                (f"efficacy=dict(transmission={num(i.efficacy)})", f"an isolated person passes on {share(i.efficacy)} less"),
                (f"during={during}", "for as long as they are infectious"), (f'name="{name}_product"', "")])
            out += explained(f"{name} = ss.treat(", [
                (f"{name}_product", ""), (f"who={_any_of(states)}", f"who is isolated: {cases}"),
                (f"rate=ss.perday({num(rate)})", f"the share of them isolated each day: the rate that isolates {share(i.coverage)} of cases before they recover"),
                named] + window)
        elif i.type == "seasonality":
            out += ["# Seasonality: transmission rises and falls over the year"] + explained(f"{name} = ss.modify(", [
                ("disease.pars.beta", "transmission (beta)"),
                (f"multiply=ss.seasonal(amplitude={num(i.scale)}, peak={num(i.shift)})",
                 f"is multiplied by a yearly cycle. amplitude: its size around 1, so between {num(round(1 - i.scale, 6))} and {num(round(1 + i.scale, 6))}; "
                 "peak: the fraction of a year, from day 0, at which it is highest"),
                named])
        elif i.type == "testing":
            detected = [i_state] if a_state is None else [i_state, a_state]
            detects = "{" + ", ".join(f"{s}: {num(i.sensitivity)}" for s in detected) + "}"
            out += ["# Testing, and treatment of those who test positive"] + explained(f"{name}_test = ss.Diagnostic(", [
                (f"sensitivity={detects}", "the chance that an infectious person tests positive"),
                (f"specificity={num(i.specificity)}", "the chance that a person who is not infectious tests negative"), (f'name="{name}_test"', "")])
            out += explained(f"{name} = ss.screen(", [
                (f"{name}_test", ""), (f"coverage={num(i.coverage)}", "the share of everyone tested in each round"),
                (f"when=ss.schedule(every=ss.days({num(i.every_days)}))", f"a round of tests every {days(i.every_days)}"), named] + window)
            out += explained(f"{name}_treatment = ss.treat(", [
                (f'ss.Treatment(cure={_cure(detected, i.efficacy, split)}, name="{name}_cure")', f"cure: the share of the people treated who are cured ({cured})"),
                (f"when={name}.positive", "given at once to everyone who tests positive"), (f'name="{name}_treatment"', "")])
            names += [name, f"{name}_treatment"]
            continue
        elif i.type == "transmission_reduction":
            out += ["# Less transmission for each contact"] + explained(f"{name} = ss.modify(", [
                ("disease.pars.beta", "transmission (beta)"), (f"multiply={num(1 - i.scale)}", f"is multiplied by this: {share(i.scale)} less"), named] + window)
        elif i.type == "contact_reduction":
            layers = LAYERS if p.network.network_type == "hybrid" else SETTINGS
            network = [(f'network="{layers[i.layer]}"', f"in one layer of the contacts only: {i.layer}")] if i.layer != "all" else []
            out += ["# Fewer contacts"] + explained(f"{name} = ss.modify(", [
                ("disease.pars.beta", "transmission (beta), which counts the contacts"),
                (f"multiply={num(1 - i.scale)}", f"is multiplied by this: {share(i.scale)} fewer contacts"), named] + network + window)
        elif i.type == "behavior_response":
            disease_name = library["name"] if library else d.model
            out += ["# People cut their contacts as more of them are infectious (behavior_multiplier, above)"] + explained(f"{name} = ss.modify(", [
                ("disease.pars.beta", "transmission (beta), which counts the contacts"),
                (f'multiply=behavior_multiplier("{disease_name}", {num(i.scale)}, {num(i.half_prevalence)}, {num(i.memory_days)})',
                 f"is multiplied each day by 1 - {num(i.scale)} x P / ({num(i.half_prevalence)} + P), where P is the share of people infectious, averaged over the last "
                 f"{days(i.memory_days)}: the largest cut is {share(i.scale)}, and half of it applies when P is {share(i.half_prevalence)}"),
                named] + window)
        names.append(name)
    return out, names


def _summary(p: SimParamsV2) -> list[str]:
    """outputs.extract's headline numbers, as the script's own function."""
    d = p.disease
    library = LIBRARY.get(d.library) if d.library else None
    name = library["name"] if library else d.model
    out = ["def daily(sim):",
           '    """The run by day, in simulated people: everyone carrying the infection, the new infections, and the deaths from the disease."""',
           f'    res = sim.results["{name}"]',
           "    infected = np.asarray(res.infected.values, dtype=float)        # everyone carrying the infection, on each day",
           # a copy: the people infectious at the start are added to it below, and the sim's own results must stay as they are
           # (np.asarray gave the sim's array itself, so headline() changed what sim.to_df() then saved, and a second call added again)
           "    new = np.array(res.infection.values, dtype=float)              # the new infections of each day (a copy: the sim's results stay as they are)"]
    if d.seed.day > 0:
        out.append(f"    new = new + np.asarray(sim.results.seed.delivered.values, dtype=float)     # and the people seeded on day {d.seed.day}")
    if d.imports_per_day > 0:
        out.append(f"    new = new + np.asarray(sim.results.{IMPORTS}.delivered.values, dtype=float)  # and the infections brought in from outside")
    out.append(f"    new[0] += float(res.{library['seed_state'] if library else 'I'}.values[0])                            # and the people infectious at the start")
    if library:
        deaths = f'np.asarray(res["{library["deaths"]}"].values, dtype=float)'
    elif d.model in DEATH_MODELS and (d.p_death > 0 or d.p_death_age.any_set()):
        deaths = "np.asarray(res.death.values, dtype=float)"
    else:
        deaths = "np.zeros(len(new))"
    out += [f"    deaths = {deaths}        # the deaths from the disease of each day",
            "    return infected, new, deaths",
            "", "",
            "def headline(sim):",
            '    """The numbers EpiChat shows first, in simulated people."""',
            "    infected, new, deaths = daily(sim)",
            "    return dict(peak_infections=int(round(infected.max())), peak_day=int(infected.argmax()),",
            "                total_infected=int(round(np.cumsum(new)[-1])), total_deaths=int(round(np.cumsum(deaths)[-1])))"]
    return out


def _charts(p: SimParamsV2, about: dict) -> list[str]:
    """The script's own plot(): the four views of a run EpiChat draws first (currently infected, the people in each state, the
    new infections a day, the running totals), with matplotlib, in people. Starsim's sim.plot() draws every result of the
    sim, in simulated people and under Starsim's names; this one is the run as EpiChat shows it."""
    d = p.disease
    library = LIBRARY.get(d.library) if d.library else None
    name = library["name"] if library else d.model
    scale = float(about.get("pop_scale") or 1.0)
    if library:
        states = LIBRARY_STATES[d.library]
        deadly = True
    else:
        immune_sis = d.model == "sis" and (d.sis_imm_boost > 0 or d.immune_at_start > 0)
        has_a = d.model == "seiar"
        states = ((("S", "Susceptible"),) + ((("E", "Exposed"),) if d.model in LATENT_MODELS else ())
                  + (("I", "Infectious, with symptoms" if has_a else "Infectious"),) + ((("A", "Infectious, no symptoms"),) if has_a else ())
                  + ((("R", "Recovered"),) if d.model != "sis" or immune_sis else ()))
        deadly = d.model in DEATH_MODELS and (d.p_death > 0 or d.p_death_age.any_set())
    title = f"EpiChat run {int(about['run'])}" if about.get("run") else "An EpiChat run"
    people = "np.asarray(values, dtype=float) * SCALE" if scale != 1 else "np.asarray(values, dtype=float)"
    out = ["def plot(sim):",
           '    """The run as EpiChat draws it first: currently infected, the people in each state, the new infections a day, and the',
           f'    running totals, {"in people (simulated people x SCALE)" if scale != 1 else "in people"}. Returns the figure. (sim.plot() draws every result, as Starsim names them.)"""',
           f'    res = sim.results["{name}"]',
           "    infected, new, deaths = daily(sim)",
           f"    people = lambda values: {people}",
           "    days = np.arange(len(infected))",
           "    fig, axes = plt.subplots(2, 2, figsize=(11, 7), sharex=True)",
           "",
           "    ax = axes[0, 0]",
           '    ax.plot(days, people(infected), color="tab:red")',
           '    ax.set_title("Currently infected")',
           "",
           "    ax = axes[0, 1]",
           f"    for state, label in {tuple(states)!r}:",
           "        ax.plot(days, people(res[state].values), label=label)",
           '    ax.set_title("People in each state")',
           "    ax.legend(fontsize=8)",
           "",
           "    ax = axes[1, 0]",
           '    ax.plot(days, people(new), color="tab:orange")',
           '    ax.set_title("New infections a day")',
           "",
           "    ax = axes[1, 1]",
           '    ax.plot(days, people(np.cumsum(new)), label="Infections")']
    if deadly:
        out.append('    ax.plot(days, people(np.cumsum(deaths)), label="Deaths from the disease")')
    out += ['    ax.set_title("Running totals")',
            "    ax.legend(fontsize=8)",
            "",
            "    for ax in axes.flat:",
            '        ax.set_ylabel("People")',
            "        ax.set_ylim(bottom=0)",
            '        ax.ticklabel_format(style="plain", axis="y")        # 1,000,000 as 1000000, not 1e6',
            "        ax.grid(alpha=0.3)",
            "    for ax in axes[1]:",
            '        ax.set_xlabel("Day")',
            f'    fig.suptitle("{title}")',
            "    fig.tight_layout()",
            "    return fig"]
    return out


def _count(n: float) -> str:
    return f"{int(round(n)):,}"


def results_file(about: dict, kind: str = "csv") -> str:
    """The file the script saves its results (csv) or its charts (png) to, named after the run so that two runs in one folder
    keep their own."""
    return f"epichat-run-{int(about['run'])}.{kind}" if about.get("run") else f"epichat-run.{kind}"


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
            f"headline numbers, saves every result by day to {results_file(about)}, and draws the charts EpiChat shows first (plot,",
            f"saved to {results_file(about, 'png')})."]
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


def _sources(about: dict) -> list[str]:
    """The comment that says where the run's values came from, as the web app recorded it with the run: the data it fetched
    (public sources and bundled tables), the literature references chosen, and the values of EpiChat's disease database, each
    with its citation. Nothing when the caller says nothing of sources (a script written without a stored run)."""
    if about.get("sources") is None:
        return []
    rows = []
    for item in list(about["sources"])[:MAX_SOURCES]:
        kind, what, value, source = (plain(item.get(key) or "", 160 if key != "source" else MAX_SOURCE_TEXT) for key in ("kind", "what", "value", "source"))
        if what and source:
            rows.append((kind or "Source", f"{what}{': ' + value if value else ''}. {source}"))
    if not rows:
        return ["# Where the values came from: EpiChat recorded no data source or reference for this run. Its values were set in the conversation, or are "
                "EpiChat's defaults and assumptions.", ""]
    out = ["# Where the values came from, as EpiChat recorded it for this run"]
    for kind in dict.fromkeys(kind for kind, _ in rows):
        out += ["#", f"# {kind}:"]
        for text in (text for k, text in rows if k == kind):
            out += textwrap.wrap(text, width=WIDTH - 4, initial_indent="#   - ", subsequent_indent="#     ", break_long_words=False, break_on_hyphens=False)
    out += ["#"] + textwrap.wrap("A value not listed here was set in the conversation, is one of EpiChat's defaults or assumptions, or was found by a fit. "
                                 "A table the script holds (ages, death rates, contacts) names its source where it stands.", width=WIDTH - 4, initial_indent="# ", subsequent_indent="# ")
    return out + [""]


def starsim_script(params, seed: int | None = None, about: dict | None = None) -> str:
    """The run of these parameters (a SimParamsV2, or anything coerce_params accepts) as a Python script for Starsim.
    seed: the random seed to run, else the scenario's (resolve_seed). about: what the header says of the run, each optional:
    "run" (its number in the conversation), "made" (the date), "pop_scale" (people for each simulated person), "starsim_version"
    (the version that ran it), "shown" (its headline numbers as EpiChat showed them: peak_infections, peak_day,
    total_infected, total_deaths), "seed" (the seed of the replicate shown, when it is known), "code" (builder.model_code()
    when the run was made), "sources" (where the values came from: a list of kind, what, value and source, written as comments
    and never as code; see plain).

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
    lines += [""] + _sources(about) if about.get("sources") is not None else []
    lines += ["import matplotlib.pyplot as plt", "import numpy as np"]
    if people:
        lines.append("import pandas as pd")
    lines.append("import starsim as ss")
    if library or p.network.network_type == "hybrid":
        lines.append("import starsim.library as ssl")
    lines += ["",
              f"POPULATION = {n:_}        # the simulated people" + (" (agents)" if agents else ""),
              f"DAYS = {days}        # the days the run covers, from day 0",
              f"SEED = {seed}        # the random seed: another seed gives another run of the same scenario" if agents
              else f"SEED = {seed}        # the random seed (a compartmental model has no chance in it: every seed gives the same run)"]
    if scale != 1:
        lines.append(f"SCALE = {num(scale)}        # the people each simulated person stands for: multiply a result by it for people")
    if behavior:
        lines += ["", ""] + textwrap.dedent(inspect.getsource(behavior_multiplier)).rstrip().splitlines()
    lines += ["", "", "def make_sim(rand_seed=SEED):", '    """The simulation, ready to run. Durations are in days; a rate says its own unit (ss.perday, ss.peryear)."""']
    body = disease
    for block in (network, people, demographics, interventions):
        if block:
            body = body + [""] + block
    args = [("disease", "")]
    if network:
        args.append(("networks=network", "the contacts"))
    if demographics:
        args.append(("demographics=demographics", "births, and deaths from other causes"))
    if names:
        args.append((f"interventions=[{', '.join(names)}]", "in the order they act each day"))
    args.append(("start=ss.days(0), stop=ss.days(DAYS), dt=ss.days(1)", "from day 0 to day DAYS, a day at a time"))
    with_people = ", people=people" if people else ""
    if agents:
        args.append((f'solver="abm", n_agents=POPULATION{with_people}', "as agents: each simulated person is followed, and chance plays its part"))
    else:
        args.append((f'solver="ode", total_pop=POPULATION{with_people}', "as a compartmental model: the people in each state are counted, with no chance"))
    args += [(f"aging={p.demographics.use_demographics}", "people grow older during the run" if p.demographics.use_demographics else "ages stay as they are on day 0"),
             ("rand_seed=rand_seed", "the random seed: SEED, unless make_sim is given another"),
             ("verbose=0", "print no progress"),
             (f"cross_deliveries={CROSS_DELIVERIES}", "keep the results by every group the model has, a vaccine's included")]
    body += [""] + explained("return ss.Sim(", args)
    lines += [("    " + line if line else "") for block in body for part in block.split("\n") for line in comment(part)]
    lines += ["", ""] + _summary(p) + ["", ""] + _charts(p, about)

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
              "    fig = plot(sim)        # the charts EpiChat shows first; sim.plot() draws every result, as Starsim names them",
              f'    fig.savefig("{results_file(about, "png")}", dpi=150)',
              f'    print("The charts are in {results_file(about, "png")}")',
              "    plt.show()"]
    replicates = p.run.n_replicates if agents else 1
    if replicates > 1:
        first = int(p.run.rand_seed) if p.run.rand_seed is not None else 1
        lines += ["",
                  f"    # The {replicates} replicates EpiChat ran:",
                  f"    # for seed in range({first}, {first + replicates}):",
                  "    #     sim = make_sim(seed)",
                  "    #     sim.run()",
                  "    #     print(seed, headline(sim))",
                  "    #     plot(sim)",
                  "    # plt.show()"]
    return "\n".join(lines) + "\n"
