"""The bundled country tables of Part 2 (section 10) and their loaders: the UN WPP 2024 age pyramids (2024 and 2030) and projected crude
birth rates (2020 to 2050), the UN household sizes (2026 database), and the Prem et al. 2021 contact matrices aggregated to the three age
groups. Every loader is cached, takes an ISO3 code in any case and returns None for a country its table does not know. The tables are
written by scripts/fetch_un_wpp_tables.py, scripts/fetch_household_size.py and scripts/fetch_contact_matrices.py."""
from __future__ import annotations

import csv
from functools import lru_cache
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[1] / "data"
AGE_YEARS = (2024, 2030)
MAX_AGE = 100                                      # the pyramid's last single age (100 and over)
PREM_BANDS = tuple(range(0, 80, 5))               # sixteen five-year bands, the last one 75 and over
MX_YEARS = (2020, 2030)                            # the decades of death rates by age around the pyramids' years
MX_AGES = (0, 1) + tuple(range(5, 101, 5))         # the lower edges of their age groups; the last is 100 and over
GROUP_BOUNDS = ((0, 18), (18, 65), (65, MAX_AGE + 1))   # children, adults, elderly on single ages


def _rows(name: str) -> list[dict]:
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def _band_ages(b: int) -> list[int]:
    start = PREM_BANDS[b]
    return list(range(start, MAX_AGE + 1 if b == len(PREM_BANDS) - 1 else start + 5))


@lru_cache(maxsize=1)
def _pyramids() -> dict[tuple[str, int], np.ndarray]:
    out: dict[tuple[str, int], np.ndarray] = {}
    for r in _rows("un_wpp_age.csv"):
        out.setdefault((r["iso3"], int(r["year"])), np.zeros(MAX_AGE + 1))[int(r["age"])] = float(r["pop_thousands"])
    return out


def pyramid_year(year: int) -> int:
    """The bundled pyramid year nearest to the scenario's demographics year."""
    return min(AGE_YEARS, key=lambda y: (abs(y - year), y))


def age_histogram(iso3: str, year: int = 2024) -> np.ndarray | None:
    h = _pyramids().get((iso3.upper(), pyramid_year(year)))
    return None if h is None else h.copy()


CUMULATIVE_AGES = tuple(range(0, MAX_AGE + 1, 5))


def age_cumulative(iso3: str, year: int = 2024) -> list[float] | None:
    """The share of people younger than each of CUMULATIVE_AGES (0, 5, ..., 100), from the pyramid, to five decimals: what the web
    app carries (web/data/country_demographics.json) to estimate the share of people in a stretch of ages as this package does."""
    h = age_histogram(iso3, year)
    if h is None:
        return None
    total = float(h.sum())
    return [round(float(h[:age].sum()) / total, 5) for age in CUMULATIVE_AGES]


@lru_cache(maxsize=1)
def _mx() -> dict[tuple[str, int], np.ndarray]:
    out: dict[tuple[str, int], np.ndarray] = {}
    for r in _rows("un_wpp_mx.csv"):
        out.setdefault((r["iso3"], int(r["year"])), np.zeros(len(MX_AGES)))[MX_AGES.index(int(r["age_start"]))] = float(r["mx"])
    return out


def death_rates_by_age(iso3: str, year: int = 2024) -> np.ndarray | None:
    """The country's UN death rate (per person per year, both sexes) at each single age 0 to 100, for a year between the two
    bundled decades (a year outside them takes the nearer one); None for a country the table does not know."""
    lo, hi = (_mx().get((iso3.upper(), y)) for y in MX_YEARS)
    if lo is None or hi is None:
        return None
    w = min(1.0, max(0.0, (year - MX_YEARS[0]) / (MX_YEARS[1] - MX_YEARS[0])))
    groups = (1 - w) * lo + w * hi
    return groups[np.searchsorted(MX_AGES, np.arange(MAX_AGE + 1), side="right") - 1]


def shares_from_histogram(h: np.ndarray) -> tuple[float, float, float]:
    total = float(h.sum())
    c, a, e = (float(h[lo:hi].sum() / total) for lo, hi in GROUP_BOUNDS)
    return c, a, e


def age_shares(iso3: str, year: int = 2024) -> tuple[float, float, float] | None:
    h = age_histogram(iso3, year)
    return None if h is None else shares_from_histogram(h)


def countries() -> list[str]:
    return sorted({iso3 for iso3, year in _pyramids() if year == AGE_YEARS[0]})


@lru_cache(maxsize=1)
def _birth_rates() -> dict[str, dict[int, float]]:
    out: dict[str, dict[int, float]] = {}
    for r in _rows("un_wpp_cbr.csv"):
        out.setdefault(r["iso3"], {})[int(r["year"])] = float(r["cbr"])
    return out


def birth_rate_series(iso3: str, start_year: int, n_years: int) -> list[float] | None:
    """Crude birth rates per 1,000 for n_years from start_year; a year outside the table takes its nearest year."""
    rates = _birth_rates().get(iso3.upper())
    if not rates:
        return None
    years = sorted(rates)
    return [rates[min(years, key=lambda y: abs(y - (start_year + i)))] for i in range(n_years)]


@lru_cache(maxsize=1)
def _households() -> dict[str, float]:
    return {r["iso3"]: float(r["household_size"]) for r in _rows("un_household_size.csv")}


def household_size(iso3: str) -> float | None:
    return _households().get(iso3.upper())


CONTACT_LAYERS = ("home", "school", "work", "community")       # Prem's four settings; "all" is their sum


@lru_cache(maxsize=1)
def _contacts() -> dict[str, dict[str, np.ndarray]]:
    """iso3 -> setting -> the three-group matrix (rows source, columns target), from scripts/fetch_contact_matrices.py."""
    groups = ("children", "adults", "elderly")
    out: dict[str, dict[str, np.ndarray]] = {}
    for r in _rows("contact_matrices.csv"):
        out.setdefault(r["iso3"], {}).setdefault(r["layer"], np.zeros((3, 3)))[groups.index(r["source"]), groups.index(r["target"])] = float(r["contacts"])
    return out


@lru_cache(maxsize=1)
def _contact_studies() -> dict[str, str]:
    return {r["iso3"]: r["study"] for r in _rows("contact_matrices.csv")}


def contact_matrix(iso3: str) -> np.ndarray | None:
    """The country's matrix over all settings: Prem 2021, or Prem 2017 where 2021 lacks the country (contact_study)."""
    m = _contacts().get(iso3.upper())
    return None if m is None else m["all"].copy()


def contact_layers(iso3: str) -> dict[str, np.ndarray] | None:
    """The country's matrix in each of Prem's four settings; they add up to contact_matrix."""
    m = _contacts().get(iso3.upper())
    return None if m is None else {layer: m[layer].copy() for layer in CONTACT_LAYERS}


def contact_study(iso3: str) -> str | None:
    """"prem_2021" or "prem_2017": the tag before the colon in network.contacts_source."""
    return _contact_studies().get(iso3.upper())


def source_layers(contacts_source: str, rows) -> dict[str, np.ndarray] | None:
    """The four settings of an age-structured network whose matrix is still the bundled one of the country its source names
    (prem_2021:KEN); None for the default matrix, a user's, or a bundled one whose cells were changed since."""
    study, _, iso3 = contacts_source.partition(":")
    if not iso3 or contact_study(iso3) != study:
        return None
    layers = contact_layers(iso3)
    if layers is None or not np.allclose(sum(layers.values()), np.asarray(rows, dtype=float), atol=1e-3):
        return None
    return layers


def group_fractions(pop: np.ndarray) -> np.ndarray:
    """For each Prem band, the share of its population in each age group (16 × 3); a band with no population splits by its ages."""
    f = np.zeros((len(PREM_BANDS), 3))
    for b in range(len(PREM_BANDS)):
        ages = _band_ages(b)
        total = float(pop[ages].sum())
        for g, (lo, hi) in enumerate(GROUP_BOUNDS):
            inside = [a for a in ages if lo <= a < hi]
            f[b, g] = pop[inside].sum() / total if total > 0 else len(inside) / len(ages)
    return f


def aggregate_contacts(m16: np.ndarray, pop: np.ndarray) -> np.ndarray:
    """Prem's 16-band matrix M[a][b] (daily contacts of a participant in band a with people in band b) to the three groups, rows source S
    and columns target T, the transpose of what ss.contacts(matrix=...) takes (Part 2, 5.3): C[S][T] = sum_a sum_b w_T(a) M[a][b] f_S(b), with w_T(a) the share
    of T's population that sits in band a and f_S(b) the share of band b's population that belongs to S."""
    m16 = np.asarray(m16, dtype=float)
    f = group_fractions(pop)                                                            # f[b, S]
    band_pop = np.array([pop[_band_ages(b)].sum() for b in range(len(PREM_BANDS))])
    in_group = f * band_pop[:, None]                                                    # population of band a inside group T
    w = in_group / in_group.sum(axis=0)                                                 # w[a, T]
    return (w.T @ m16 @ f).T                                                            # [S][T]
