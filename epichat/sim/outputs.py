"""Series and stats from a finished sim. Counts are people (fractional when the run is an ODE); n_infected is everyone carrying the
infection (Starsim's `infected`), n_infectious those who transmit; deaths are the disease's own, with the all-causes pair only when demographics are on. Starsim records each stock at
the start of each day (day 0 is the initial state) and each flow over the day."""
from __future__ import annotations

import math
import re

import numpy as np
import starsim as ss

from epichat.params.r0 import r0_is_approximate
from epichat.params.registry import LATENT_MODELS, WANING_MODELS
from epichat.params.solver import needs_agents

from .builder import IMPORTS, build_sim
from .model import LIBRARY, MAX_STAGES

BIRTHS_SHARE = 0.05        # births over the run above this share of the starting population make the total infections per person
SERIES_KEYS = ("n_susceptible", "n_exposed", "n_infectious", "n_infected", "n_asymptomatic", "n_recovered",
               "new_infections", "cum_infections", "new_deaths", "cum_deaths", "new_deaths_all", "cum_deaths_all",
               "n_hospital", "n_icu", "new_hospital", "new_icu")       # the last four: a library disease with a severity chain


def _values(result) -> np.ndarray:
    return np.asarray(result.values, dtype=float)


def _floats(x) -> list[float]:
    return [float(v) for v in x]


def delayed_seeds(sim: ss.Sim) -> np.ndarray:
    """The people a delayed seeding infected, by day (zeros without one)."""
    npts = len(sim.results[sim.diseases[0].name].S)
    return _values(sim.results.seed.delivered) if "seed" in sim.results else np.zeros(npts)


def imported(sim: ss.Sim) -> np.ndarray:
    """The people who brought the infection in from outside, by day (disease.imports_per_day; zeros without it)."""
    npts = len(sim.results[sim.diseases[0].name].S)
    return _values(sim.results[IMPORTS].delivered) if IMPORTS in sim.results else np.zeros(npts)


def seed_state(sim: ss.Sim) -> str:
    """The state the seeds enter: I, or a library disease's first infectious state."""
    spec = next((s for s in LIBRARY.values() if s["name"] == sim.diseases[0].name), None)
    return spec["seed_state"] if spec else "I"


def seeds(sim: ss.Sim) -> tuple[float, float]:
    """The day-0 seeds (the infectious at the start) and every seed, adding the delayed ones."""
    res = sim.results[sim.diseases[0].name]
    day0 = float(res[seed_state(sim)].values[0])
    return day0, day0 + float(delayed_seeds(sim).sum())


def model_r0(params) -> float | None:
    """Starsim's R0 for the scenario before any intervention (the sim is built without them; since 4.0.0 Starsim's R0() leaves
    them out itself). None on the hybrid network and with Poisson or lasting contacts: Starsim's R0() is the well-mixed one (it refuses the
    hybrid network), which is not theirs."""
    if r0_is_approximate(params):
        return None
    try:
        sim = build_sim(params.model_copy(update={"interventions": []})).init()
        return float(sim.diseases[0].R0())      # on the scenario's own age groups: a fraction of a second since Starsim 4.0.0 (its issue 1641)
    except Exception:
        return None


def behavior_factors(infectious: np.ndarray, alive: np.ndarray, response) -> np.ndarray:
    """The behavior response's multiplier on each day it acts, from the share infectious (builder.behavior_multiplier's formula)."""
    share = infectious / np.maximum(alive, 1.0)
    m = int(response.memory_days)
    mean = np.array([share[max(0, t - m + 1):t + 1].mean() for t in range(len(share))])
    factors = 1.0 - response.scale * mean / (response.half_prevalence + mean)
    days = np.arange(len(share))
    inside = (days >= response.start_day) & ((days <= response.end_day) if response.end_day is not None else True)
    return np.where(inside, factors, 1.0)


# What Starsim's Rt() takes a day, about, in milliseconds: a base, and for each group a part and so much a compartment (the
# stages of the periods); a library disease takes RT_LIBRARY times that. Measured 2026-12-11 on one efficiency core, with 24
# compartments: 1.6 for 1 group, 3.3 for 3, 9 for 9, 21 for 18, 41 for 40; with 102 compartments and 3 groups 7 to 13; the
# COVID-19 library model (7 compartments, 6 groups) 11, and 23 with births.
RT_DAY_MS = (1.5, 0.6, 0.02)
RT_LIBRARY = 2.5
LIBRARY_COMPARTMENTS = 7     # the COVID-19 library model's states
RT_SPLIT_SECONDS = 6.0   # the most a model split into groups may be expected to take for its Rt: a year of 9 age groups takes 4
RT_MAX_STEP = 4          # the most days between the days Rt is worked out on evenly, the rest joined by straight lines
RT_LONG_STEP = 22        # beyond RT_MAX_STEP the days are spread (rt_days): one in so many, at most; more and the run has no Rt
RT_EDGE_DAYS = (-1, 0, 1, 2)   # around the day a measure starts or ends Rt is worked out on each day, so its jump stays a jump


def compartments(params) -> int:
    """About how many compartments a group has in the model as an ODE: the states, with a period laid out as its stages."""
    d = params.disease
    if d.library is not None:
        return LIBRARY_COMPARTMENTS

    def stages(period) -> int:
        if period is None:
            return 0
        if period.dist == "constant":
            return int(min(MAX_STAGES, max(1, round(period.mean_days))))
        return int(min(MAX_STAGES, max(1, round((period.mean_days / period.sd_days) ** 2)))) if period.sd_days else 1

    infectious = stages(d.dur_inf) * (2 if d.model == "seiar" else 1)
    return 2 + infectious + (stages(d.dur_exp) if d.model in LATENT_MODELS else 0) + (stages(d.dur_immune) if d.model in WANING_MODELS else 0)


def rt_seconds(days: int, groups: int, params) -> float:
    """About what Starsim's Rt() takes for a run of so many days of the scenario's model in so many groups."""
    a_day = RT_DAY_MS[0] + groups * (RT_DAY_MS[1] + RT_DAY_MS[2] * compartments(params))
    return days * a_day * (RT_LIBRARY if params.disease.library is not None else 1.0) / 1000.0


def rt_step(days: int, groups: int, params) -> int | None:
    """One day in how many Rt is worked out on so that it takes about RT_SPLIT_SECONDS at most: 1 (each day) for a model with no
    groups or one that is quick enough; up to RT_MAX_STEP, every so many days (test run of 2026-12-11: a campaign for the
    under-fives on nine age groups is 18 groups, 8 seconds a year, and had no Rt view); up to RT_LONG_STEP, as many days as
    that leaves, spread over the run (rt_days; manual testing, 2026-12-15: ten years of influenza in nine age groups would
    take a minute day by day and had no Rt view); None where even that takes longer."""
    if groups <= 1 or days <= 0:
        return 1
    step = math.ceil(rt_seconds(days, groups, params) / RT_SPLIT_SECONDS)
    return max(1, step) if step <= RT_LONG_STEP else None


def _path(series, days: int) -> np.ndarray | None:
    """How far a series (by day, or by day and group) has moved by each day, as a share of all it moves over the run; None for
    one that does not move, is shorter than the run, or is not finite."""
    values = np.asarray(series, dtype=float)
    if values.ndim not in (1, 2) or len(values) < days or days < 2:
        return None
    steps = np.abs(np.diff(values[:days], axis=0))
    moved = np.concatenate([[0.0], np.cumsum(steps.sum(axis=1) if steps.ndim == 2 else steps)])
    return moved / moved[-1] if np.isfinite(moved[-1]) and moved[-1] > 0 else None


def rt_days(days: int, step: int, params, moves=None) -> np.ndarray:
    """The days Rt is worked out on: every step-th and the last, and each day around the start and the end of a measure and
    around the days a vaccine's protection ends. Beyond RT_MAX_STEP, given what Rt moves with (moves: series by day, or by
    day and group; rt_moves), the same number of days is spread instead: half evenly (every 2 x step days, which a yearly
    cycle needs: 44 days at most, 7% of its amplitude between two of them), half where those series move. Measured
    2026-12-15 on ten years of nine age groups against Rt day by day: influenza (R0 1.28) within 0.001 either way; a
    measles-like epidemic (R0 15, births), whose Rt falls from 17 to under 1 in a week, within 0.03 spread and 1.4 evenly,
    with the day it crosses 1 five days late."""
    paths = [path for path in (_path(series, days) for series in (moves or [])) if path is not None] if step > RT_MAX_STEP else []
    if paths:
        keep = set(range(0, days, 2 * step)) | {days - 1}
        moved = np.sum(paths, axis=0)
        keep.update(int(d) for d in np.searchsorted(moved, np.linspace(0.0, moved[-1], max(2, days // (2 * step)))))
    else:
        keep = set(range(0, days, step)) | {days - 1}
    for i in params.interventions:
        lasts = getattr(i, "protection_days", None)           # a vaccine's protection ends at once (builder: ss.boxcar)
        for edge in (i.start_day, i.end_day):
            if edge is not None:
                keep.update(edge + k for k in RT_EDGE_DAYS)
                if lasts:
                    keep.update(edge + int(lasts) + k for k in RT_EDGE_DAYS)
    return np.array(sorted(d for d in keep if 0 <= d < days), dtype=int)


def _rt_on(sim: ss.Sim, days: np.ndarray) -> np.ndarray:
    """Starsim's Rt() on those days alone. Rt() works at the time points the results by group are kept at (Starsim keeps them
    every few steps when they would be large), so for the call each result by group is given as kept on those days."""
    held = []
    try:
        for result in sim.results[sim.diseases[0].name].values():
            strata = getattr(result, "strata", None)
            if strata is not None and np.ndim(strata) == 2 and getattr(result, "group_ti", None) is None and len(strata) > int(days[-1]):
                held.append((result, strata))
                result.strata, result.group_ti = strata[days], days
        return np.asarray(sim.diseases[0].Rt().values, dtype=float)
    finally:
        for result, strata in held:
            result.strata, result.group_ti = strata, None


def group_count(sim: ss.Sim) -> int:
    """The groups the model is split into (ages, levels of susceptibility, vaccinated or not, crossed), read off the disease's
    results, which are kept by every group (builder.CROSS_DELIVERIES); 1 for a model with none."""
    for result in sim.results[sim.diseases[0].name].values():
        strata = getattr(result, "strata", None)
        if strata is not None and np.ndim(strata) == 2:
            return int(np.shape(strata)[1])
    return 1


def rt_moves(sim: ss.Sim, params) -> list[np.ndarray]:
    """What Rt moves with, for rt_days: the susceptible of each group (a vaccine moves people from one group to another
    while their total stays, and age groups empty at their own pace; the total where the groups are not kept for every
    day), and the multiplier of a behavior response, which moves with the infectious while the susceptible have barely
    moved (review, 2026-12-15)."""
    res = sim.results[sim.diseases[0].name]
    n = len(res.S)
    strata = getattr(res.S, "strata", None)
    by_group = strata is not None and np.ndim(strata) == 2 and getattr(res.S, "group_ti", None) is None and len(strata) >= n
    moves = [np.asarray(strata, dtype=float) if by_group else _values(res.S)]
    for i in params.interventions:
        if i.type == "behavior_response" and "I" in res and "alive" in sim.results:
            infectious = _values(res.I) + (_values(res.A) if "A" in res else 0.0)
            moves.append(behavior_factors(infectious, _values(sim.results.alive), i))
    return moves


RT_MISSING = ("agents", "measures", "long", "starsim")     # why a run has no Rt (stats "rt_missing"); the web app words each


def reproduction_number(sim: ss.Sim, params) -> list[float] | None:
    """rt_or_reason()'s values alone."""
    return rt_or_reason(sim, params)[0]


def rt_or_reason(sim: ss.Sim, params) -> tuple[list[float] | None, str | None]:
    """The effective reproduction number on each day, or None with why there is none (one of RT_MISSING).
    From Starsim's own Rt() (the model laid out as compartments beside the run:
    transmission as the measures leave it, times the share still susceptible), or None where Starsim gives none or takes long:
    the hybrid network and other contacts only agents can run (no compartmental form). A model split into groups (by age, by
    susceptibility, by a vaccine beside either) has one while Rt() is quick enough: since Starsim 4.0.0 it takes milliseconds a
    day there (half a minute a year before; starsim issue 1641), more with more groups. Where every day would take long it is
    worked out on some of the days (rt_step, rt_days) and joined by straight lines; a long run of many groups, where even that
    takes long, has none. None too with treatment, testing or isolation: they cut infections by shortening the infectious period, or
    by what the isolated pass on while they hold the isolation, which Rt() does not count, so its line would stay at R0 times the
    susceptible share while the epidemic falls (review, 2026-12-08; isolation measured 2026-12-11: 1.35 at the peak, and 1.8 all
    along with 99% isolated)."""
    if any(i.type in ("treatment", "testing", "isolation") for i in params.interventions):      # before the next: one with a delay runs as agents too, and the measure is the reason
        return None, "measures"
    if needs_agents(params):
        return None, "agents"
    n = len(sim.results[sim.diseases[0].name].S)
    step = rt_step(n, group_count(sim), params)
    if step is None:
        return None, "long"
    try:
        if step == 1:
            values = np.asarray(sim.diseases[0].Rt().values, dtype=float)
        else:
            days = rt_days(n, step, params, rt_moves(sim, params))
            on = _rt_on(sim, days)
            if len(on) != len(days):
                return None, "starsim"
            known = np.isfinite(on)                   # a day Starsim gives no value on takes its neighbors' line, not 0
            values = np.interp(np.arange(n), days[known], on[known]) if known.any() else np.full(n, np.nan)
    except Exception:
        return None, "starsim"
    if len(values) != n or not np.isfinite(values).any():
        return None, "starsim"
    return [round(float(v), 4) if np.isfinite(v) else 0.0 for v in values], None


NODE = re.compile(r'^\s+(\w+)\(\["(.*)"\]\)\s*$')
EDGE = re.compile(r'^\s+(\w+) (-\.->|-->)\|"(.*)"\| (\w+)(\(\( \)\))?\s*$')


def model_diagram(sim: ss.Sim) -> dict | None:
    """The disease's states and transitions as Starsim's own diagram gives them (disease.diagram(kind="text"), a Mermaid
    flowchart), read into {"states": [names], "flows": [{"from", "to" (None: death), "name", "detail", "transmission"}]}; None
    when Starsim gives no diagram or its text is not of that form (visualization round 2, 2026-12-08)."""
    try:
        text = sim.diseases[0].diagram(kind="text")
    except Exception:
        return None
    states, flows = [], []
    for line in str(text).splitlines():
        node, edge = NODE.match(line), EDGE.match(line)
        if node:
            states.append(node.group(1))
        elif edge:
            name, _, detail = edge.group(3).partition(": ")
            flows.append({"from": edge.group(1), "to": None if edge.group(5) else edge.group(4), "name": name, "detail": detail,
                          "transmission": edge.group(2) == "-.->"})
    known = set(states)
    if not states or not flows or any(f["from"] not in known or (f["to"] is not None and f["to"] not in known) for f in flows):
        return None
    return {"states": states, "flows": flows}


def by_age(sim: ss.Sim, states: list[str], death: str = "death") -> tuple[dict, dict] | None:
    """For a model split by age: the new infections a day of each age group (series "new_infections_age0", ...), and each
    group's label, people at the start, infections and deaths from the disease (stats "by_age"; death: the result the deaths
    are read from). None for a model with no age
    groups. The infections are the infection flow's: the people seeded are not in it."""
    disease = sim.diseases[0]
    res = sim.results[disease.name]
    try:
        split = res.infection.by("age")
        infections = np.asarray(split.values, dtype=float)
        labels = [str(v) for v in split.columns]
        people = sum(np.asarray(res[s].by("age").values, dtype=float)[0] for s in states)
    except Exception:
        return None
    if infections.ndim != 2 or infections.shape[1] != len(labels) or len(labels) < 2:
        return None
    try:
        deaths = np.asarray(res[death].by("age").values, dtype=float).sum(axis=0) if death in res else np.zeros(len(labels))
    except Exception:
        deaths = np.zeros(len(labels))
    series = {f"new_infections_age{k}": _floats(infections[:, k]) for k in range(len(labels))}
    stats = {"groups": labels, "people": [round(float(v), 3) for v in people], "infections": [round(float(v), 3) for v in infections.sum(axis=0)],
             "deaths": [round(float(v), 3) for v in deaths]}
    return series, stats


def extract(sim: ss.Sim, params, rt: bool = False, light: bool = False) -> dict:
    """params: the SimParamsV2 the sim was built from. rt: add the series "rt" (reproduction_number) when Starsim gives one.
    light: the series and the headline numbers only, without what takes a second build or a table by age (Starsim's R0, what
    was delivered, the diagram, the results by age): for the many runs of a band, which read nothing else."""
    demographics_on = params.demographics.use_demographics
    disease = sim.diseases[0]
    res = sim.results[disease.name]
    npts = len(res.S)
    series: dict[str, list] = {"day": list(range(npts))}
    series["n_susceptible"] = _floats(_values(res.S))
    library = LIBRARY.get(params.disease.library) if params.disease.library else None
    total = lambda names: sum((_values(res[n]) for n in names), np.zeros(npts))
    if library:                         # the library's states, read into EpiChat's series
        series["n_exposed"] = _floats(total(library["exposed"]))
        infectious = total(library["infectious"])
        series["n_asymptomatic"] = _floats(total(library["without_symptoms"]))
        series["n_recovered"] = _floats(total(library["recovered"]))
        series["n_hospital"] = _floats(_values(res[library["hospital"]]))
        series["n_icu"] = _floats(_values(res[library["icu"]]))
        series["new_hospital"] = _floats(_values(res[library["hospital_admissions"]]))
        series["new_icu"] = _floats(_values(res[library["icu_admissions"]]))
    else:
        if "E" in res:
            series["n_exposed"] = _floats(_values(res.E))
        infectious = _values(res.I) + (_values(res.A) if "A" in res else 0.0)
        if "A" in res:
            series["n_asymptomatic"] = _floats(_values(res.A))
        if "R" in res:
            series["n_recovered"] = _floats(_values(res.R))
    series["n_infectious"] = _floats(infectious)
    # Everyone carrying the infection (exposed, infectious, in hospital): Starsim's own `infected` result, which the headline
    # peak and the main curve use (owner's decision, 2026-12-07); n_infectious stays for the compartments view.
    infected = _values(res.infected) if "infected" in res else infectious + (np.asarray(series["n_exposed"]) if "n_exposed" in series else 0.0)
    series["n_infected"] = _floats(infected)
    day0, all_seeds = seeds(sim)
    arrivals = imported(sim)
    new_infections = _values(res.infection) + delayed_seeds(sim) + arrivals     # a delivery is not the infection flow, so add its seeds, and the imported cases
    new_infections[0] += day0                  # the seeds are infectious at the start, not infected during day 0
    series["new_infections"] = _floats(new_infections)
    series["cum_infections"] = _floats(np.cumsum(new_infections))
    deaths = _values(res[library["deaths"]]) if library else _values(res.death) if "death" in res else np.zeros(npts)
    series["new_deaths"] = _floats(deaths)
    series["cum_deaths"] = _floats(np.cumsum(deaths))
    if demographics_on:
        died = _values(sim.results.death)
        series["new_deaths_all"] = _floats(died)
        series["cum_deaths_all"] = _floats(np.cumsum(died))
    stats = {
        "peak_infections": int(round(infected.max())),
        "peak_day": int(infected.argmax()),
        "peak_infectious": int(round(infectious.max())),
        "total_infected": int(round(series["cum_infections"][-1])),
        "total_deaths": int(round(series["cum_deaths"][-1])),
        "n_agents": int(round(float(sim.results.alive.values[0]))),
        "sim_days": npts,
        "seeds_day0": int(round(day0)),
        "seeds": int(round(all_seeds)),
        **({"imported": int(round(float(arrivals.sum())))} if params.disease.imports_per_day > 0 else {}),      # of total_infected, those from outside
        "solver": sim.solver.name,
        "r0_model": None if light else model_r0(params),
    }
    if light:
        return {"stats": stats, "series": series}
    # People can be infected more than once, or births add people: total_infected over the starting population is then
    # infections per person, not the share of people infected (run audit, 2026-12-07).
    # Births count only when they add materially to the people there were (a country scenario has them on by default, and over
    # a year they move the ratio by a fraction of a point: review).
    born = params.demographics.birth_rate / 1000 * params.run.sim_dur_years if demographics_on else 0.0
    if (not library and (params.disease.model == "sis" or params.disease.model in WANING_MODELS)) or born > BIRTHS_SHARE:
        stats["repeat_infections"] = True
    if library:
        hospital, icu = np.asarray(series["n_hospital"]), np.asarray(series["n_icu"])
        # not rounded here: these are small in agents, and the service rounds after scaling to people
        stats.update(peak_hospital=round(float(hospital.max()), 3), peak_hospital_day=int(hospital.argmax()),
                     peak_icu=round(float(icu.max()), 3), peak_icu_day=int(icu.argmax()),
                     total_hospital=round(float(sum(series["new_hospital"])), 3), total_icu=round(float(sum(series["new_icu"])), 3),
                     library=params.disease.library)
    # round-1 spec 4: doses and treatments given and people isolated, from each delivery's own result (named as builder.py names them)
    delivered = {}
    for k, i in enumerate(params.interventions):
        name = f"{i.type}_{k}"
        if i.type in ("vaccine", "treatment", "isolation") and name in sim.results and "delivered" in sim.results[name]:
            delivered[name] = int(round(float(_values(sim.results[name].delivered).sum())))
        if i.type == "testing" and name in sim.results:          # tests given, positive results, and the infectious people cured
            delivered[name] = int(round(float(_values(sim.results[name].delivered).sum())))
            delivered[f"positive_{name}"] = int(round(float(_values(sim.results[name].positive).sum())))
            delivered[f"cured_{name}"] = int(round(float(_values(sim.results[f"{name}_treatment"].cured).sum())))
    if delivered:
        stats["delivered"] = delivered
    response = next((i for i in params.interventions if i.type == "behavior_response"), None)
    if response is not None:
        factors = behavior_factors(infectious, _values(sim.results.alive), response)
        stats["behavior"] = {"min_factor": round(float(factors.min()), 4), "min_day": int(factors.argmin())}
    if rt:
        values, why = rt_or_reason(sim, params)
        if values is not None:
            series["rt"] = values
        else:
            stats["rt_missing"] = why
    diagram = model_diagram(sim)
    if diagram is not None:
        stats["diagram"] = diagram
        ages = by_age(sim, diagram["states"], library["deaths"] if library else "death")
        if ages is not None:
            series.update(ages[0])
            stats["by_age"] = ages[1]
    return {"stats": stats, "series": series}
