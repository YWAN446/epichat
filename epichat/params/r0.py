"""R0 and beta on schema v2.

beta is a rate per contact per year, scaled by network_beta, so each contact transmits at
network_beta × beta / 365 per day. An infection transmits for D_eff days: the mean infectious period scaled
by the asymptomatic factor, plus the mean latent period at rel_trans_exposed. With well-mixed contacts
R0 = n_contacts × rate × D_eff; with the age-structured contact matrix R0 = rho(C · diag(rel_sus)) × rate × D_eff.
Both are exact for the compartmental run Starsim chooses for these networks (its own R0() agrees). On a network of real
contacts a contact can be infected once, so the rate formula overstates what a run delivers (network audit, 2026-12-07): on the
hybrid network and with Poisson contacts the R0 counts each contact once (r0_at), which the runs deliver within a few percent;
with contacts lasting some days no formula holds and the rate formula stays, as an upper bound."""
from __future__ import annotations


import math
from functools import lru_cache

import numpy as np

from . import tables
from .registry import CONTACT_DEFAULTS, LATENT_MODELS
from .schema_v2 import DiseaseParams, SimParamsV2

CONTACT_MATRIX = np.array(CONTACT_DEFAULTS)          # the POLYMOD-like default (Part 1, section 18); the parameters may carry another
CONTACT_SPECTRAL_RADIUS = float(np.linalg.eigvals(CONTACT_MATRIX).real.max())
RANDOM_LEVERS = ("network.n_contacts", "disease.dur_inf.mean_days")
AGE_LEVERS = ("network.network_beta", "disease.dur_inf.mean_days")
HYBRID_LEVERS = ("network.household_size", "network.community_contacts")       # its ceiling is the number of contacts: longer illness adds little
AGE_BANDS = ((0.0, 18.0), (18.0, 65.0), (65.0, 95.0))    # the shares path draws ages uniformly within these bands (builder)
DEFAULT_AGE_SHARES = (0.29, 0.61, 0.10)   # Starsim's default ages: the world's population


def age_shares(p: SimParamsV2) -> tuple[float, float, float]:
    """The share of agents in each age group: the fetched shares when all three are set, else the default ages'."""
    g = p.demographics
    if g.age_pct_under18 is not None and g.age_pct_18_64 is not None and g.age_pct_over65 is not None:
        return (g.age_pct_under18 / 100.0, g.age_pct_18_64 / 100.0, g.age_pct_over65 / 100.0)
    return DEFAULT_AGE_SHARES


def share_under(p: SimParamsV2, age: float) -> float:
    """The share of people younger than this age: from the country's pyramid when the scenario has one (its shares under each
    five-year age, straight lines between), else from the three shares with ages uniform within the bands. The web app does the
    same (web/lib/sim/params.ts shareUnder)."""
    g = p.demographics
    cumulative = tables.age_cumulative(g.country, g.demographics_year) if g.age_source == "un_wpp" and g.country else None
    if cumulative is not None:
        ages = tables.CUMULATIVE_AGES
        if age >= ages[-1]:
            return 1.0
        k = int(age // 5)
        return cumulative[k] + (cumulative[k + 1] - cumulative[k]) * (age - ages[k]) / 5
    return sum(s * max(0.0, min(age, b) - a) / (b - a) for s, (a, b) in zip(age_shares(p), AGE_BANDS))


def immune_at_start(p: SimParamsV2) -> float:
    """The share of everyone immune at the start: the shares of each stretch of ages between the age limits (schema_v2
    immune_share), weighted by the people in it (web/lib/sim/params.ts immuneAtStart)."""
    d = p.disease
    limits = sorted(set(d.immune_ages()))
    if not limits:
        return d.immune_at_start
    edges = [0.0] + [float(a) for a in limits] + [float("inf")]
    total = 0.0
    for lo, hi in zip(edges, edges[1:]):
        people = (1.0 if hi == float("inf") else share_under(p, hi)) - share_under(p, lo)
        total += people * d.immune_share(lo, hi)
    return total


def susceptible_by_group(p: SimParamsV2) -> tuple[float, float, float]:
    """The share of each age group (0-17, 18-64, 65+) susceptible at the start, with the immunity's age limits."""
    d = p.disease
    edges = sorted({0.0, 18.0, 65.0, *(float(a) for a in d.immune_ages())}) + [float("inf")]
    under = lambda age: 1.0 if age == float("inf") else share_under(p, age)
    out = []
    for lo, hi in ((0.0, 18.0), (18.0, 65.0), (65.0, float("inf"))):
        people = immune = 0.0
        for a, b in zip(edges, edges[1:]):
            if a >= lo and b <= hi:
                n = under(b) - under(a)
                people += n
                immune += n * d.immune_share(a, b)
        out.append(1.0 - immune / people if people > 0 else 1.0)
    return tuple(out)


def r_start(p: SimParamsV2) -> float:
    """R at the start: R0 times the share susceptible. With immunity by age the groups differ: on the age-structured network
    it is the next-generation value rho(C · diag(rel_sus × susceptible)) (run audit, 2026-12-07: with adults 80% immune the
    plain product said 0.86 where Starsim's Rt() gives 1.32 and the outbreak takes off)."""
    R0 = approx_r0(p)
    if p.disease.library is not None or not p.disease.immune_ages():
        return R0 * (1 - immune_at_start(p))
    r = np.array(p.disease.rel_sus_age.as_tuple())
    if p.network.network_type != "age_structured":
        # everyone meets everyone: each group counts by its share and its susceptibility (review: with the elderly twice as
        # susceptible and the adults immune, the plain product said 1.30 where Starsim's Rt() gives 0.76)
        weights = np.array(age_shares(p)) * r
        return R0 * float(weights @ np.array(susceptible_by_group(p))) / float(weights.sum()) if weights.sum() > 0 else 0.0
    rho = lambda weights: float(np.linalg.eigvals(contact_matrix(p) @ np.diag(weights)).real.max())
    whole = rho(r)
    return R0 * rho(r * np.array(susceptible_by_group(p))) / whole if whole > 0 else 0.0


def generation_days(d: DiseaseParams, stages: int | None = None) -> float:
    """The mean time from an infection to the infections it causes, while few are immune and without measures. People infect
    at a constant rate while infectious, so within the infectious period that is the mean age of a period met at a random
    moment, (m² + s²) / 2m for a period of mean m and sd s: half the period when everyone's lasts the same, the whole mean
    when it is exponential. With a latent period L before it that does not transmit, the time is L's mean plus that; where
    the latent period transmits at rel_trans_exposed (rho) of the infectious rate, the two are weighed by what each passes on:
    (rho E[L²]/2 + E[I] E[L] + E[I²]/2) / (rho E[L] + E[I]). A fitted R0 follows from it: the counts give a growth rate, and
    the longer this time, the higher the R0 that grows that fast.

    stages is the most Erlang stages a compartmental run lays a period out as (sim/model.py MAX_STAGES), for the time of that
    model: its periods have the spread of k = round((m/s)²) stages from 1 to that many, so a spread above about 0.82 of the
    mean runs as an exponential and a period that is the same for everyone as the most stages (review, 2026-12-12: a period of
    mean 5 and sd 9 was said to give 10.6 days where the fitted model has 5.0)."""
    def moments(dur) -> tuple[float, float]:
        m = float(dur.mean_days)
        cv2 = 0.0 if dur.dist == "constant" else (float(dur.sd_days) / m) ** 2
        if stages is not None:
            cv2 = 1.0 / (min(max(round(1.0 / cv2), 1), stages) if cv2 > 0 else stages)
        return m, m * m * (1 + cv2)

    m, m2 = moments(d.dur_inf)
    weight = asymp_factor(d)        # what the infectious period passes on, beside the latent period's rel_trans_exposed
    if d.model not in LATENT_MODELS or d.dur_exp is None:
        return m2 / (2 * m)
    l, l2 = moments(d.dur_exp)
    rho = float(d.rel_trans_exposed)
    return (rho * l2 / 2 + weight * (m * l + m2 / 2)) / (rho * l + weight * m)


def exposed_days(d: DiseaseParams) -> float:
    """The mean latent period (0 outside the latent models)."""
    if d.model not in LATENT_MODELS or d.dur_exp is None:
        return 0.0
    return float(d.dur_exp.mean_days)


class R0Unreachable(ValueError):
    def __init__(self, target: float, maximum: float, levers: tuple[str, ...]):
        self.target, self.maximum, self.levers = target, maximum, levers
        super().__init__(f"R0 {target:g} is not reachable: the most the contacts and infectious period can carry is "
                         f"{maximum:.2f}; raise {' or '.join(levers)}")


def per_contact_rate(beta: float) -> float:
    """Transmissions per contact per day at network_beta 1."""
    return beta / 365.0


def asymp_factor(d: DiseaseParams) -> float:
    return 1.0 - d.p_asymp * (1.0 - d.rel_trans_asymp) if d.model == "seiar" else 1.0


def infectious_days(d: DiseaseParams) -> float:
    """The mean infectious period."""
    return float(d.dur_inf.mean_days)


def effective_days(d: DiseaseParams) -> float:
    """The transmission-weighted days of one infection: the infectious days scaled by the asymptomatic factor
    (seiar) plus the exposed days at rel_trans_exposed, whatever the agent's track (Part 2, 4.3 and 4.4)."""
    return infectious_days(d) * asymp_factor(d) + d.rel_trans_exposed * exposed_days(d)


def contact_matrix(p: SimParamsV2) -> np.ndarray:
    """The age-structured network's matrix as configured: rows source, columns target (Part 2, 5.3)."""
    return np.array(p.network.contacts.as_rows(), dtype=float)


def age_range_share(shares, lo: float, hi: float) -> float:
    """The share of agents aged lo to hi (hi excluded) when ages are uniform within the three bands."""
    total = 0.0
    for s, (a, b) in zip(shares, AGE_BANDS):
        total += s * max(0.0, min(hi, b) - max(lo, a)) / (b - a)
    return total


def hybrid_contacts(p: SimParamsV2) -> float:
    """Part 2, 5.5: sum over the four layers of beta_l × c_l, c_l the agent-weighted mean daily contacts of layer l: the household size
    itself for households (a member of a Poisson(λ) household has λ other members on average), the layer's contacts times the share of
    agents in its age range for schools and workplaces, the community contacts as given."""
    n, s, lb = p.network, age_shares(p), p.network.layer_beta
    return (lb.household * n.household_size
            + lb.school * n.school_contacts * age_range_share(s, n.school_age_min, n.school_age_max)
            + lb.work * n.work_contacts * age_range_share(s, n.work_age_min, n.work_age_max)
            + lb.community * n.community_contacts)


def r0_is_approximate(p: SimParamsV2) -> bool:
    """Starsim's own R0() is not the scenario's on a network of real contacts (the hybrid network, Poisson or lasting contacts): those
    run as agents. On the hybrid network and with Poisson contacts the R0 here counts each contact once (saturating); with lasting
    contacts no formula holds and the run delivers less than the R0 shown."""
    if p.disease.library is not None:
        return False            # the run's transmission rate is scaled until Starsim's own R0() is the target
    n = p.network
    return n.network_type == "hybrid" or n.contact_duration_days > 0 or (n.network_type == "random" and n.contacts_dist == "poisson")


def saturates(p: SimParamsV2) -> str | None:
    """How a contact saturates on the scenario's network (network audit, 2026-12-07). On a network of real contacts a contact can be
    infected once, so transmission is a chance, not a rate: "lasting" on the hybrid network (a contact kept through the infection:
    1 - exp(-rate x days)), "daily" with fresh Poisson contacts (1 - exp(-rate) each day). None where contact is well mixed or
    by a matrix, and with contacts lasting some days, where no formula holds."""
    n = p.network
    if n.network_type == "hybrid":
        return "lasting"
    if n.network_type == "random" and n.contacts_dist == "poisson" and n.contact_duration_days == 0:
        return "daily"
    return None


# 16-point Gauss-Hermite nodes and weights (weights over sqrt(pi)), for a lognormal infectious period; the web app has the same
GH_X = (-4.688738939305819, -3.869447904860123, -3.176999161979956, -2.5462021578474814, -1.9517879909162539, -1.3802585391988809,
        -0.8229514491446559, -0.27348104613815244, 0.27348104613815244, 0.8229514491446559, 1.3802585391988809, 1.9517879909162539,
        2.5462021578474814, 3.176999161979956, 3.869447904860123, 4.688738939305819)
GH_W = (1.4978147231618314e-10, 1.3094732162868187e-07, 1.5300032162487316e-05, 0.0005259849265739094, 0.007266937601184743,
        0.04728475235401403, 0.15833837275094964, 0.28656852123801213, 0.28656852123801213, 0.15833837275094964, 0.04728475235401403,
        0.007266937601184743, 0.0005259849265739094, 1.5300032162487316e-05, 1.3094732162868187e-07, 1.4978147231618314e-10)


def never_infected(dur, a: float) -> float:
    """E[exp(-a x T)] for the infectious period T: the chance a contact kept through it escapes at rate a a day."""
    m = float(dur.mean_days)
    if dur.dist == "constant" or dur.sd_days is None:
        return math.exp(-a * m)
    sd = float(dur.sd_days)
    if dur.dist == "gamma":
        return (1.0 + a * sd * sd / m) ** (-(m * m) / (sd * sd))
    sigma2 = math.log(1.0 + (sd * sd) / (m * m))
    mu = math.log(m) - sigma2 / 2.0
    return sum(w * math.exp(-a * math.exp(mu + math.sqrt(2.0 * sigma2) * x)) for x, w in zip(GH_X, GH_W))


def gamma_p(a: float, x: float) -> float:
    """The regularized lower incomplete gamma function P(a, x): a series below a + 1, a continued fraction above (the web app's
    gammaP is the same steps, so the two agree; scipy's gammainc to about 1e-13)."""
    if x <= 0.0:
        return 0.0
    front = math.exp(-x + a * math.log(x) - math.lgamma(a))
    if x < a + 1.0:
        term = total = 1.0 / a
        for n in range(1, 2000):
            term *= x / (a + n)
            total += term
            if term < total * 1e-16:
                break
        return total * front
    tiny = 1e-300
    b = x + 1.0 - a
    c = 1.0 / tiny
    d = 1.0 / b
    h = d
    for i in range(1, 2000):
        an = -i * (i - a)
        b += 2.0
        d = an * d + b
        d = tiny if abs(d) < tiny else d
        c = b + an / c
        c = tiny if abs(c) < tiny else c
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < 1e-16:
            break
    return 1.0 - front * h


SUS_LEVELS = 5              # epichat/sim/model.py's: equal-probability classes that stand for a gamma-distributed susceptibility


@lru_cache(maxsize=64)
def susceptibility_levels(cv: float) -> tuple[float, ...]:
    """The mean of each of SUS_LEVELS equal-probability classes of a gamma with mean 1 and coefficient of variation cv: the
    susceptibility classes the model is built with (epichat/sim/model.py susceptibility_levels, which uses scipy), (1,) for none."""
    if cv <= 0:
        return (1.0,)
    a = 1.0 / (cv * cv)
    upper = [0.0]
    for k in range(1, SUS_LEVELS):
        lo, hi = 0.0, a + 1.0
        while gamma_p(a, hi) < k / SUS_LEVELS:
            hi *= 2.0
        for _ in range(200):
            mid = (lo + hi) / 2.0
            if mid == lo or mid == hi:
                break
            if gamma_p(a, mid) < k / SUS_LEVELS:
                lo = mid
            else:
                hi = mid
        upper.append(gamma_p(a + 1.0, hi))
    upper.append(1.0)
    return tuple((upper[k + 1] - upper[k]) * SUS_LEVELS for k in range(SUS_LEVELS))


def infections_per_contact(p: SimParamsV2, a: float, how: str) -> float:
    """The expected infections of one daily contact slot at per-contact rate a a day: over the tracks (seiar: symptomatic and
    asymptomatic), the age groups' susceptibility and the susceptibility classes (rel_sus_cv). "lasting": the chance the one
    contact is infected at all; "daily": a fresh contact each day, each infected with chance 1 - exp(-rate). The age groups are
    weighted by their share of everyone in every layer (schools' contacts are younger: a few percent off with rel_sus_age far
    from 1), and the latent period is taken at its mean."""
    d = p.disease
    tracks = [(1.0 - d.p_asymp, 1.0), (d.p_asymp, d.rel_trans_asymp)] if d.model == "seiar" else [(1.0, 1.0)]
    latent = exposed_days(d)
    levels = susceptibility_levels(d.rel_sus_cv)
    total = 0.0
    for share, by_age in zip(age_shares(p), d.rel_sus_age.as_tuple()):
        for level in levels:
            r = by_age * level
            for weight, f in tracks:
                if how == "lasting":
                    got = 1.0 - never_infected(d.dur_inf, a * r * f) * math.exp(-a * r * d.rel_trans_exposed * latent)
                else:
                    got = infectious_days(d) * (1.0 - math.exp(-a * r * f)) + latent * (1.0 - math.exp(-a * r * d.rel_trans_exposed))
                total += share * weight * got / len(levels)
    return total


def layer_contacts(p: SimParamsV2) -> list[tuple[float, float]]:
    """The hybrid network's layers as (mean daily contacts, the layer's beta): hybrid_contacts' terms."""
    n, s, lb = p.network, age_shares(p), p.network.layer_beta
    return [(n.household_size, lb.household), (n.school_contacts * age_range_share(s, n.school_age_min, n.school_age_max), lb.school),
            (n.work_contacts * age_range_share(s, n.work_age_min, n.work_age_max), lb.work), (n.community_contacts, lb.community)]


def contact_scale(p: SimParamsV2) -> float:
    n = p.network
    r = p.disease.rel_sus_age.as_tuple()
    s = age_shares(p)
    mean_r = sum(si * ri for si, ri in zip(s, r))
    if n.network_type == "age_structured":
        # Each target group's column of the next-generation matrix scales by its susceptibility: rho(C · diag(r)) (Part 2, 4.4).
        contacts = float(np.linalg.eigvals(contact_matrix(p) @ np.diag(r)).real.max())
    elif n.network_type == "hybrid":
        contacts = hybrid_contacts(p) * mean_r
    else:
        contacts = n.n_contacts * mean_r
    return contacts * n.network_beta * effective_days(p.disease)


def r0_at(p: SimParamsV2, beta: float) -> float:
    """The R0 a beta gives on the scenario's network: the rate formula (contact_scale) where contact is well mixed or by a matrix,
    and with lasting contacts (approximate there); each contact counted once on the hybrid network and with Poisson contacts."""
    how = saturates(p)
    if how is None:
        return contact_scale(p) * per_contact_rate(beta)
    a = per_contact_rate(beta) * p.network.network_beta
    if how == "lasting":
        return sum(c * infections_per_contact(p, a * b, how) for c, b in layer_contacts(p))
    return p.network.n_contacts * infections_per_contact(p, a, how)


def weighted_cfr(p: SimParamsV2) -> float:
    """The population case fatality ratio: the groups' values weighted by their shares (the scalar where a group has none)."""
    return float(sum(s * q for s, q in zip(age_shares(p), p.disease.death_probabilities())))


BETA_MAX = 1000.0      # the registry's upper bound on disease.beta


def approx_r0(p: SimParamsV2) -> float:
    if p.disease.library is not None:
        return float(p.disease.r0_target)      # exact: the builder scales the library disease's rate to it
    return r0_at(p, p.disease.beta)


def r0_reduced(p: SimParamsV2, scale: float) -> float:
    """The R0 with the per-contact rate cut by a share (a contact or transmission reduction): on a network of real contacts less
    than proportionally, since contacts that were certain to be infected mostly still are."""
    if p.disease.library is not None:
        return float(p.disease.r0_target) * (1.0 - scale)
    return r0_at(p, p.disease.beta * (1.0 - scale))


def max_r0(p: SimParamsV2) -> float:
    return r0_at(p, BETA_MAX)


def calibrate_beta(p: SimParamsV2, target_r0: float) -> float:
    scale = contact_scale(p)
    if scale <= 0 or target_r0 > max_r0(p):
        levers = {"hybrid": HYBRID_LEVERS, "age_structured": AGE_LEVERS}.get(p.network.network_type, RANDOM_LEVERS)
        raise R0Unreachable(target_r0, max_r0(p), levers)
    if saturates(p) is None:
        return 365.0 * target_r0 / scale
    # r0_at rises with beta: halve the bracket until the R0 is the target to a part in a million million. Near its ceiling the R0 is
    # flat to the last bit, so stopping there (not at the bracket's last bit) keeps this and the web app on the same beta.
    lo, hi = 0.0, BETA_MAX
    for _ in range(200):
        mid = (lo + hi) / 2.0
        value = r0_at(p, mid)
        if abs(value - target_r0) <= 1e-12 * target_r0 or mid == lo or mid == hi:
            return mid
        if value < target_r0:
            lo = mid
        else:
            hi = mid
    return hi


def clamp_beta(beta: float) -> float:
    return round(min(BETA_MAX, max(0.001, beta)), 6)


def with_r0(p: SimParamsV2, target_r0: float) -> SimParamsV2:
    out = p.model_copy(deep=True)
    if p.disease.library is not None:
        out.disease.r0_target = float(target_r0)
        return out
    out.disease.beta = clamp_beta(calibrate_beta(p, target_r0))
    return out


def recalibrate_beta(p: SimParamsV2, r0_before: float, before: SimParamsV2) -> SimParamsV2:
    """After a change, hold the R0 the user confirmed; a changed beta means a new
    intended R0, read on the network it was set on (so the beta comes back unchanged)."""
    if p.disease.library is not None:
        return p                # its R0 is the target itself, whatever else changes
    target = approx_r0(p) if abs(p.disease.beta - before.disease.beta) > 1e-4 else r0_before
    try:
        return with_r0(p, target)
    except R0Unreachable:
        return p
