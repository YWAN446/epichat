"""EpiChat parameter ranking: hard filters, then a weighted score over table columns.

No papers are read at run time. Every input to the score is a column in
parameters.csv; `caveat` is carried through to the output but never scored.

    from rank import load, rank, Scenario
    rows = load("parameters.csv")
    for r in rank(rows, Scenario(quantity="r0", disease="measles",
                                 country="Kenya", setting="community")):
        print(r.score, r.label, r.row["row_id"])

CLI:
    python3 rank.py --quantity r0 --disease measles --country Kenya
    python3 rank.py --validate
    python3 rank.py --selftest
"""
from __future__ import annotations

import argparse, csv, math, os
from dataclasses import dataclass, field
from typing import Optional

import signal
try:                                     # do not traceback when piped to `head`
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
except (AttributeError, ValueError):
    pass

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------------------
# Scenario
# ---------------------------------------------------------------------------

@dataclass
class Scenario:
    """What the user asked for. Any field left None is simply not scored."""
    quantity: str
    disease: Optional[str] = None
    age_band: Optional[str] = None          # "0-17", "65+", "40"
    severity: Optional[str] = None
    symptom_status: Optional[str] = None
    country: Optional[str] = None
    region: Optional[str] = None
    income: Optional[str] = None
    setting: Optional[str] = None
    variant: Optional[str] = None
    year: Optional[int] = None
    interventions: Optional[str] = None
    immunity_context: Optional[str] = None
    immunity_source: Optional[str] = None
    doses: Optional[int] = None
    time_since_dose_weeks: Optional[str] = None   # "2-4", "25+", "any"
    delay_window_days: Optional[str] = None       # "3", "5", "any"
    endpoint: Optional[str] = None
    contact_definition: Optional[str] = None
    immunity_outcome: Optional[str] = None
    require_interval: bool = False          # sensitivity analysis: prefer real intervals
    allow_cross_disease: Optional[bool] = None   # default: only for shared quantities


# ---------------------------------------------------------------------------
# Hard filters. A row that fails any of these is not scored at all.
# ---------------------------------------------------------------------------

# Quantities that describe behaviour or contact structure rather than the
# pathogen, so evidence from another disease is admissible (with a penalty).
SHARED_QUANTITIES = {
    "school_closure_scale", "distancing_scale", "mask_scale",
    "behaviour_response_scale", "contacts_daily",
}

# Quantities where an attribute must match exactly or the row is meaningless.
EXACT_FILTERS = {
    "infectious_days_presymptomatic": ["endpoint"],
    "vaccine_efficacy": ["doses", "immunity_outcome"],
    "immunity_duration_months": ["immunity_outcome", "immunity_source"],
    "incubation_days": ["endpoint"],
    "contacts_daily": ["contact_definition"],
}


def passes_filters(row: dict, sc: Scenario) -> tuple[bool, str]:
    if row["quantity"] != sc.quantity:
        return False, "wrong quantity"
    cross_ok = sc.allow_cross_disease
    if cross_ok is None:
        cross_ok = sc.quantity in SHARED_QUANTITIES
    if sc.disease and row["disease"] != sc.disease and not cross_ok:
        return False, f"wrong disease ({row['disease']})"
    for col in EXACT_FILTERS.get(sc.quantity, []):
        want = getattr(sc, col, None)
        if want is None:
            continue
        have = row.get(col, "")
        if have == "":
            continue  # unspecified in the table: scored, not filtered out
        if str(have) != str(want):
            return False, f"{col}={have} not {want}"
    if sc.require_interval and row["interval_type"] in ("none", ""):
        return False, "no interval recorded"
    return True, ""


# ---------------------------------------------------------------------------
# Weights. low=1, med=2, high=4. 0 = not scored for this quantity.
# The first seven rows reproduce the agreed matrix; the rest extend it.
# ---------------------------------------------------------------------------
L, M, H = 1.0, 2.0, 4.0

WEIGHTS: dict[str, dict[str, float]] = {
    # quantity                      disease loc  age  setting var  period imm  evidence
    "r0":                      dict(disease=H, location=M, age=L, setting=H, variant=H, period=L, immunity=0, evidence=M),
    "r_effective":             dict(disease=H, location=M, age=L, setting=H, variant=H, period=M, immunity=H, evidence=M),
    "incubation_days":         dict(disease=H, location=L, age=L, setting=L, variant=H, period=L, immunity=L, evidence=M),
    "latent_days":             dict(disease=H, location=L, age=L, setting=L, variant=H, period=L, immunity=L, evidence=M),
    "infectious_days":         dict(disease=H, location=L, age=L, setting=H, variant=M, period=L, immunity=L, evidence=M),
    "infectious_days_pcr":     dict(disease=H, location=L, age=L, setting=H, variant=M, period=L, immunity=L, evidence=M),
    "infectious_days_presymptomatic": dict(disease=H, location=L, age=L, setting=H, variant=M, period=L, immunity=L, evidence=M),
    "cfr":                     dict(disease=H, location=H, age=H, setting=H, variant=H, period=H, immunity=H, evidence=M),
    "ifr":                     dict(disease=H, location=H, age=H, setting=H, variant=H, period=H, immunity=H, evidence=M),
    "severity_hr":             dict(disease=H, location=M, age=H, setting=M, variant=H, period=M, immunity=H, evidence=M),
    "contacts_daily":          dict(disease=M, location=H, age=M, setting=H, variant=0, period=H, immunity=0, evidence=M),
    "contacts_per_case":       dict(disease=H, location=H, age=M, setting=H, variant=0, period=H, immunity=0, evidence=M),
    "immunity_duration_months":dict(disease=H, location=L, age=L, setting=M, variant=H, period=M, immunity=M, evidence=M),
    "asymptomatic_fraction":   dict(disease=H, location=L, age=H, setting=M, variant=M, period=L, immunity=M, evidence=M),
    "vaccine_efficacy":        dict(disease=H, location=M, age=M, setting=L, variant=H, period=M, immunity=H, evidence=M, recency=H),
    "treatment_efficacy":      dict(disease=H, location=M, age=M, setting=H, variant=M, period=M, immunity=H, evidence=M, recency=H),
    "treatment_delay_days":    dict(disease=H, location=M, age=L, setting=H, variant=0, period=M, immunity=0, evidence=M),
    "presymptomatic_transmission_fraction":
                               dict(disease=H, location=L, age=L, setting=M, variant=H, period=L, immunity=L, evidence=M),
    "school_closure_scale":    dict(disease=M, location=H, age=M, setting=H, variant=L, period=H, immunity=M, evidence=M),
    "distancing_scale":        dict(disease=L, location=H, age=M, setting=H, variant=0, period=H, immunity=0, evidence=M),
    "mask_scale":              dict(disease=H, location=M, age=M, setting=H, variant=L, period=M, immunity=0, evidence=M),
    "susceptibility_cv":       dict(disease=H, location=M, age=L, setting=M, variant=M, period=L, immunity=M, evidence=M),
    "behaviour_response_scale":dict(disease=M, location=H, age=L, setting=M, variant=0, period=H, immunity=0, evidence=M),
}
DEFAULT_WEIGHTS = dict(disease=H, location=M, age=M, setting=M, variant=M,
                       period=M, immunity=M, evidence=M)

# ---------------------------------------------------------------------------
# Graded match functions. Each returns 0..1, or None when the scenario is silent
# (the attribute then drops out of both numerator and denominator).
# ---------------------------------------------------------------------------

REGION_OF = {
    "united states": "na", "canada": "na",
    "united kingdom": "eu", "scotland": "eu", "england": "eu", "netherlands": "eu",
    "france": "eu", "germany": "eu", "italy": "eu", "spain": "eu", "denmark": "eu",
    "belgium": "eu", "luxembourg": "eu", "iceland": "eu", "portugal": "eu",
    "china": "eap", "south korea": "eap", "japan": "eap", "australia": "eap",
    "bangladesh": "sa", "india": "sa",
    "ethiopia": "ssa", "kenya": "ssa", "guinea-bissau": "ssa", "nigeria": "ssa",
}
INCOME_OF = {
    "united states": "h", "united kingdom": "h", "netherlands": "h", "france": "h",
    "germany": "h", "italy": "h", "spain": "h", "denmark": "h", "belgium": "h",
    "luxembourg": "h", "iceland": "h", "australia": "h", "south korea": "h",
    "japan": "h", "canada": "h", "portugal": "h", "scotland": "h", "england": "h",
    "china": "um", "bangladesh": "lm", "india": "lm",
    "kenya": "l", "ethiopia": "l", "guinea-bissau": "l", "nigeria": "lm",
}


UNKNOWN = 0.45   # the row does not record this attribute: penalised, but not
                 # treated as a known mismatch


def _norm(s): return (s or "").strip().lower()


def match_disease(row, sc):
    if not sc.disease:
        return None
    return 1.0 if row["disease"] == sc.disease else 0.35


def match_location(row, sc):
    """same country 1.0 | same region and income 0.7 | multi-country 0.5 | other 0.2"""
    if not (sc.country or sc.region or sc.income):
        return None
    rc, sc_country = _norm(row["country"]), _norm(sc.country)
    if not rc and not _norm(row["region"]) and not _norm(row["income"]):
        return UNKNOWN
    if sc_country and rc == sc_country:
        return 1.0
    rr = _norm(row["region"]) or REGION_OF.get(rc, "")
    ri = _norm(row["income"]) or INCOME_OF.get(rc, "")
    tr = _norm(sc.region) or REGION_OF.get(sc_country, "")
    ti = _norm(sc.income) or INCOME_OF.get(sc_country, "")
    if rr in ("multi", "global"):
        return 0.5
    if tr and rr == tr and ti and ri == ti:
        return 0.7
    if tr and rr == tr:
        return 0.6
    if ti and ri == ti:
        return 0.45
    return 0.2


def _band(s):
    s = _norm(s).replace("+", "-120")
    if not s or s == "all":
        return None
    if "-" in s:
        a, b = s.split("-", 1)
        try:
            return float(a), float(b)
        except ValueError:
            return None
    try:
        v = float(s)
        return v, v
    except ValueError:
        return None


def match_age(row, sc):
    """A row's age band is scored even when the scenario is silent: a row for a
    single year of age is not an answer to an all-ages question."""
    have = _band(row["age_band"]) or (0.0, 120.0)   # "all" means the whole range
    if not sc.age_band:
        width = (have[1] - have[0]) / 120.0
        return round(0.35 + 0.65 * min(1.0, width), 3)
    want = _band(sc.age_band)
    if want is None:
        return None
    if have == want:
        return 1.0
    lo, hi = max(want[0], have[0]), min(want[1], have[1])
    if lo > hi:
        return 0.1                                   # disjoint
    overlap = (hi - lo) + 1e-9
    cover_of_want = overlap / ((want[1] - want[0]) + 1e-9)
    inside_want = have[0] >= want[0] and have[1] <= want[1]
    if inside_want:
        return round(0.55 + 0.35 * cover_of_want, 3)   # a slice of the target band
    return round(0.3 + 0.4 * cover_of_want, 3)         # wider than the target band


SETTING_KIN = {
    ("school", "daycare"): 0.7, ("school", "community"): 0.45,
    ("daycare", "household"): 0.5, ("workplace", "community"): 0.6,
    ("hospital", "care_home"): 0.6, ("closed_cohort", "household"): 0.6,
    ("closed_cohort", "community"): 0.4, ("household", "community"): 0.45,
}


def match_setting(row, sc):
    if not sc.setting:
        return None
    r, w = _norm(row["setting"]), _norm(sc.setting)
    if not r:
        return UNKNOWN
    if r == w:
        return 1.0
    if r == "all" or w == "all":
        return 0.6
    return SETTING_KIN.get((r, w)) or SETTING_KIN.get((w, r)) or 0.2


def match_subgroup(row, sc):
    """Severity and symptom status: who the estimate is about, not where it was
    measured. A hospitalised-case figure is not an answer about all cases."""
    if not (sc.severity or sc.symptom_status):
        return None
    out = 1.0
    for col, want in (("severity", sc.severity), ("symptom_status", sc.symptom_status)):
        if not want:
            continue
        have = _norm(row.get(col, "")) or "all"
        w = _norm(want)
        if have == w:
            continue
        if have == "all" or w == "all":
            out *= 0.35          # a general row asked a subgroup question, or vice versa
        else:
            out *= 0.15          # a different subgroup
    return round(out, 3)


def match_variant(row, sc):
    if not sc.variant:
        return None
    r, w = _norm(row["variant"]), _norm(sc.variant)
    if r == w:
        return 1.0
    if r in ("na", ""):
        return 0.5                        # not variant-structured
    if w in r.split("_") or r in w.split("_"):
        return 0.75                       # e.g. row "delta_omicron" vs want "omicron"
    return 0.15


IV_KIN = {("lockdown", "partial"): 0.5, ("partial", "none"): 0.5,
          ("lockdown", "none"): 0.2, ("school_holiday", "partial"): 0.5,
          ("school_holiday", "none"): 0.6}

ERA_EDGES = [1950, 1990, 2010]   # pre-antibiotic | pre-1990 | 1990-2009 | 2010+


def _era(year):
    return sum(1 for e in ERA_EDGES if year >= e)


def match_period(row, sc):
    """Era bucket rather than a year gap: what separates a 1912 figure from a
    2023 one is the care and the data system, not the arithmetic distance."""
    if sc.year is None and not sc.interventions:
        return None
    s = 1.0
    if sc.year is not None:
        try:
            p0, p1 = int(row["period_start"]), int(row["period_end"])
        except (TypeError, ValueError):
            try:
                p0 = p1 = int(row["year"])
            except (TypeError, ValueError):
                return 0.5
        gap = abs(_era((p0 + p1) // 2) - _era(sc.year))
        s *= {0: 1.0, 1: 0.7, 2: 0.4}.get(gap, 0.2)
    if sc.interventions:
        r, w = _norm(row["interventions"]), _norm(sc.interventions)
        if not r:
            s *= UNKNOWN
        else:
            s *= 1.0 if r == w else (IV_KIN.get((r, w)) or IV_KIN.get((w, r)) or 0.3)
    return round(s, 3)


IMM_ORDER = ["naive", "partial", "high"]


def match_immunity(row, sc):
    if not (sc.immunity_context or sc.immunity_source):
        return None
    s = 1.0
    if sc.immunity_context:
        r, w = _norm(row["immunity_context"]), _norm(sc.immunity_context)
        if not r:
            s *= UNKNOWN
        elif r == w:
            pass
        elif r in IMM_ORDER and w in IMM_ORDER:
            s *= 0.6 if abs(IMM_ORDER.index(r) - IMM_ORDER.index(w)) == 1 else 0.2
        else:
            s *= 0.5
    if sc.immunity_source:
        r, w = _norm(row["immunity_source"]), _norm(sc.immunity_source)
        if not r:
            s *= UNKNOWN
        elif r != w:
            s *= 0.75 if "both" in (r, w) else 0.4
    return s


STUDY_RANK = {
    "rct": 1.00, "meta_analysis": 0.95, "systematic_review": 0.92,
    "test_negative": 0.85, "cohort": 0.82, "scoping_review": 0.78,
    "rapid_review": 0.72, "contact_survey": 0.78, "surveillance": 0.75,
    "mobility_data": 0.70, "serological_survey": 0.72, "contact_tracing": 0.70,
    "modelling": 0.62, "serology_and_surveillance": 0.62, "outbreak": 0.55,
    "research_article": 0.70, "review_article": 0.55, "narrative_review": 0.45,
    "government_report": 0.50, "preprint": 0.40, "derived": 0.35,
    "assumption": 0.20, "citation_only": 0.10,
}


def match_evidence(row, sc):
    base = STUDY_RANK.get(_norm(row["study_type"]), 0.5)
    if _norm(row["peer_reviewed"]) == "n":
        base *= 0.8
    if _norm(row["derived"]) == "y":
        base *= 0.85
    size = 0.0
    try:
        size = max(size, min(0.12, math.log10(float(row["n_studies"]) + 1) / 20))
    except (TypeError, ValueError):
        pass
    try:
        size = max(size, min(0.12, math.log10(float(row["sample_size"]) + 1) / 60))
    except (TypeError, ValueError):
        pass
    if row["interval_type"] == "ci95":
        base += 0.04
    elif row["interval_type"] in ("none", ""):
        base -= 0.04
    return max(0.0, min(1.0, base + size))


def _mid(s):
    s = _norm(s).replace("+", "-80")
    if not s or s == "any":
        return None
    if "-" in s:
        a, b = s.split("-", 1)
        try:
            return (float(a) + float(b)) / 2
        except ValueError:
            return None
    try:
        return float(s)
    except ValueError:
        return None


def match_recency(row, sc):
    """Time since dose (vaccine) or treatment delay window (treatment)."""
    if sc.quantity == "vaccine_efficacy":
        want, have = sc.time_since_dose_weeks, row.get("time_since_dose_weeks", "")
    elif sc.quantity in ("treatment_efficacy", "treatment_delay_days"):
        want, have = sc.delay_window_days, row.get("delay_window_days", "")
    else:
        return None
    if not want:
        return None
    if _norm(have) in ("", "any"):
        return 0.5
    if _norm(have) == _norm(want):
        return 1.0
    a, b = _mid(want), _mid(have)
    if a is None or b is None:
        return 0.5
    span = max(a, b, 1.0)
    return max(0.15, 1.0 - abs(a - b) / span)


MATCHERS = {
    "disease": match_disease, "location": match_location, "age": match_age,
    "setting": match_setting, "subgroup": match_subgroup,
    "variant": match_variant, "period": match_period,
    "immunity": match_immunity, "evidence": match_evidence,
    "recency": match_recency,
}


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

TIE_EPS = 0.02   # scores this close are reported as tied, not ordered


@dataclass
class Scored:
    row: dict
    score: float
    label: str
    parts: dict = field(default_factory=dict)
    skipped: list = field(default_factory=list)
    tied_with_top: bool = False


def score_row(row: dict, sc: Scenario) -> Scored:
    w = dict(WEIGHTS.get(sc.quantity, DEFAULT_WEIGHTS))
    w.setdefault("subgroup", w.get("setting", M))   # subgroup is as heavy as setting
    num = den = 0.0
    parts, skipped = {}, []
    for attr, fn in MATCHERS.items():
        weight = w.get(attr, 0)
        if weight == 0:
            continue
        s = fn(row, sc)
        if s is None:
            skipped.append(attr)
            continue
        parts[attr] = round(s, 3)
        num += weight * s
        den += weight
    total = num / den if den else 0.0
    label = "good" if total >= 0.75 else "approximate" if total >= 0.50 else "poor"
    return Scored(row, round(total, 4), label, parts, skipped)


def rank(rows: list[dict], sc: Scenario, include_rejected: bool = False,
         drop_nested: bool = True):
    out, rejected = [], []
    for r in rows:
        ok, why = passes_filters(r, sc)
        if not ok:
            if include_rejected and r["quantity"] == sc.quantity:
                rejected.append((r, why))
            continue
        out.append(score_row(r, sc))
    out.sort(key=lambda s: (-s.score, s.row["row_id"]))

    if drop_nested:
        by_id = {s_.row["row_id"]: s_ for s_ in out}
        kept, kept_ids = [], set()
        for s_ in out:
            parent = s_.row.get("included_in", "")
            if parent and parent in kept_ids:
                # A nested row survives when it answers the question better than
                # its parent does: a review that contains an infant outbreak is
                # not a better answer about infants than the outbreak itself.
                p = by_id.get(parent)
                finer = any(s_.parts.get(a, 0) > p.parts.get(a, 0) + 1e-9
                            for a in ("age", "subgroup", "setting"))
                if not finer:
                    if include_rejected:
                        rejected.append(
                            (s_.row, f"evidence already counted in {parent}"))
                    continue
            kept.append(s_)
            kept_ids.add(s_.row["row_id"])
        out = kept

    if out:
        top = out[0].score
        for s_ in out:
            s_.tied_with_top = (top - s_.score) <= TIE_EPS
    return (out, rejected) if include_rejected else out


def agreeing_prefix(scored: list[Scored]) -> int:
    """How many of the leading rows carry the same value. When this is more than
    one the ranking among them is cosmetic."""
    if not scored:
        return 0
    first, n = scored[0].row["value"], 1
    for s_ in scored[1:]:
        if s_.row["value"] != first:
            break
        n += 1
    return n


def assumptions(scored: list[Scored], sc: Scenario) -> list[str]:
    """What the scenario did not say, so the ranking could not weigh it."""
    if not scored:
        return []
    w = WEIGHTS.get(sc.quantity, DEFAULT_WEIGHTS)
    notes = []
    for attr in scored[0].skipped:
        level = "high-weight" if w.get(attr, 0) >= H else "low-weight"
        notes.append(f"{attr} not specified ({level} for {sc.quantity}); not scored")
    return notes


# ---------------------------------------------------------------------------
# Derived values: calculations, not a choice between rows
# ---------------------------------------------------------------------------

def latent_days(rows, disease, variant=None, endpoint="symptom_onset"):
    """Latent period = incubation - presymptomatic infectious window.

    Both inputs must share an endpoint convention: subtracting a pre-rash window
    from a prodrome-based incubation double-counts the prodrome.
    """
    pre_endpoint = {"prodrome": "before_prodrome",
                    "rash_or_fever": "before_rash"}.get(endpoint, None)
    inc = rank(rows, Scenario(quantity="incubation_days", disease=disease,
                              variant=variant, endpoint=endpoint))
    pre = rank(rows, Scenario(quantity="infectious_days_presymptomatic",
                              disease=disease, variant=variant,
                              endpoint=pre_endpoint))
    if not inc or not pre:
        missing = []
        if not inc:
            missing.append(f"incubation_days with endpoint {endpoint!r}")
        if not pre:
            missing.append("infectious_days_presymptomatic"
                           + (f" with endpoint {pre_endpoint!r}" if pre_endpoint
                              else ""))
        return dict(value=None, reason="no row for " + " or ".join(missing))
    i, p = float(inc[0].row["value"]), float(pre[0].row["value"])
    return dict(value=round(i - p, 2), incubation=i, presymptomatic=p,
                from_rows=[inc[0].row["row_id"], pre[0].row["row_id"]],
                label=min(inc[0].label, pre[0].label, key=
                          lambda x: ["good", "approximate", "poor"].index(x)))


# Share of population by 5-year band. Replace with UN WPP at build time.
AGE_STRUCTURE = {
    "united states": [6.0, 6.0, 6.4, 6.4, 6.6, 7.0, 6.9, 6.6, 6.2, 6.3, 6.3,
                      6.7, 6.4, 5.6, 4.6, 3.1, 2.0, 2.0],
    "kenya": [13.6, 12.8, 11.9, 10.8, 9.6, 8.4, 7.2, 6.0, 4.9, 3.9, 3.1, 2.4,
              1.8, 1.4, 1.0, 0.6, 0.4, 0.2],
    "italy": [4.0, 4.4, 4.7, 4.8, 5.0, 5.4, 5.7, 6.3, 7.2, 8.0, 7.8, 7.3, 6.6,
              6.0, 5.3, 4.3, 3.4, 3.8],
}


def reweight_by_age(rows, sc_quantity, disease, country, variant=None,
                    target_band="0-120"):
    """Re-weight age-specific rows to a country's age structure.

    Only rows with a real age band are eligible: an all-ages row is the thing
    being replaced, not an input to it. Nested rows are kept, because the
    age-specific slices are exactly what this needs.
    """
    struct = AGE_STRUCTURE.get(_norm(country))
    if not struct:
        return None
    # A row for a single year of age stands for the 5-year band around it.
    aged = []
    for r in rows:
        b = _band(r["age_band"])
        if b is None:
            continue
        lo, hi = b
        if lo == hi:
            lo, hi = lo - 2.5, hi + 2.5
        aged.append((r, lo, hi, hi - lo))
    lo_t, hi_t = _band(target_band)
    num = den = 0.0
    used, uncovered = [], []
    for i, share in enumerate(struct):
        mid = i * 5 + 2.5
        if not (lo_t <= mid <= hi_t):
            continue
        cands = [(w, r) for r, lo, hi, w in aged
                 if lo <= mid <= hi and r["quantity"] == sc_quantity
                 and (not disease or r["disease"] == disease)
                 and (not variant or _norm(r["variant"]) in (_norm(variant), "na"))]
        if not cands:
            uncovered.append(round(mid, 1))
            continue
        # narrowest covering band first, then the better-scoring row
        cands.sort(key=lambda t: (t[0], -score_row(
            t[1], Scenario(quantity=sc_quantity, disease=disease,
                           variant=variant)).score))
        row = cands[0][1]
        num += share * float(row["value"])
        den += share
        used.append(row["row_id"])
    if not den:
        return None
    return dict(value=num / den, country=country, band=target_band,
                population_covered=round(den / sum(struct), 3),
                uncovered_ages=uncovered, from_rows=sorted(set(used)))


# ---------------------------------------------------------------------------
# Validation, run when the table is built
# ---------------------------------------------------------------------------

FRACTION_QUANTITIES = {"cfr", "ifr", "asymptomatic_fraction", "vaccine_efficacy",
                       "treatment_efficacy", "presymptomatic_transmission_fraction",
                       "school_closure_scale", "distancing_scale", "mask_scale",
                       "behaviour_response_scale"}
INTERVAL_TYPES = {"ci95", "range_studies", "range_subgroups", "range_individuals",
                  "none", ""}


def validate(rows):
    problems = []

    def flag(row, msg):
        problems.append((row["row_id"], msg))

    seen = {}
    for r in rows:
        rid = r["row_id"]
        if rid in seen:
            flag(r, "duplicate row_id")
        seen[rid] = r
        v, lo, hi = (r["value"], r["lower"], r["upper"])
        nums = {}
        for k, raw in (("value", v), ("lower", lo), ("upper", hi)):
            if raw != "":
                try:
                    nums[k] = float(raw)
                except ValueError:
                    flag(r, f"{k} is not a number: {raw!r}")
        if "lower" in nums and "upper" in nums and nums["lower"] > nums["upper"]:
            flag(r, "lower > upper")
        if "value" in nums and "lower" in nums and nums["value"] < nums["lower"]:
            flag(r, "value below its lower bound")
        if "value" in nums and "upper" in nums and nums["value"] > nums["upper"]:
            flag(r, "value above its upper bound")
        if ("lower" in nums or "upper" in nums) and r["interval_type"] in ("none", ""):
            flag(r, "interval given but interval_type is empty")
        if r["interval_type"] not in INTERVAL_TYPES:
            flag(r, f"unknown interval_type {r['interval_type']!r}")
        if r["quantity"] not in WEIGHTS:
            flag(r, f"quantity {r['quantity']!r} has no weight row")
        if r["quantity"] in FRACTION_QUANTITIES and "value" in nums:
            if not -1.0 <= nums["value"] <= 1.0:
                flag(r, f"fraction out of range: {nums['value']}")
        if "value" not in nums and r["quantity"] != "susceptibility_cv":
            flag(r, "no value")
        for col in EXACT_FILTERS.get(r["quantity"], []):
            if r.get(col, "") == "":
                flag(r, f"{col} is empty but is a hard filter for {r['quantity']}")
        if r["caveat"].startswith("CURATION"):
            flag(r, "flagged for curation: " + r["caveat"][10:].lstrip(": "))
    return problems


# ---------------------------------------------------------------------------
# IO + CLI
# ---------------------------------------------------------------------------

def load(path=None):
    path = path or os.path.join(HERE, "parameters.csv")
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def _print_ranking(scored, sc, limit=10):
    notes = assumptions(scored, sc)
    if not scored:
        print("no rows passed the filters")
        return
    print(f"{'#':>2} {'score':>6} {'label':<12} {'row_id':<14} {'value':>10}  source")
    for i, s in enumerate(scored[:limit], 1):
        r = s.row
        iv = f" [{r['lower']}-{r['upper']}]" if r["lower"] != "" else ""
        tie = " =" if s.tied_with_top and i > 1 else "  "
        print(f"{i:>2} {s.score:>6.3f}{tie}{s.label:<12} {r['row_id']:<14} "
              f"{r['value']:>10}{iv}  {r['source']}")
    n_tied = sum(1 for s in scored if s.tied_with_top)
    print(f"\ntop match: {scored[0].label}" +
          (f" ({n_tied} rows tied within {TIE_EPS}; the table cannot separate them)"
           if n_tied > 1 else ""))
    agree = agreeing_prefix(scored)
    if agree > 1:
        print(f"the top {agree} rows all give {scored[0].row['value']}, "
              "so the ordering between them does not change the answer")
    print("components:", scored[0].parts)
    for n in notes:
        print("assumption:", n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--table", default=None)
    for f in ("quantity disease age_band severity symptom_status country region "
              "income setting variant interventions immunity_context "
              "immunity_source endpoint contact_definition immunity_outcome").split():
        ap.add_argument("--" + f.replace("_", "-"), dest=f, default=None)
    ap.add_argument("--year", type=int, default=None)
    ap.add_argument("--doses", type=int, default=None)
    ap.add_argument("--time-since-dose-weeks", dest="time_since_dose_weeks", default=None)
    ap.add_argument("--delay-window-days", dest="delay_window_days", default=None)
    ap.add_argument("--require-interval", action="store_true")
    ap.add_argument("--show-rejected", action="store_true")
    ap.add_argument("--keep-nested", action="store_true",
                    help="do not drop rows already counted inside a higher-ranked row")
    ap.add_argument("--validate", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    rows = load(a.table)

    if a.validate:
        problems = validate(rows)
        print(f"{len(rows)} rows, {len(problems)} flags")
        for rid, msg in problems:
            print(f"  {rid:<14} {msg}")
        return
    if a.selftest:
        import tests
        tests.run(rows)
        return
    if not a.quantity:
        ap.error("--quantity is required")

    sc = Scenario(**{k: getattr(a, k) for k in Scenario.__dataclass_fields__
                     if hasattr(a, k)})
    if a.show_rejected:
        scored, rejected = rank(rows, sc, include_rejected=True,
                                drop_nested=not a.keep_nested)
        _print_ranking(scored, sc)
        if rejected:
            print("\nfiltered out:")
            for r, why in rejected:
                print(f"  {r['row_id']:<14} {why}")
    else:
        _print_ranking(rank(rows, sc, drop_nested=not a.keep_nested), sc)


if __name__ == "__main__":
    main()