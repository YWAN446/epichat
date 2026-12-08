"""Spec 10: diagnostics over a finished run. Pure and deterministic, no Starsim:
the service calls diagnose() after every successful run, on the child's full
agent-unit series and stats, and sends the result with the answer. Every threshold is a
named constant; the values are the spec's starting points, to be tuned from
the diagnostic_shown and option_chosen events of section 11.

The disease name comes from the web app (the scenario's disease, or the one
detected in the conversation). With it, suggested values are checked against
the database consensus range and the levers cite it (section 19)."""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass, field
from typing import Any, Literal

import numpy as np

from epichat.disease_db import _num, _range_of, lookup
from epichat.params.indicators import has_vaccine
from epichat.params import tables
from epichat.params.r0 import R0Unreachable, age_shares, approx_r0, immune_at_start, calibrate_beta, clamp_beta, r_start, weighted_cfr
from epichat.params.registry import DEATH_MODELS, LATENT_MODELS, REGISTRY_BY_PATH, WANING_MODELS
from epichat.params.solver import AGENT_CODES, escape_root, recommend_solver, runs_as_agents
from epichat.params.schema_v2 import SimParamsV2

Severity = Literal["info", "warning"]
Direction = Literal["increase", "decrease", "change"]
Basis = Literal["disease_db", "rule", "user"]

# Section 10's thresholds; starting points, to be tuned from use.
FADEOUT_SEED_MULTIPLE = 2            # early_fadeout and the faded-out share: total_infected < max(2 × seeds, ANCHOR_SHARE × agents)
FADEOUT_SEED_FACTOR = 5              # suggested seeds: max(5 × seeds, 10), at most n_agents
FADEOUT_SEED_FLOOR = 10
FADEOUT_REPLICATES = 5
INSTANT_PEAK_DAY = 3
INSTANT_PEAK_SEED_SHARE = 0.02       # forty times the 0.05% default; above the realized noise of a 1% seeding
INSTANT_PEAK_SEEDS = 10
UNFINISHED_TAIL_SHARE = 0.05         # n_infectious[-1] >= 0.05 × peak
UNFINISHED_WINDOW_SHARE = 0.1        # the last ceil(0.1 T) days against the ceil(0.1 T) before them
UNFINISHED_MIN_AGENTS = 10           # round-1 spec 10: fewer infectious, or new infections in the last window, than this is not still going
FINAL_SIZE_GAP = 0.15
SHARP_CURVE_WIDTH_MULTIPLE = 2       # days at or above half the peak below 2 × dur_inf.mean_days
ILLUSTRATIVE_SD_FLOOR = 0.2          # a database range gives at least this share of the mean (owner, 2026-12-08)
ILLUSTRATIVE_SD_SHARE = 0.3          # spec 7.3: 0.3 × mean without a database range
FATALITY_ASYMP_SHARE = 0.2
HIGH_VARIANCE_SPREAD = 0.5
R0_RECHECK_TOLERANCE = 0.1           # a configured R0 within 10% of the database typical needs no recheck
WELL_MIXED_R_EFF = 2.0               # Part 2, 5.8
WELL_MIXED_ATTACK_RATE = 0.7
WELL_MIXED_CV = 1.0                  # follow-up spec 7.6: the variation it offers (illustrative)
# Follow-up spec 7.2: the interventions what_if offers. Every size is illustrative until the database carries it.
ANCHOR_SHARE = 0.01                  # the windows start the day the cumulative infections reached this share of the agents
WHAT_IF_MIN_ATTACK = 0.05            # no offer after a run that had no epidemic
WHAT_IF_MAX_LEVERS = 4
LABEL_MAX = 80                       # a lever's label is a complete reply of at most this many characters
CAMPAIGN_COVERAGE = 0.7
CAMPAIGN_DAYS = 30
CAMPAIGN_EFFICACY = 0.9              # when the database carries no vaccine efficacy
CLOSURE_DAYS = 42                    # schools closed for six weeks
DISTANCING_SCALE = 0.3
DISTANCING_DAYS = 56                 # eight weeks
MASKS_SCALE = 0.2
MASKS_DAYS = 90
RESPONSE_SCALE = 0.5
DAYS_PER_UNIT = {"days": 1.0, "weeks": 7.0, "months": 30.44, "years": 365.25}
SIMPLE_MODELS = ("sir", "seir", "seiar")


@dataclass
class Lever:
    patch: dict[str, Any]        # registry paths -> suggested values, applied together
    current: dict[str, Any]
    direction: Direction
    rationale: str
    basis: Basis                 # disease_db values cite the field; rule values are illustrative
    # Follow-up spec 7.1: a lever may also carry intervention entries (applied with configure_simulation's interventions field)
    # and a label, a complete reply of at most LABEL_MAX characters for the button and the suggested reply.
    interventions: list[dict[str, Any]] = field(default_factory=list)
    label: str | None = None


@dataclass
class Diagnostic:
    id: str
    severity: Severity
    title: str
    evidence: dict[str, Any]     # the numbers that triggered it, in agent units
    levers: list[Lever] = field(default_factory=list)


def final_size(r: float, cv: float = 0.0) -> float:
    """The share of susceptibles an epidemic reaches: z = 1 − exp(−r z), or with gamma-distributed susceptibility of coefficient
    of variation cv (follow-up spec 4.4) z = 1 − (1 + cv² r z)^(−1/cv²); 0 at or below R 1."""
    if r <= 1:
        return 0.0
    v = cv * cv
    z = 0.99
    for _ in range(400):
        z = 1 - math.exp(-r * z) if v <= 0 else 1 - (1 + v * r * z) ** (-1 / v)
    return z


def db_range(disease: str | None, db_field: str) -> tuple[float, float, float | None] | None:
    """(min, max, typical) of the database consensus in simulation units (fractions of 1, days), or None without a range."""
    if not disease:
        return None
    entry = lookup(disease)
    rng = _range_of(entry, db_field) if entry else None
    if not rng:
        return None
    lo, hi, data = rng
    unit = data.get("unit")
    factor = 1.0
    if db_field in ("fatality_rate", "asymptomatic_fraction") and unit == "percentage":
        factor = 0.01
    elif db_field == "immunity_duration":
        factor = DAYS_PER_UNIT.get(unit or "days", 1.0)
    typical = _num(data.get("typical"))
    return lo * factor, hi * factor, None if typical is None else typical * factor


def illustrative_sd(db_field: str, mean: float, disease: str | None) -> tuple[float, Basis]:
    """Spec 7.3 as web/lib/tools/durations.ts computes it: (max − min) / 4 of a database range, else 0.3 × mean; capped at the mean.
    A range's spread is at least 0.2 × mean: sources that agree closely say little about how people differ (influenza's 6 to 8
    days gave 0.5 days on 7, which a compartmental run laid out as 196 stages)."""
    rng = db_range(disease, db_field)
    if rng and rng[0] < rng[1]:
        return round(min(max((rng[1] - rng[0]) / 4, ILLUSTRATIVE_SD_FLOOR * mean), mean), 4), "disease_db"
    return round(min(ILLUSTRATIVE_SD_SHARE * mean, mean), 4), "rule"


def bounded(path: str, value: float, disease: str | None) -> tuple[float, str]:
    """The value within the registry bounds and, when the disease is known, the database range; the note says when the range moved it."""
    spec = REGISTRY_BY_PATH[path]
    if spec.bounds is not None:
        value = min(max(value, spec.bounds[0]), spec.bounds[1])
    note = ""
    if spec.db_field:
        rng = db_range(disease, spec.db_field)
        if rng and not rng[0] <= value <= rng[1]:
            moved = min(max(value, rng[0]), rng[1])
            note = f" (moved from {value:g} into the database range {rng[0]:g}–{rng[1]:g})"
            value = moved
    if spec.kind == "integer":
        value = int(round(value))
    return value, note


@dataclass
class _Run:
    """What every rule reads, computed once."""
    params: SimParamsV2
    series: dict
    stats: dict
    replicates: dict | None
    disease: str | None

    def __post_init__(self) -> None:
        p = self.params
        self.n = p.run.n_agents
        self.infectious = [float(v) for v in (self.series.get("n_infectious") or self.series.get("n_infected") or [])]
        self.days = len(self.infectious)
        self.peak = max(self.infectious) if self.infectious else 0.0
        self.t_peak = self.infectious.index(self.peak) if self.infectious else 0
        # everyone carrying the infection, as the tiles count the peak (outputs.py); the infectious for a series without it
        infected = [float(v) for v in (self.series.get("n_infected") or self.infectious)]
        self.t_peak_infected = infected.index(max(infected)) if infected else 0
        self.total = float(self.stats.get("total_infected", 0))
        self.seeds = int(self.stats.get("seeds", 0))          # every seed, the delayed ones included
        self.r0 = approx_r0(p)
        self.r_eff = r_start(p)             # the next-generation value where immunity differs by age
        # (susceptibility by age lowers the final size below the R0's: the simple relation does not hold then)
        self.simple = (p.disease.model in SIMPLE_MODELS and p.network.network_type == "random"
                       and not p.demographics.use_demographics and not p.interventions
                       and all(v == 1 for v in p.disease.rel_sus_age.as_tuple()))


def _r0_recheck(run: _Run) -> Lever | None:
    """A beta for the database R0 when the disease is known and the configured R0 is more than 10% away from it."""
    rng = db_range(run.disease, "r0")
    if not rng or rng[2] is None:
        return None
    typical = rng[2]
    if abs(run.r0 - typical) <= R0_RECHECK_TOLERANCE * typical:
        return None
    try:
        beta = clamp_beta(calibrate_beta(run.params, typical))
    except R0Unreachable:
        return None
    return Lever({"disease.beta": beta}, {"disease.beta": run.params.disease.beta}, "change",
                 f"The configured R0 is {run.r0:.2f}; the database typical value for {run.disease} is {typical:g} (beta {beta:g}).",
                 "disease_db")


def _faded_out(run: _Run, total: float) -> bool:
    """The outbreak ended below twice its seeds, or, when nothing cut what the seeds pass on from the start (_r0_reference) and that
    reference is above 1, before ANCHOR_SHARE of the agents (the day it would have been noticed): with the default seeding of 0.05% a
    handful of seeds can infect a few dozen and die out, which the seed rule alone misses. An outbreak held down by a reduction, a
    treatment, a response or a vaccine from day 0 is what the user asked for, not a fade-out."""
    limit = FADEOUT_SEED_MULTIPLE * run.seeds
    reference = _r0_reference(run)
    if reference is not None and reference > 1:
        limit = max(limit, ANCHOR_SHARE * run.n)
    return total < limit


def _early_fadeout(run: _Run) -> Diagnostic | None:
    if not run.days or run.infectious[-1] != 0:
        return None
    nobody = run.seeds == 0 and run.total == 0          # a fraction seeding is a draw per agent: 0.05% of 10,000 gives nobody in 0.7% of runs
    if not nobody and not (run.r_eff > 1 and _faded_out(run, run.total)):
        return None
    p = run.params
    seeds_to = min(max(FADEOUT_SEED_FACTOR * run.seeds, FADEOUT_SEED_FLOOR), p.run.n_agents)
    seeding = f"{p.disease.seed.value:.2%}" if p.disease.seed.mode == "fraction" else f"{p.disease.seed.value:g} agents"
    why = (f"The seeding infected nobody: {seeding} of the {p.run.n_agents:,} agents is a draw per agent, and it reached no one; "
           f"seed {seeds_to} agents instead." if nobody else f"More seeds make an early fade-out less likely: {seeds_to} instead of {run.seeds}.")
    levers = [
        Lever({"disease.seed.mode": "count", "disease.seed.value": seeds_to},
              {"disease.seed.mode": p.disease.seed.mode, "disease.seed.value": p.disease.seed.value}, "increase", why, "rule"),
    ]
    if p.run.n_replicates < FADEOUT_REPLICATES:        # never offered as an increase to a run that already has more
        levers.append(Lever({"run.n_replicates": FADEOUT_REPLICATES}, {"run.n_replicates": p.run.n_replicates}, "increase",
                            "Several replicates show how often the outbreak takes off at all.", "rule"))
    recheck = _r0_recheck(run)
    if recheck:
        levers.append(recheck)
    return Diagnostic("early_fadeout", "warning", "The seeding infected nobody" if nobody else "The outbreak died out early",
                      {"r_eff": round(run.r_eff, 2), "seeds": run.seeds, "total_infected": int(run.total), "last_infectious": 0}, levers)


MOST_DIED_OUT = 0.5


def _most_died_out(run: _Run) -> Diagnostic | None:
    """Half or more of the replicates died out early while the shown one took off: the early fade-out's levers, which the shown
    run no longer brings (review)."""
    stats = (run.replicates or {}).get("stats", [])
    died = sum(1 for s in stats if s.get("died_out"))
    if len(stats) < 2 or died == len(stats) or died < MOST_DIED_OUT * len(stats):
        return None
    p = run.params
    seeds_to = min(max(FADEOUT_SEED_FACTOR * run.seeds, FADEOUT_SEED_FLOOR), p.run.n_agents)
    levers = [Lever({"disease.seed.mode": "count", "disease.seed.value": seeds_to},
                    {"disease.seed.mode": p.disease.seed.mode, "disease.seed.value": p.disease.seed.value}, "increase",
                    f"More seeds make an early fade-out less likely: {seeds_to} instead of {run.seeds}.", "rule")]
    recheck = _r0_recheck(run)
    if recheck:
        levers.append(recheck)
    return Diagnostic("most_died_out", "warning", f"{died} of {len(stats)} replicates died out early",
                      {"r_eff": round(run.r_eff, 2), "seeds": run.seeds, "died_out": died, "n_replicates": len(stats)}, levers)


def _instant_peak(run: _Run) -> Diagnostic | None:
    # (with a latent period the infectious peak on day 0 while the infected go on rising: the peak the tiles show decides)
    if not (run.days and run.n and max(run.t_peak, run.t_peak_infected) <= INSTANT_PEAK_DAY and run.seeds / run.n >= INSTANT_PEAK_SEED_SHARE):
        return None
    p = run.params
    share = run.seeds / run.n
    return Diagnostic("instant_peak", "warning", "The peak is the seeding itself",
                      {"peak_day": run.t_peak_infected, "seeds": run.seeds, "seed_share": round(share, 4)},
                      [Lever({"disease.seed.mode": "count", "disease.seed.value": INSTANT_PEAK_SEEDS},
                             {"disease.seed.mode": p.disease.seed.mode, "disease.seed.value": p.disease.seed.value}, "decrease",
                             f"{run.seeds} initial infections ({100 * share:.1f}% of the agents) make the first days the peak; "
                             f"{INSTANT_PEAK_SEEDS} seeds let the epidemic build.", "rule")])


def _years_needed(run: _Run) -> float | None:
    """A duration that should show the end of an epidemic still growing when the run ended: the days to its peak at the growth
    rate of the last weeks (the peak share of an SIR at the starting R), and as long again to come down. None when not growing."""
    w = max(7, math.ceil(UNFINISHED_WINDOW_SHARE * run.days))
    if run.days <= w or run.r_eff <= 1 or run.n <= 0:
        return None
    now, before = run.infectious[-1], run.infectious[-1 - w]
    if now <= 0 or before <= 0 or now <= before:
        return None
    rate = math.log(now / before) / w
    peak = (1 - (1 + math.log(run.r_eff)) / run.r_eff) * run.n * (1 - immune_at_start(run.params))
    # after the peak the infected fall at (1 - R × the share left susceptible) per generation, slower than they rose: the time to
    # a twentieth of the peak, where the check stops firing, with a fifth to spare (review: "as long again" was too short)
    d = run.params.disease
    generation = d.dur_inf.mean_days + (d.dur_exp.mean_days if d.dur_exp is not None and d.model in LATENT_MODELS else 0.0)
    decay = max(1e-3, 1 - run.r_eff * escape_root(run.r_eff)) / generation
    days = (run.days + math.log(max(1.0, peak / now)) / rate + math.log(1 / UNFINISHED_TAIL_SHARE) / decay) * 1.2
    return math.ceil(days / 365 * 2) / 2            # to the half year above


def _unfinished(run: _Run) -> Diagnostic | None:
    p = run.params
    if (p.disease.library is None and (p.disease.model == "sis" or p.disease.model in WANING_MODELS)) or run.stats.get("repeat_infections"):
        return None                             # an endemic disease (reinfection, or births over a long run) does not end: infections at the end are its level
    tail = bool(run.days and run.peak > 0 and p.disease.model in SIMPLE_MODELS
                and run.infectious[-1] >= UNFINISHED_TAIL_SHARE * run.peak and run.infectious[-1] >= UNFINISHED_MIN_AGENTS)
    new = [float(v) for v in run.series.get("new_infections", [])]
    window = math.ceil(UNFINISHED_WINDOW_SHARE * run.days)
    rising = False
    if window and len(new) >= 2 * window:
        rising = sum(new[-window:]) / window > sum(new[-2 * window:-window]) / window and sum(new[-window:]) >= UNFINISHED_MIN_AGENTS
    if not (tail or rising):
        return None
    years = p.run.sim_dur_years
    hi = REGISTRY_BY_PATH["run.sim_dur_years"].bounds[1]
    levers = []
    if years < hi:
        needed = _years_needed(run)
        longer = min(max(needed, 2 * years) if needed else 2 * years, hi)
        levers.append(Lever({"run.sim_dur_years": longer}, {"run.sim_dur_years": years}, "increase",
                            "The epidemic was still going when the run ended; a longer run shows how it ends"
                            + (f" (about {longer:g} years at the growth of its last weeks)." if needed else "."), "rule",
                            label=f"Run for {longer:g} year{'' if longer == 1 else 's'}"))
    return Diagnostic("unfinished", "warning", "The run ended before the epidemic did",
                      {"last_infectious": run.infectious[-1] if run.days else 0, "peak": run.peak, "still_rising": rising}, levers)


COARSE_STEP_SHARE = 0.3              # coarse_step fires when Starsim says at least this share leave a state within one step


def _coarse_step(run: _Run) -> Diagnostic | None:
    """A run as agents moves in whole days, which is coarse for a latent or infectious period of under three days: with a latent
    period of 1 day and 1.5 infectious, agents peaked at 1,715 on day 35 where the exact curve peaks at 1,968 on day 26; the
    final size agreed (run audit, 2026-12-07). Starsim leaves a note of its own on such a run (sim.notes), but its wording names
    whichever is fastest, transmission included, so the periods are read here. A fixed period is not a rate: it is rounded."""
    p = run.params
    if run.stats.get("solver") != "abm":
        return None
    periods = [("infectious", p.disease.dur_inf)] + ([("latent", p.disease.dur_exp)] if p.disease.dur_exp is not None and p.disease.model in LATENT_MODELS else [])
    varying = [(name, d.mean_days) for name, d in periods if d.dist != "constant"]
    if not varying:
        return None
    name, mean = min(varying, key=lambda x: x[1])
    share = 1 - math.exp(-1 / mean)
    if share < COARSE_STEP_SHARE:
        return None
    levers = []
    advice = recommend_solver(p.model_copy(update={"run": p.run.model_copy(update={"solver": None})}))
    if advice["recommended"] == "ode" and not any(r["code"] in AGENT_CODES for r in advice["reasons"]):
        levers.append(Lever({"run.solver": "ode"}, {"run.solver": p.run.solver}, "change",
                            "A compartmental model does not move in whole days, so its peak is the exact one.", "rule",
                            label="Rerun as a compartmental model"))
    return Diagnostic("coarse_step", "info", "The one-day step is coarse for this disease",
                      {"period": name, "mean_days": mean, "share_leaving_per_step": round(share, 2)}, levers)


SUB_PERSON = 1.0                     # a compartmental run below this many infected people is carrying a fraction of a person
REBOUND_FACTOR = 100.0               # ... and it counts as coming back when the infected later reach this many times the trough


def _sub_person_rebound(run: _Run) -> Diagnostic | None:
    """A compartmental run never reaches zero: after a wave the infected can fall to a fraction of one person and the next wave
    grows from that fraction, where real infections (and a run as agents) would have ended (run audit, 2026-12-07: SIRS, R0 2.5,
    falls to 6e-15 of the population, then 3.5 infections per person in three years; agents stop at 0.9)."""
    if run.stats.get("solver") != "ode":
        return None
    infected = [float(v) for v in (run.series.get("n_infected") or run.infectious)]
    if len(infected) < 3:
        return None
    peak_day = max(range(len(infected)), key=infected.__getitem__)
    first = next((t for t in range(1, len(infected)) if infected[t] < infected[t - 1]), None)      # the first day the curve turns down
    if first is None:
        return None
    low_day = min(range(first, len(infected)), key=infected.__getitem__)
    low = infected[low_day]
    after = max(infected[low_day:])
    if not (low < SUB_PERSON and after >= max(SUB_PERSON, REBOUND_FACTOR * low) and low_day < len(infected) - 1):
        return None
    return Diagnostic("sub_person_rebound", "warning", "Infections fell below one person and came back",
                      {"lowest_infected": low, "lowest_day": low_day, "later_peak": after, "peak_day": peak_day},
                      [Lever({"run.solver": "abm"}, {"run.solver": run.params.run.solver}, "change",
                             "A compartmental model keeps a fraction of an infected person and regrows from it; as agents the "
                             "infection can end there, as it can in reality.", "rule", label="Rerun as agents")])


R0_MODEL_TOLERANCE = 0.02


def _r0_differs(run: _Run) -> Diagnostic | None:
    """Starsim's own R0 for the model as built differs from the configured one: a fixed period that is not a whole number of
    days runs as whole days in a compartmental model (starsim issue 1651)."""
    model = run.stats.get("r0_model")
    d = run.params.disease
    fixed = any(dur is not None and dur.dist == "constant" and abs(dur.mean_days - round(dur.mean_days)) > 1e-9 for dur in (d.dur_inf, d.dur_exp, d.dur_immune))
    # (only with such a period: Starsim's R0() also counts an SIS model's immunity at the start, which is not a difference)
    if not fixed or run.stats.get("solver") != "ode" or not model or run.r0 <= 0 or abs(model - run.r0) <= R0_MODEL_TOLERANCE * run.r0:
        return None
    return Diagnostic("r0_differs", "warning", "The run's R0 is not the configured one",
                      {"r0_configured": round(run.r0, 3), "r0_model": round(float(model), 3)},
                      [Lever({"run.solver": "abm"}, {"run.solver": run.params.run.solver}, "change",
                             "A compartmental model rounds a fixed period to whole days, which changes R0; agents keep the period's mean. "
                             "A period with spread (gamma) also avoids it.", "rule", label="Rerun as agents")])


def _final_size_gap(run: _Run, unfinished: bool) -> Diagnostic | None:
    if not run.simple or unfinished or not run.n or run.stats.get("fit"):       # a fitted run's size is the user's, not the R0's (7.7)
        return None
    susceptible = 1 - immune_at_start(run.params)
    z = final_size(run.r_eff, run.params.disease.rel_sus_cv)            # the share of the susceptibles the epidemic reaches
    expected = susceptible * z           # the attack rate over everyone (section 19)
    attack = run.total / run.n
    if abs(attack - expected) <= FINAL_SIZE_GAP:
        return None
    recheck = _r0_recheck(run)
    return Diagnostic("final_size_gap", "info", "The attack rate does not match the configured R0",
                      {"attack_rate": round(attack, 3), "expected_attack_rate": round(expected, 3), "susceptible_share": round(susceptible, 3),
                       "r_eff": round(run.r_eff, 2)},
                      [recheck] if recheck else [])


MAX_STAGES = 50                      # sim/model.py: the most stages a compartmental run lays a period out as


def _narrow_spread(run: _Run) -> Diagnostic | None:
    """A compartmental run lays a period out as at most 50 stages, so a spread under mean / √50 (a CV of about 0.14) ran as that
    spread (sim/model.py to_dist). The run says so: the parameters still show the spread that was asked."""
    p = run.params
    d = p.disease
    # a run as agents draws each spread as set, but its calibration is fitted on a compartmental stand-in (calibrate.stand_in),
    # so the fitted values were found with the wider spread (owner, 2026-12-08)
    fit_only = runs_as_agents(p)
    if fit_only and p.run.calibration is None:
        return None
    periods = ([("latent", d.dur_exp)] if d.dur_exp is not None and d.model in LATENT_MODELS else []) + [("infectious", d.dur_inf)]         + ([("immunity", d.dur_immune)] if d.dur_immune is not None and d.model in WANING_MODELS else [])
    widened = [{"period": name, "mean_days": x.mean_days, "sd_days": x.sd_days, "sd_days_run": round(x.mean_days / math.sqrt(MAX_STAGES), 4)}
               for name, x in periods if x.dist != "constant" and x.sd_days and round(x.mean_days / math.sqrt(MAX_STAGES), 4) > x.sd_days]         # the same to four places is the same spread
    if not widened:
        return None
    title = ("A period's spread was narrower than a compartmental model can run, so the fit was made with a wider one" if fit_only
             else "A period's spread was narrower than a compartmental model can run, so it ran with a wider one")
    return Diagnostic("narrow_spread", "info", title, {"periods": widened, "max_stages": MAX_STAGES, "applies_to": "fit" if fit_only else "run"}, [])


def _sharp_curve(run: _Run) -> Diagnostic | None:
    d = run.params.disease
    durations = [x for x in (d.dur_exp, d.dur_inf, d.dur_immune) if x is not None]
    if any(x.dist != "constant" for x in durations) or not run.days or run.peak <= 0:
        return None
    wide = sum(1 for v in run.infectious if v >= run.peak / 2)
    if wide >= SHARP_CURVE_WIDTH_MULTIPLE * d.dur_inf.mean_days:
        return None
    sd, basis = illustrative_sd("infectious_days", d.dur_inf.mean_days, run.disease)
    source = "from the database range" if basis == "disease_db" else "an illustrative assumption"
    return Diagnostic("sharp_curve", "info", "Every period is the same for everyone, which sharpens the curve",
                      {"days_at_half_peak": wide, "dur_inf_mean_days": d.dur_inf.mean_days},
                      [Lever({"disease.dur_inf.dist": "gamma", "disease.dur_inf.sd_days": sd},
                             {"disease.dur_inf.dist": d.dur_inf.dist, "disease.dur_inf.sd_days": d.dur_inf.sd_days}, "change",
                             f"A gamma-distributed infectious period (sd {sd:g} days, {source}) spreads the curve the way real variation does.",
                             basis)])


def _cfr_out_of_range(run: _Run) -> Diagnostic | None:
    d = run.params.disease
    if d.model not in DEATH_MODELS:
        return None
    rng = db_range(run.disease, "fatality_rate")
    cfr = weighted_cfr(run.params)                 # the population-weighted ratio when a group has its own fatality (Part 2, 4.5)
    if not rng or rng[0] <= cfr <= rng[1]:
        return None
    lo, hi, typical = rng
    levers = []
    if typical is not None:
        value, note = bounded("disease.p_death", typical, run.disease)
        levers.append(Lever({"disease.p_death": value}, {"disease.p_death": d.p_death}, "increase" if value > cfr else "decrease",
                            f"The database case fatality ratio for {run.disease} is {100 * typical:g}% (range {100 * lo:g}–{100 * hi:g}%){note}.",
                            "disease_db"))
    return Diagnostic("cfr_out_of_range", "warning", "The case fatality ratio is outside the literature range",
                      {"p_death": cfr, "db_min": lo, "db_max": hi}, levers)


def _fatality_on_all_infections(run: _Run) -> Diagnostic | None:
    d = run.params.disease
    if d.model == "seiar" or d.p_death <= 0:
        return None
    asymp = db_range(run.disease, "asymptomatic_fraction")
    if not asymp or asymp[2] is None or asymp[2] < FATALITY_ASYMP_SHARE:
        return None
    patch: dict[str, Any] = {"disease.model": "seiar", "disease.p_asymp": asymp[2]}
    current: dict[str, Any] = {"disease.model": d.model, "disease.p_asymp": d.p_asymp}
    if d.dur_exp is None:
        incubation = db_range(run.disease, "incubation_days")
        if not incubation or incubation[2] is None:
            return None
        patch["disease.dur_exp.mean_days"] = incubation[2]
        current["disease.dur_exp.mean_days"] = None
    return Diagnostic("fatality_on_all_infections", "info", "The fatality ratio applies to every infection, asymptomatic ones included",
                      {"p_death": d.p_death, "db_asymptomatic_fraction": asymp[2]},
                      [Lever(patch, current, "change",
                             f"About {100 * asymp[2]:g}% of {run.disease} infections are asymptomatic in the database; in the seiar model "
                             "the case fatality ratio applies to symptomatic cases only.", "disease_db")])


def _no_reinfection(run: _Run) -> Diagnostic | None:
    p = run.params
    d = p.disease
    if d.model not in WANING_MODELS or d.dur_immune is None:
        return None
    horizon = 365 * p.run.sim_dur_years
    if d.dur_immune.mean_days <= horizon:
        return None
    hi = REGISTRY_BY_PATH["run.sim_dur_years"].bounds[1]
    wanted = math.ceil(2 * d.dur_immune.mean_days / 365)
    levers = []
    if p.run.sim_dur_years < wanted <= hi:
        levers.append(Lever({"run.sim_dur_years": wanted}, {"run.sim_dur_years": p.run.sim_dur_years}, "increase",
                            f"Immunity lasts about {d.dur_immune.mean_days:g} days, longer than the {horizon:g}-day run; waning only shows in a longer run.",
                            "rule"))
    return Diagnostic("no_reinfection", "info", "Immunity outlasts the run, so waning is not observable",
                      {"dur_immune_mean_days": d.dur_immune.mean_days, "sim_days": horizon}, levers)


def _high_variance(run: _Run) -> Diagnostic | None:
    rep = run.replicates
    if not rep or int(rep.get("n", 1)) <= 1:
        return None
    totals = [float(s.get("total_infected", 0)) for s in rep.get("stats", [])]
    if len(totals) < 2:
        return None
    median = float(np.median(totals))
    if median <= 0:
        return None
    p10, p90 = float(np.percentile(totals, 10)), float(np.percentile(totals, 90))
    spread = (p90 - p10) / median
    if spread <= HIGH_VARIANCE_SPREAD:
        return None
    stats = rep.get("stats", [])
    # the replicates the service marked as died out (replicates.died_out), so this agrees with the tiles' note
    faded = sum(1 for s in stats if s.get("died_out")) if any("died_out" in s for s in stats) else sum(1 for t in totals if _faded_out(run, t))
    return Diagnostic("high_variance", "info", "The replicates disagree widely",
                      {"p10_total_infected": p10, "p90_total_infected": p90, "median_total_infected": median, "spread": round(spread, 2),
                       "faded_out_share": round(faded / len(totals), 2), "n_replicates": len(totals)}, [])


def _well_mixed(run: _Run) -> Diagnostic | None:
    """Part 2, 5.8 as broadened by follow-up spec 7.6: at the same R0 every network infects nearly everyone, so this fires on all of
    them and offers the two limits on spread. The hybrid network is offered on the random one only, as the structure interventions
    act on, without promising a lower final size (at the same R0 its final size is close to the random network's)."""
    p = run.params
    if run.r_eff < WELL_MIXED_R_EFF or run.n <= 0 or run.stats.get("fit"):
        return None                             # on a fitted run the size is the one the user gave, and a lever would be fitted away
    if p.disease.rel_sus_cv > 0 or any(i.type in ("contact_reduction", "behavior_response") for i in p.interventions):
        return None                             # a limit on spread is already set, or the contacts were already limited (Part 2, 7.5)
    if run.stats.get("repeat_infections"):
        return None                             # infections per person, not a share of people: over 1 says nothing about mixing
    attack = run.total / run.n
    if attack <= WELL_MIXED_ATTACK_RATE:
        return None
    levers = [
        Lever({"disease.rel_sus_cv": WELL_MIXED_CV}, {"disease.rel_sus_cv": p.disease.rel_sus_cv}, "change",
              "Variation between people in susceptibility: the most susceptible are infected first, so the epidemic ends smaller at the "
              f"same R0. A coefficient of variation of {WELL_MIXED_CV:g} is illustrative.", "rule",
              label=f"Add variation between people (CV {WELL_MIXED_CV:g}) and rerun"),
        Lever({}, {}, "change",
              f"A behaviour response: transmission falls by up to {RESPONSE_SCALE:.0%} as infections rise and recovers as they fall, which "
              "flattens the peak and removes the overshoot; the size is illustrative.", "rule",
              interventions=[{"type": "behavior_response", "scale": RESPONSE_SCALE}], label="Let people become careful as cases rise and rerun"),
    ]
    if p.network.network_type == "random":
        levers.append(Lever({"network.network_type": "hybrid"}, {"network.network_type": "random"}, "change",
                            "The hybrid network makes households, schools and workplaces explicit, so interventions can act on them; at the same "
                            "R0 its final size is close to the random network's, so the switch alone does not lower it.", "rule",
                            label="Switch to the hybrid network and rerun"))
    return Diagnostic("well_mixed", "info", "Nearly everyone was infected: only the depletion of susceptibles limits this epidemic",
                      {"attack_rate": round(attack, 3), "r_eff": round(run.r_eff, 2)}, levers)


def _r0_reference(run: _Run) -> float | None:
    """What the day-0 seeds should pass on: R_eff times the day-0 seasonal factor (1 + scale × cos(2π shift)); None when a
    treatment, a behaviour response (follow-up spec 5.4), a vaccine entry or a dated contact or transmission reduction that starts
    while the seeds still transmit, the latent plus the infectious period, cuts what they pass on (what_if's windows start the day 1%
    were infected, which is day 0 with a 1% seeding)."""
    p = run.params
    transmitting = p.disease.dur_inf.mean_days + (p.disease.dur_exp.mean_days if p.disease.dur_exp is not None else 0.0)
    for i in p.interventions:                 # a vaccine entry here is a campaign, or one with ages, waning or a partial efficacy: not folded into initial_immune_frac
        if i.type == "vaccine" and i.kind == "routine":      # reaches the children born in the run as they come to the age: not the seeds' contacts
            continue
        if i.type in ("treatment", "testing", "behavior_response", "contact_reduction", "transmission_reduction", "vaccine") and i.start_day <= transmitting:
            return None
    reference = run.r_eff
    for i in p.interventions:
        if i.type == "seasonality":
            reference *= max(0.0, 1.0 + i.scale * math.cos(2 * math.pi * i.shift))
    return reference


def anchor_day(run: _Run) -> int | None:
    """The first day the run's cumulative infections reached ANCHOR_SHARE of the agents: when the outbreak would have been noticed.
    None when they never did."""
    cumulative = run.series.get("cum_infections")
    if not cumulative:
        cumulative = np.cumsum([float(v) for v in run.series.get("new_infections") or []]).tolist()
    threshold = ANCHOR_SHARE * run.n
    return next((t for t, value in enumerate(cumulative) if float(value) >= threshold), None)


def _campaign_efficacy(disease: str | None) -> tuple[float, Basis]:
    """The database's vaccine efficacy when it carries one (a percentage is read as one), else the illustrative constant."""
    rng = db_range(disease, "vaccine_efficacy")
    typical = rng[2] if rng else None
    if typical is not None:
        value = typical / 100.0 if typical > 1 else typical
        if 0 < value <= 1:
            return round(value, 4), "disease_db"
    return CAMPAIGN_EFFICACY, "rule"


def _what_if(run: _Run, faded: bool) -> Diagnostic | None:
    """Follow-up spec 7.2: interventions to try after a run that had an epidemic, each a lever with one entry and a ready reply.
    The candidates the scenario does not already have (by type, and by layer for a contact reduction), in the spec's order, four
    at most. Every window starts on the anchor day and never passes the run's last day."""
    p = run.params
    if faded or run.n <= 0 or run.total / run.n < WHAT_IF_MIN_ATTACK:
        return None
    anchor = anchor_day(run)
    if anchor is None:
        return None
    last = max(run.days - 1, anchor)
    # routine vaccination of birth cohorts does not stand in the way of offering a campaign: the two run side by side
    has = {(i.type, i.layer if i.type == "contact_reduction" else None) for i in p.interventions if not (i.type == "vaccine" and i.kind == "routine")}
    types = {kind for kind, _ in has}
    # contacts by setting: the hybrid network, or the age-structured one with a country's own matrix
    hybrid = p.network.network_type == "hybrid" or (p.network.network_type == "age_structured"
                                                     and tables.source_layers(p.network.contacts_source, p.network.contacts.as_rows()) is not None)

    def window(days: int) -> dict:
        return {"start_day": anchor, "end_day": min(anchor + days, last)}

    levers: list[Lever] = []

    def offer(entry: dict, label: str, rationale: str, basis: Basis = "rule") -> None:
        levers.append(Lever({}, {}, "change", rationale, basis, interventions=[entry], label=label))

    if has_vaccine(run.disease) and "vaccine" not in types:
        efficacy, basis = _campaign_efficacy(run.disease)
        w = window(CAMPAIGN_DAYS)
        offer({"type": "vaccine", "kind": "campaign", "coverage": CAMPAIGN_COVERAGE, "efficacy": efficacy, **w},
              f"Vaccinate {CAMPAIGN_COVERAGE:.0%} in a campaign from day {w['start_day']} to day {w['end_day']} and rerun",
              f"A campaign reaching {CAMPAIGN_COVERAGE:.0%} of everyone eligible, vaccinated or not, from the day 1% had been infected; "
              + ("the efficacy is the database's, the coverage is illustrative." if basis == "disease_db"
                 else f"the coverage and the efficacy ({efficacy:g}) are illustrative."), basis)
    if hybrid and age_shares(p)[0] > 0 and ("contact_reduction", "school") not in has:
        offer({"type": "contact_reduction", "layer": "school", "scale": 1.0, **window(CLOSURE_DAYS)},
              f"Close schools from day {anchor} for six weeks and rerun",
              "A full school closure for six weeks from the day 1% had been infected; the length is illustrative.")
    layer = "community" if hybrid else "all"
    where = "community " if hybrid else ""
    if ("contact_reduction", layer) not in has:
        offer({"type": "contact_reduction", "layer": layer, "scale": DISTANCING_SCALE, **window(DISTANCING_DAYS)},
              f"Cut {where}contacts by {DISTANCING_SCALE:.0%} from day {anchor} for eight weeks and rerun",
              f"Distancing: {DISTANCING_SCALE:.0%} fewer {where}contacts for eight weeks; the size is illustrative.")
    if "transmission_reduction" not in types:
        offer({"type": "transmission_reduction", "scale": MASKS_SCALE, **window(MASKS_DAYS)},
              f"Add masks ({MASKS_SCALE:.0%} less transmission) from day {anchor} for {MASKS_DAYS} days and rerun",
              f"Masks: {MASKS_SCALE:.0%} less transmission per contact for {MASKS_DAYS} days; the size is illustrative.")
    if "behavior_response" not in types:
        offer({"type": "behavior_response", "scale": RESPONSE_SCALE},
              "Let people become careful as cases rise and rerun",
              f"A behaviour response: transmission falls by up to {RESPONSE_SCALE:.0%} as infections rise and recovers as they fall; "
              "the size is illustrative.")
    if not levers:
        return None
    return Diagnostic("what_if", "info", "Interventions to try", {"anchor_day": anchor, "attack_rate": round(run.total / run.n, 3)},
                      levers[:WHAT_IF_MAX_LEVERS])


def diagnose(params: SimParamsV2, series: dict, stats: dict, replicates: dict | None, disease: str | None = None) -> list[Diagnostic]:
    """Every diagnostic the run triggers, warnings first and in the table's order within (section 10, 19). stats carries the run's
    seeds (every seed, the delayed ones included)."""
    run = _Run(params, series, stats, replicates, disease)
    if params.disease.library is not None:
        # A library disease keeps its own values, so the checks that read or suggest EpiChat's parameters (beta, durations,
        # fatality) do not apply; the two that read only the curves do.
        return [c for c in (_unfinished(run), _high_variance(run)) if c is not None]
    fadeout = _early_fadeout(run)
    unfinished = _unfinished(run)
    candidates = (fadeout, None if fadeout else _most_died_out(run), _instant_peak(run), unfinished, _sub_person_rebound(run), _r0_differs(run), _coarse_step(run),
                  None if fadeout else _final_size_gap(run, unfinished is not None),
                  _sharp_curve(run), _narrow_spread(run), _cfr_out_of_range(run), _fatality_on_all_infections(run),
                  _no_reinfection(run), _high_variance(run), _well_mixed(run), _what_if(run, fadeout is not None))
    found = [c for c in candidates if c is not None]
    return sorted(found, key=lambda d: 0 if d.severity == "warning" else 1)


def as_dicts(diagnostics: list[Diagnostic]) -> list[dict]:
    """The JSON form the service sends and the web app types as Diagnostic[]. A lever without entries or without a label is sent
    without the field, as every lever was before the follow-up."""
    out = [asdict(d) for d in diagnostics]
    for diagnostic in out:
        for lever in diagnostic["levers"]:
            if not lever["interventions"]:
                del lever["interventions"]
            if lever["label"] is None:
                del lever["label"]
    return out
