"""SimParamsV2: the nested parameter schema (spec 6, revised by 17 and 18).
Defaults and inclusive bounds come from the registry, so the two cannot
disagree; the validators carry the rules the registry cannot express."""
from __future__ import annotations

import math
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from epichat.schema import Intervention

from . import tables
from .registry import DEATH_MODELS, LATENT_MODELS, REGISTRY_BY_PATH, WANING_MODELS

LAYER_NEEDS = ("the age-structured network with a country's own contact matrix (fetch_demographics sets it, unchanged since), "
               "or the hybrid network; elsewhere use all")

Model = Literal["sir", "seir", "sis", "sirs", "seirs", "seiar"]
# A disease of Starsim's library (starsim.library) run in place of EpiChat's own structures (the trial of 2026-12-05). Its own
# parameters keep the library's values; EpiChat gives it a target R0, the people, the seeding and the interventions it supports.
Library = Literal["covid"]
LIBRARY_R0_BOUNDS = (0.1, 30.0)
# What a library disease runs with for now: mixing with no network, and the interventions that act on transmission or on
# susceptible people. A treatment and a behavior response are written against EpiChat's own states.
LIBRARY_INTERVENTIONS = ("vaccine", "seasonality", "transmission_reduction", "contact_reduction")
# The library disease's own age groups start at these ages. A compartmental run can target only whole groups, so a vaccine's
# age limits must fall on them (EpiChat's own model adds a limit as a group edge; a library disease's groups are fixed).
LIBRARY_AGE_EDGES = {"covid": (0, 5, 15, 35, 60, 80)}
Dist = Literal["constant", "lognormal", "gamma"]


def sim_days(sim_dur_years: float) -> int:
    return max(1, int(round(365 * sim_dur_years)))


def _field(path: str, **extra):
    spec = REGISTRY_BY_PATH[path]
    kw: dict = {"default": spec.default}
    if spec.bounds is not None:
        kw["ge"], kw["le"] = spec.bounds
    kw.update(extra)
    return Field(**kw)


def _check_bounds(path: str, value: float | None) -> None:
    if value is None:
        return
    lo, hi = REGISTRY_BY_PATH[path].bounds
    if not lo <= value <= hi:
        unit = REGISTRY_BY_PATH[path].unit or ""
        raise ValueError(f"{path} must be between {lo:g} and {hi:g} {unit}".rstrip())


class Duration(BaseModel):
    mean_days: float = Field(gt=0)
    dist: Dist = "constant"
    sd_days: Optional[float] = Field(default=None, gt=0)

    @model_validator(mode="after")
    def check_sd(self) -> "Duration":
        if self.dist != "constant" and self.sd_days is None:
            raise ValueError(f"sd_days is required when dist is '{self.dist}'")
        if self.sd_days is not None and self.sd_days > 2 * self.mean_days:
            raise ValueError("sd_days must be at most 2 × mean_days")
        return self


class Seed(BaseModel):
    mode: Literal["fraction", "count"] = "fraction"
    value: float = Field(gt=0)
    day: int = _field("disease.seed.day")

    @model_validator(mode="after")
    def check_value(self) -> "Seed":
        if self.mode == "fraction" and not 0 < self.value < 1:
            raise ValueError("value must be between 0 and 1 (exclusive) when mode is 'fraction'")
        if self.mode == "count" and (self.value < 1 or self.value != int(self.value)):
            raise ValueError("value must be an integer count of at least 1 when mode is 'count'")
        return self


AGE_GROUPS = ("children", "adults", "elderly")


class AgeMultipliers(BaseModel):
    """One multiplier per age group (Part 2, section 4.1); 1 leaves the group as it is."""
    children: float = _field("disease.rel_sus_age.children")
    adults: float = _field("disease.rel_sus_age.adults")
    elderly: float = _field("disease.rel_sus_age.elderly")

    def as_tuple(self) -> tuple[float, float, float]:
        return (self.children, self.adults, self.elderly)


class AgeFractions(BaseModel):
    """One optional probability per age group; None means the scalar applies."""
    children: Optional[float] = _field("disease.p_death_age.children")
    adults: Optional[float] = _field("disease.p_death_age.adults")
    elderly: Optional[float] = _field("disease.p_death_age.elderly")

    def any_set(self) -> bool:
        return any(v is not None for v in (self.children, self.adults, self.elderly))


class DiseaseParams(BaseModel):
    model: Model = "sir"
    library: Optional[Library] = None      # set: the library's disease runs, and model and the durations below are not used
    r0_target: Optional[float] = None      # the R0 a library disease is given: its transmission rate is scaled until Starsim's R0() is this
    beta: float = _field("disease.beta")
    dur_exp: Optional[Duration] = None
    dur_inf: Duration = Field(default_factory=lambda: Duration(mean_days=10.0))
    dur_immune: Optional[Duration] = None
    p_death: float = _field("disease.p_death")
    p_asymp: float = _field("disease.p_asymp")
    rel_trans_asymp: float = _field("disease.rel_trans_asymp")
    rel_sus_age: AgeMultipliers = Field(default_factory=AgeMultipliers)
    rel_sus_cv: float = _field("disease.rel_sus_cv")
    p_death_age: AgeFractions = Field(default_factory=AgeFractions)
    rel_trans_exposed: float = _field("disease.rel_trans_exposed")
    sis_waning: float = _field("disease.sis_waning")
    sis_imm_boost: float = _field("disease.sis_imm_boost")
    seed: Seed = Field(default_factory=lambda: Seed(value=REGISTRY_BY_PATH["disease.seed.value"].default))
    imports_per_day: float = _field("disease.imports_per_day")     # infections arriving from outside, each day of the run (manual testing, 2026-12-15)
    initial_immune_frac: float = _field("disease.initial_immune_frac")
    past_infection_frac: float = _field("disease.past_infection_frac")
    # The ages each share holds for (the owner, 2026-12-07): a fetched vaccination coverage is of recent birth cohorts, so it is the
    # share of the people under vaccinated_under_age; older people are left to the past-infection share, which can be given for the
    # people of past_infection_min_age and over. None: everyone.
    vaccinated_under_age: Optional[int] = Field(default=None, ge=1, le=120)
    past_infection_min_age: Optional[int] = Field(default=None, ge=1, le=120)

    def immune_share(self, lo: float, hi: float) -> float:
        """The share immune at the start among people aged lo to hi (a group on one side of each age limit): vaccination and past
        infection, taken as independent."""
        vaccinated = self.initial_immune_frac if self.vaccinated_under_age is None or hi <= self.vaccinated_under_age else 0.0
        infected = self.past_infection_frac if self.past_infection_min_age is None or lo >= self.past_infection_min_age else 0.0
        return 1 - (1 - vaccinated) * (1 - infected)

    def immune_ages(self) -> list[int]:
        """The age limits that matter: one whose share is above 0."""
        return [age for age, share in ((self.vaccinated_under_age, self.initial_immune_frac), (self.past_infection_min_age, self.past_infection_frac))
                if age is not None and share > 0]

    @property
    def immune_at_start(self) -> float:
        """The share immune at the start when both shares hold for everyone; with an age limit, r0.immune_at_start(params)."""
        return 1 - (1 - self.initial_immune_frac) * (1 - self.past_infection_frac)

    def death_probabilities(self) -> tuple[float, float, float]:
        """Each group's case fatality ratio: its own value, or the scalar."""
        a = self.p_death_age
        return tuple(v if v is not None else self.p_death for v in (a.children, a.adults, a.elderly))

    @model_validator(mode="after")
    def check_model_requirements(self) -> "DiseaseParams":
        if self.library is not None:
            if self.r0_target is None:
                raise ValueError("disease.r0_target is required when disease.library is set")
            if not LIBRARY_R0_BOUNDS[0] <= self.r0_target <= LIBRARY_R0_BOUNDS[1]:
                raise ValueError(f"disease.r0_target must be between {LIBRARY_R0_BOUNDS[0]:g} and {LIBRARY_R0_BOUNDS[1]:g}")
            if self.rel_sus_cv > 0:
                raise ValueError("disease.rel_sus_cv is not available with disease.library")
            return self
        if self.r0_target is not None:
            raise ValueError("disease.r0_target is only for a library disease (disease.library)")
        if self.model in LATENT_MODELS and self.dur_exp is None:
            raise ValueError("disease.dur_exp is required when disease.model is 'seir', 'seirs', or 'seiar'")
        if self.model in WANING_MODELS and self.dur_immune is None:
            raise ValueError("disease.dur_immune is required when disease.model is 'sirs' or 'seirs'")
        for name in ("dur_exp", "dur_inf", "dur_immune"):
            duration = getattr(self, name)
            if duration is not None:
                _check_bounds(f"disease.{name}.mean_days", duration.mean_days)
                _check_bounds(f"disease.{name}.sd_days", duration.sd_days)
        return self


NETWORK_TYPES = ("random", "age_structured", "hybrid")


class ContactMatrix(BaseModel):
    """The nine leaves network.contacts.<source>_<target> (Part 2, 5.3): rows source, columns target (ss.contacts(matrix=...) takes the transpose)."""
    children_children: float = _field("network.contacts.children_children")
    children_adults: float = _field("network.contacts.children_adults")
    children_elderly: float = _field("network.contacts.children_elderly")
    adults_children: float = _field("network.contacts.adults_children")
    adults_adults: float = _field("network.contacts.adults_adults")
    adults_elderly: float = _field("network.contacts.adults_elderly")
    elderly_children: float = _field("network.contacts.elderly_children")
    elderly_adults: float = _field("network.contacts.elderly_adults")
    elderly_elderly: float = _field("network.contacts.elderly_elderly")

    def as_rows(self) -> list[list[float]]:
        return [[float(getattr(self, f"{s}_{t}")) for t in AGE_GROUPS] for s in AGE_GROUPS]

    @classmethod
    def from_rows(cls, rows) -> "ContactMatrix":
        return cls(**{f"{s}_{t}": float(rows[i][j]) for i, s in enumerate(AGE_GROUPS) for j, t in enumerate(AGE_GROUPS)})


class LayerBeta(BaseModel):
    """Relative transmissibility of each hybrid layer (Part 2, 5.4; Covasim's values)."""
    household: float = _field("network.layer_beta.household")
    school: float = _field("network.layer_beta.school")
    work: float = _field("network.layer_beta.work")
    community: float = _field("network.layer_beta.community")


class NetworkParams(BaseModel):
    network_type: Literal["random", "age_structured", "hybrid"] = "random"
    n_contacts: int = _field("network.n_contacts")
    network_beta: float = _field("network.network_beta")
    contacts_dist: Literal["constant", "poisson"] = "constant"
    contact_duration_days: float = _field("network.contact_duration_days")
    contacts: ContactMatrix = Field(default_factory=ContactMatrix)
    contacts_source: str = "polymod_default"
    household_size: float = _field("network.household_size")
    school_contacts: int = _field("network.school_contacts")
    work_contacts: int = _field("network.work_contacts")
    community_contacts: int = _field("network.community_contacts")
    layer_beta: LayerBeta = Field(default_factory=LayerBeta)
    school_age_min: int = _field("network.school_age_min")
    school_age_max: int = _field("network.school_age_max")
    work_age_min: int = _field("network.work_age_min")
    work_age_max: int = _field("network.work_age_max")

    @model_validator(mode="after")
    def check_age_ranges(self) -> "NetworkParams":
        if self.school_age_min >= self.school_age_max:
            raise ValueError("network.school_age_min must be below network.school_age_max")
        if self.work_age_min >= self.work_age_max:
            raise ValueError("network.work_age_min must be below network.work_age_max")
        return self


class DemographicsParams(BaseModel):
    use_demographics: bool = False
    birth_rate: float = _field("demographics.birth_rate")
    death_rate: float = _field("demographics.death_rate")
    age_pct_under18: Optional[float] = _field("demographics.age_pct_under18")
    age_pct_18_64: Optional[float] = _field("demographics.age_pct_18_64")
    age_pct_over65: Optional[float] = _field("demographics.age_pct_over65")
    country: Optional[str] = None
    auto_demographics: bool = True
    demographics_year: int = _field("demographics.demographics_year")
    demographics_source: Optional[str] = None
    age_source: Literal["default", "shares", "un_wpp"] = "default"

    @model_validator(mode="after")
    def check_age_pcts_sum(self) -> "DemographicsParams":
        pcts = [self.age_pct_under18, self.age_pct_18_64, self.age_pct_over65]
        if all(x is not None for x in pcts):
            total = sum(pcts)
            if abs(total - 100.0) > 1.0:
                raise ValueError(f"age_pct fields must sum to 100 (got {total:.1f})")
        return self

    @field_validator("country")
    @classmethod
    def normalize_country(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip().upper()
        return v if len(v) == 3 and v.isalpha() else None


class Fit(BaseModel):
    """Part 2, 7.7: one outcome the participant knows, reached by moving one lever."""
    target: Literal["attack_rate", "peak_day", "peak_infections"]
    value: float = Field(gt=0.0)
    lever: Literal["disease.beta", "network.network_beta", "disease.rel_sus_cv", "behavior_response.scale"] = "disease.beta"

    @model_validator(mode="after")
    def check_value(self) -> "Fit":
        if self.target == "attack_rate" and self.value > 1.0:
            raise ValueError("run.fit.value is a fraction for attack_rate")
        if self.target == "peak_day" and self.value < 1:
            raise ValueError("run.fit.value is a day for peak_day")
        if self.target == "peak_day" and self.lever not in ("disease.beta", "network.network_beta"):
            raise ValueError("run.fit.target peak_day can be fitted with disease.beta or network.network_beta, not with " + self.lever)
        return self


CALIBRATION_FITTED = 3              # the fewest periods of a series a delay may leave to fit
CALIBRATION_DELAY_DAYS = 120        # the longest delay from the model's death to the reported one
DELAY_FIT_CV = 0.5                  # a fitted delay's spread over its mean, when none is given (a gamma of shape 4)
DELAY_FIT_DAYS = (7.0, 1.0)         # where the search for a fitted delay's mean starts when none is given, and its least
CALIBRATION_POINTS = (4, 400)       # the fewest and the most counts a calibration takes
CALIBRATION_PERIOD_DAYS = (1, 31)


class Calibration(BaseModel):
    """Reported cases over time, which the run's R0 is fitted to before it runs (sim/calibrate.py; calibration design, 2026-12-08).
    cases[i] is the count of the period_days days from day start_day + i × period_days of the run; population is the number
    of people the counts are of (unset: run.n_agents), and seed_people a seed count in those people. The share of infections that is reported (reporting_rate) is given, or
    fitted with the R0; so are the share infected on day 0 (fit_seed) and the day of the run the counts start on (fit_start), one or
    the other, since an earlier start and a larger seed give the same early curve. interval adds the R0's 95% interval.

    Second series (2026-12-08): deaths, the reported deaths from the disease over the same periods, beside the cases or alone
    (cases unset). The model's deaths are disease.p_death of the infections, at the end of the infectious period;
    death_reporting_rate is the share of them that is reported (given, never fitted). With both series the two agree on one R0,
    and the deaths pin the size of the epidemic, so a fitted reporting rate of the cases is better identified.

    fit_death_delay (2026-12-11; Starsim 4.0.0 takes a delay as a parameter, its issue 1653) fits the mean of the delay of the
    reported deaths with the R0. It needs both series: the cases place the epidemic in time, so the gap between the two curves
    is the delay; with deaths alone a longer delay and a later or smaller start give the same counts. The fitted delay is a
    gamma distribution of a set shape: the spread over the mean that death_delay_sd_days and death_delay_days give, or
    DELAY_FIT_CV; death_delay_days above 0 is where the search starts. Not beside fit_seed (review, 2026-12-11): counts that
    begin mid-outbreak hold deaths of infections from before the run, and no period is left out for a fitted delay, so the
    search shortened the delay to explain them (8 days for a true 21, with nothing flagged); a fitted start day places the
    counts in the epidemic and found 21."""
    cases: Optional[list[float]] = Field(default=None, min_length=CALIBRATION_POINTS[0], max_length=CALIBRATION_POINTS[1])
    deaths: Optional[list[float]] = Field(default=None, min_length=CALIBRATION_POINTS[0], max_length=CALIBRATION_POINTS[1])
    death_reporting_rate: float = Field(default=1.0, gt=0.0, le=1.0)
    # the days from the end of the infectious period, where the model's deaths fall, to the death as reported (Starsim's
    # ss.outcome(delay=)); with a spread, a gamma distribution of that mean. Given, or its mean fitted (fit_death_delay).
    death_delay_days: float = Field(default=0.0, ge=0.0, le=CALIBRATION_DELAY_DAYS)
    death_delay_sd_days: Optional[float] = Field(default=None, gt=0.0)
    fit_death_delay: bool = False
    # the days from the infection, where the model counts a case, to the case as reported (incubation and the time to a report)
    case_delay_days: float = Field(default=0.0, ge=0.0, le=CALIBRATION_DELAY_DAYS)
    case_delay_sd_days: Optional[float] = Field(default=None, gt=0.0)
    period_days: int = Field(default=7, ge=CALIBRATION_PERIOD_DAYS[0], le=CALIBRATION_PERIOD_DAYS[1])
    start_day: int = Field(default=0, ge=0)
    population: Optional[int] = Field(default=None, ge=1)
    seed_people: Optional[float] = Field(default=None, gt=0)       # a seed count as the user gave it, in those people (the run's own is in agents)
    reporting_rate: float = Field(default=1.0, gt=0.0, le=1.0)
    fit_reporting_rate: bool = False
    fit_seed: bool = False
    fit_start: bool = False
    interval: bool = True

    @model_validator(mode="after")
    def check_counts(self) -> "Calibration":
        if self.cases is None and self.deaths is None:
            raise ValueError("run.calibration needs cases, deaths or both")
        for name, counts in (("cases", self.cases), ("deaths", self.deaths)):
            if counts is not None and any(not (c >= 0) or c == float("inf") for c in counts):
                raise ValueError(f"run.calibration.{name} are counts: each must be 0 or more")
        if self.cases is not None and sum(1 for c in self.cases if c > 0) < 3:
            raise ValueError("run.calibration.cases needs at least 3 periods with cases")
        if self.cases is None and sum(1 for c in self.deaths if c > 0) < 3:
            raise ValueError("run.calibration.deaths needs at least 3 periods with deaths when there are no cases beside them")
        if self.cases is not None and self.deaths is not None and len(self.cases) != len(self.deaths):
            raise ValueError(f"run.calibration: cases ({len(self.cases)} counts) and deaths ({len(self.deaths)}) are of the same periods, so they must be as many; give 0 for a period without deaths")
        if self.cases is None and self.fit_reporting_rate:
            raise ValueError("run.calibration.fit_reporting_rate fits the share of infections reported as cases, so it needs cases")
        if (self.case_delay_days > 0 or self.case_delay_sd_days is not None) and self.cases is None:
            raise ValueError("run.calibration.case_delay_days is the delay of the reported cases, so it needs cases")
        if self.case_delay_sd_days is not None and not (0 < self.case_delay_sd_days <= 2 * self.case_delay_days):
            raise ValueError("run.calibration.case_delay_sd_days is the spread of a delay above 0, at most twice case_delay_days")
        if (self.death_delay_days > 0 or self.death_delay_sd_days is not None) and self.deaths is None:
            raise ValueError("run.calibration.death_delay_days is the delay of the reported deaths, so it needs deaths")
        if self.death_delay_sd_days is not None and not (0 < self.death_delay_sd_days <= 2 * self.death_delay_days):
            raise ValueError("run.calibration.death_delay_sd_days is the spread of a delay above 0, at most twice death_delay_days")
        if self.fit_death_delay and (self.cases is None or self.deaths is None):
            raise ValueError("run.calibration.fit_death_delay fits the delay of the reported deaths from the gap between the cases and the deaths, so it needs both; "
                             "with deaths alone give the delay (death_delay_days), or fit the seed or the start day, which absorb it")
        if self.fit_death_delay and self.fit_seed:
            raise ValueError("run.calibration fits the delay of the reported deaths beside the start day, not beside the seed: for counts that begin "
                             "mid-outbreak fit the start day (fit_start), which places the first deaths in the epidemic; or give the delay (death_delay_days)")
        if self.fit_seed and self.fit_start:
            raise ValueError("run.calibration fits the seed or the start day, not both: an earlier start and a larger seed give the same early curve")
        return self

    def skipped(self, name: str, seed_day: int) -> int:
        """The first periods of a series (cases or deaths) left out of the fit because of its delay. The model has no infections
        before its seeding, so with a delay it has no reports until the delay has passed (its mean and twice its spread), and
        counts in those periods would be read as far too many. None when the start day is fitted: the search places the counts."""
        delay, sd = (self.case_delay_days, self.case_delay_sd_days) if name == "cases" else (self.death_delay_days, self.death_delay_sd_days)
        if self.fit_start or delay <= 0 or (name == "deaths" and self.fit_death_delay):      # a fitted delay: the early deaths are what it is read from
            return 0
        clear = seed_day + delay + 2 * (sd or 0.0)          # the day from which the model's reports are whole
        return int(min(self.points(), max(0, math.floor((clear - self.start_day) / self.period_days))))

    def death_delay_cv(self) -> float:
        """The spread over the mean of a fitted delay of the reported deaths: as given, or DELAY_FIT_CV."""
        return self.death_delay_sd_days / self.death_delay_days if self.death_delay_sd_days is not None and self.death_delay_days > 0 else DELAY_FIT_CV

    def days(self) -> int:
        """The days the counts cover."""
        return self.points() * self.period_days

    def points(self) -> int:
        """The periods the counts are of."""
        return len(self.cases if self.cases is not None else self.deaths)


class RunParams(BaseModel):
    n_agents: int = _field("run.n_agents")
    sim_dur_years: float = _field("run.sim_dur_years")
    rand_seed: Optional[int] = None
    n_replicates: int = _field("run.n_replicates")
    fit: Optional[Fit] = None
    calibration: Optional[Calibration] = None
    solver: Optional[Literal["abm", "ode"]] = None    # agents or a compartmental model; unset: not chosen yet (see params/solver.py)


MAX_AGENTS = 1_000_000      # the most simulated people in a run as agents


def structure_needs_agents(p: "SimParamsV2") -> bool:
    """The five cases that run as agents whatever is chosen (params/solver.py states them with their reasons)."""
    n = p.network
    return (n.network_type == "hybrid" or (n.network_type == "random" and (n.contact_duration_days > 0 or n.contacts_dist == "poisson"))
            or any(i.type in ("treatment", "isolation") and i.delay_days > 0 for i in p.interventions))


class SimParamsV2(BaseModel):
    schema_version: Literal[2] = 2
    disease: DiseaseParams = Field(default_factory=DiseaseParams)
    network: NetworkParams = Field(default_factory=NetworkParams)
    demographics: DemographicsParams = Field(default_factory=DemographicsParams)
    interventions: list[Intervention] = Field(default_factory=list)
    run: RunParams = Field(default_factory=RunParams)

    @model_validator(mode="after")
    def check_cross_fields(self) -> "SimParamsV2":
        if self.run.n_agents > MAX_AGENTS and (self.run.solver != "ode" or structure_needs_agents(self)):
            raise ValueError(f"run.n_agents above {MAX_AGENTS:,} is only for a compartmental run (run.solver 'ode' on a scenario that does not need agents)")
        seed = self.disease.seed
        if seed.mode == "count" and seed.value > self.run.n_agents:
            raise ValueError(f"disease.seed.value ({seed.value:g}) must not exceed run.n_agents ({self.run.n_agents})")
        if self.disease.library is not None:
            n = self.network
            if not (n.network_type == "random" and n.contact_duration_days == 0 and n.contacts_dist == "constant"):
                raise ValueError("a library disease (disease.library) runs on the random network with fresh, fixed contacts each day")
            if self.disease.vaccinated_under_age is not None or self.disease.past_infection_min_age is not None:
                raise ValueError("a library disease (disease.library) takes the shares immune at the start for everyone: leave disease.vaccinated_under_age and disease.past_infection_min_age unset")
            unsupported = sorted({i.type for i in self.interventions if i.type not in LIBRARY_INTERVENTIONS})
            if unsupported:
                raise ValueError(f"a library disease (disease.library) does not take {', '.join(unsupported)}; it takes {', '.join(LIBRARY_INTERVENTIONS)}")
            if any(i.type == "contact_reduction" and i.layer != "all" for i in self.interventions):
                raise ValueError("a library disease (disease.library) has no contact layers: contact_reduction takes layer 'all'")
            if self.run.fit is not None:
                raise ValueError("run.fit is not available with a library disease (disease.library)")
            edges = LIBRARY_AGE_EDGES[self.disease.library]
            for i in self.interventions:
                for limit in (i.age_min, i.age_max):
                    if limit is not None and limit not in edges:
                        raise ValueError(f"a library disease (disease.library) has fixed age groups: a vaccine's age limit must be one of "
                                         f"{', '.join(str(e) for e in edges)}, not {limit:g}")
                if i.type == "vaccine" and i.at_age_months is not None and i.at_age_months not in [12 * e for e in edges]:
                    raise ValueError(f"a library disease (disease.library) has fixed age groups: routine vaccination (at_age_months) must be at birth (0) or at one of "
                                     f"{', '.join(str(12 * e) for e in edges if e > 0)} months, not {i.at_age_months}")
        days = sim_days(self.run.sim_dur_years)
        if seed.day > days:
            raise ValueError(f"disease.seed.day ({seed.day}) must be within the simulation ({days} days)")
        day0 = [i for i in self.interventions if i.is_day0_immunity()]          # Part 2, 7.1: at full efficacy only
        if day0:
            coverage = min(day0[-1].coverage or 0.0, 0.99)
            if self.disease.initial_immune_frac > 0 and abs(self.disease.initial_immune_frac - coverage) > 1e-9:
                raise ValueError("a vaccine with start_day 0 and disease.initial_immune_frac were both given with different values; set one of them")
            self.disease.initial_immune_frac = coverage
            self.interventions = [i for i in self.interventions if not i.is_day0_immunity()]
        if any(i.type == "vaccine" and i.kind == "routine" for i in self.interventions) and not self.demographics.use_demographics:
            raise ValueError("routine vaccination (interventions[].at_age_months) reaches each birth cohort as it comes to the age, so the scenario "
                             "needs births and deaths (demographics.use_demographics); without them use a campaign")
        responses = [i for i in self.interventions if i.type == "behavior_response"]
        if len(responses) > 1:
            raise ValueError("interventions may hold one behavior_response entry")
        if self.run.fit is not None and self.run.fit.lever == "behavior_response.scale" and not responses:
            raise ValueError("run.fit.lever behavior_response.scale needs a behavior_response entry in interventions")
        c = self.run.calibration
        if c is not None:
            if self.run.fit is not None:
                raise ValueError("run.calibration and run.fit were both given: fit to the reported cases or to one known outcome, not both")
            if self.disease.library is not None:
                raise ValueError("run.calibration is not available with a library disease (disease.library)")
            if c.deaths is not None and not (self.disease.model in DEATH_MODELS and max(self.disease.death_probabilities()) > 0):
                raise ValueError("run.calibration.deaths needs a disease that kills: set disease.p_death (the share of infections that die) on a model with recovery")
            for name in ("cases", "deaths"):
                if getattr(c, name) is not None and c.points() - c.skipped(name, seed.day) < CALIBRATION_FITTED:
                    raise ValueError(f"run.calibration: the delay of the {name} leaves fewer than {CALIBRATION_FITTED} periods to fit (the model has no reports "
                                     "until the delay has passed since its start): give more counts, a shorter delay, or fit the start day (fit_start)")
            if c.fit_seed and seed.day != 0:
                raise ValueError("run.calibration.fit_seed fits the share infected on day 0, so disease.seed.day must be 0")
            start = 0 if c.fit_start else c.start_day
            if start + c.days() > days:
                raise ValueError(f"run.calibration: the counts cover {c.days()} days from day {start}, past the end of the simulation ({days} days); "
                                 "lengthen run.sim_dur_years or give fewer counts")
            if not c.fit_start and seed.day >= start + c.days():
                raise ValueError(f"run.calibration: the seeding (day {seed.day}) is after the counts end (day {start + c.days()}), so the model has no cases to fit to them")
            # the fit is of a compartmental model (sim/calibrate.py), which has no clock per person and no contact layers
            if any(i.type == "treatment" and i.delay_days > 0 for i in self.interventions):
                raise ValueError("run.calibration is fitted with a compartmental model, which cannot delay a treatment: set the treatment's delay_days to 0")
            if any(i.type == "isolation" and i.delay_days > 0 for i in self.interventions):
                raise ValueError("run.calibration is fitted with a compartmental model, which cannot delay an isolation: set the isolation's delay_days to 0")
            if self.network.network_type == "hybrid" and any(i.type == "contact_reduction" and i.layer != "all" for i in self.interventions):
                raise ValueError("run.calibration is fitted with a compartmental model, which has no households, schools or workplaces: "
                                 "a contact_reduction takes layer 'all' here")
        if self.network.network_type != "hybrid":
            # the age-structured network has Prem's four settings while its matrix is a country's own (network audit, 2026-12-07)
            layered = self.network.network_type == "age_structured" and tables.source_layers(self.network.contacts_source, self.network.contacts.as_rows()) is not None
            for i in self.interventions:
                if i.type == "contact_reduction" and i.layer != "all" and not layered:
                    raise ValueError(f"interventions[].layer {i.layer} needs contacts by setting: {LAYER_NEEDS}")
        return self
