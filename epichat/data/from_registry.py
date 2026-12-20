"""Convert the measles registry JSON into schema rows, and measure what it cannot fill.

The point of this script is not to replace the curated table. It is to answer one
question: if the registry is the only input, how much of the schema arrives for
free, and which hard filters are left empty? Everything it cannot derive
mechanically is left blank and counted.

    python3 from_registry.py registry_measles.json
"""
import argparse, csv, json, re, os

import signal
try:                                     # do not traceback when piped to `head`
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
except (AttributeError, ValueError):
    pass

HERE = os.path.dirname(os.path.abspath(__file__))

# Standalone: no sibling imports, so this runs from anywhere.
COLUMNS = [
    "row_id", "disease", "quantity", "value", "lower", "upper", "interval_type",
    "unit", "age_band", "severity", "symptom_status",
    "country", "region", "income", "setting",
    "variant", "period_start", "period_end", "interventions",
    "immunity_context", "immunity_source",
    "study_type", "peer_reviewed", "n_studies", "sample_size",
    "doses", "time_since_dose_weeks", "delay_window_days",
    "endpoint", "contact_definition", "immunity_outcome", "asympt_followup",
    "derived", "included_in", "source", "doi", "year", "caveat",
]

UNITS = {
    "r0": "dimensionless", "r_effective": "dimensionless",
    "severity_hr": "hazard_ratio",
    "incubation_days": "days", "latent_days": "days",
    "infectious_days": "days", "infectious_days_presymptomatic": "days",
    "infectious_days_pcr": "days",
    "cfr": "fraction", "ifr": "fraction",
    "contacts_daily": "contacts_per_day", "contacts_per_case": "contacts",
    "immunity_duration_months": "months",
    "asymptomatic_fraction": "fraction",
    "vaccine_efficacy": "fraction",
    "treatment_efficacy": "fraction", "treatment_delay_days": "days",
    "presymptomatic_transmission_fraction": "fraction",
    "school_closure_scale": "fraction", "distancing_scale": "fraction",
    "mask_scale": "fraction", "susceptibility_cv": "dimensionless",
    "behaviour_response_scale": "fraction",
}

# Mirrors rank.EXACT_FILTERS; kept here so the script has no import of its own.
HARD_FILTER_COLUMNS = ["doses", "immunity_outcome", "immunity_source",
                       "endpoint", "contact_definition"]

DEFAULT_NAMES = ["disease_parameters.json", "registry_measles.json"]


def _find_registry():
    """The registry lives in the project, not next to this script."""
    for d in (os.getcwd(), HERE):
        for name in DEFAULT_NAMES:
            p = os.path.join(d, name)
            if os.path.exists(p):
                return p
    return None

# registry block name -> schema quantity
QUANTITY_OF_BLOCK = {
    "r0": "r0",
    "incubation_days": "incubation_days",
    "infectious_days": "infectious_days",
    "fatality_rate": "cfr",
    "fatality_rate_by_age": "cfr",
    "average_contacts_daily": "contacts_daily",
    "immunity_duration": "immunity_duration_months",
    "asymptomatic_fraction": "asymptomatic_fraction",
    "vaccine_efficacy": "vaccine_efficacy",
    "treatment_efficacy": "treatment_efficacy",
    "presymptomatic_transmission": "presymptomatic_transmission_fraction",
    "school_closure_effect": "school_closure_scale",
    "distancing_effect": "distancing_scale",
    "mask_effect": "mask_scale",
    "susceptibility_variation": "susceptibility_cv",
    "behaviour_response_effect": "behaviour_response_scale",
}

# registry source_type -> schema study_type
STUDY_OF_SOURCE = {
    "systematic_review": "systematic_review", "surveillance": "surveillance",
    "outbreak": "outbreak", "serological_survey": "serological_survey",
    "modeling": "modelling", "modelling_study": "modelling",
    "serology_and_surveillance": "serology_and_surveillance",
    "research_article": "research_article", "review_article": "review_article",
    "government_report": "government_report", "journal_article": "research_article",
    "clinical_reference": "government_report",
}

COUNTRY_FIX = {"multiple countries": "multi", "n/a": "", "global": "multi",
               "united states and globally": "United States",
               "eu/eea (30 countries)": "multi"}

# Columns that cannot be derived from the registry at all.
UNFILLABLE = ["region", "income", "setting", "variant", "period_start",
              "period_end", "interventions", "immunity_context",
              "immunity_source", "peer_reviewed", "n_studies", "sample_size",
              "time_since_dose_weeks", "delay_window_days", "endpoint",
              "contact_definition", "immunity_outcome", "asympt_followup",
              "included_in", "severity", "symptom_status"]

AGE_RE = re.compile(r"<\s*(\d+)\s*year|>=\s*(\d+)\s*year|(\d+)\s*-\s*(\d+)\s*year")


def parse_age(reported: str) -> str:
    """age_band_reported is free text; only some of it is machine-readable."""
    if not reported:
        return "all"
    m = AGE_RE.search(reported)
    if not m:
        return ""                      # present but not parseable
    lt, ge, lo, hi = m.groups()
    if lt:
        return f"0-{int(lt) - 1}"
    if ge:
        return f"{ge}-120"
    return f"{lo}-{hi}"


def convert(path, disease="measles"):
    raw = open(path).read()
    for extra in range(5):             # the file as pasted is brace-unbalanced
        try:
            reg = json.loads(raw + "}" * extra)
            break
        except json.JSONDecodeError as e:
            err = e
    else:
        raise SystemExit(f"could not parse: {err}")

    diseases = reg.get("diseases", reg)
    if disease not in diseases:
        raise SystemExit(f"no '{disease}' block. found: {', '.join(diseases)}")
    params = diseases[disease]["parameters"]
    rows, blank, notes_only, empty_blocks = [], {c: 0 for c in COLUMNS}, [], []
    seq = 0

    for block, body in params.items():
        quantity = QUANTITY_OF_BLOCK.get(block)
        if quantity is None:
            empty_blocks.append(f"{block}: no quantity mapping")
            continue
        ests = body.get("estimates") or []
        if not ests:
            empty_blocks.append(f"{block}: no estimates in the registry")
            continue
        pct = body.get("unit", "").startswith("percentage")

        for e in ests:
            seq += 1
            q = quantity
            val = e.get("value", "")
            # the treatment block carries a delay row in days inside efficacy
            if e.get("unit_override") == "days":
                q = "treatment_delay_days"
            # a per-case total is not a daily rate
            if q == "contacts_daily" and "single hospitalized" in \
                    str(e.get("population", "")).lower():
                q = "contacts_per_case"
            if pct and isinstance(val, (int, float)) and q == "cfr":
                val = round(val / 100.0, 6)

            rng = e.get("range")
            lo = hi = ""
            if isinstance(rng, list) and len(rng) == 2:
                lo, hi = rng
                if pct and q == "cfr":
                    lo, hi = round(lo / 100.0, 6), round(hi / 100.0, 6)
            # a degenerate "range" of [x, x] is not an interval
            if lo != "" and lo == hi:
                lo = hi = ""

            country = COUNTRY_FIX.get(str(e.get("country", "")).strip().lower(),
                                      str(e.get("country", "")).strip())
            row = {c: "" for c in COLUMNS}
            row.update(
                row_id=f"REG-MEA-{seq:03d}",
                disease=disease,
                quantity=q,
                value=val,
                lower=lo,
                upper=hi,
                interval_type="",                      # never stated in the registry
                unit=UNITS[q],
                age_band=parse_age(e.get("age_band_reported", "")),
                country=country,
                study_type=STUDY_OF_SOURCE.get(e.get("source_type", ""), ""),
                doses=e.get("doses", ""),
                derived="n",
                source=(e.get("title") or "")[:70],
                doi=(e.get("doi") or "").strip(),
                year=e.get("year", ""),
                caveat=(e.get("notes") or "")[:300],
            )
            if row["caveat"] and not any(
                    row[c] for c in ("age_band", "doses")) and q in (
                    "cfr", "vaccine_efficacy"):
                notes_only.append(row["row_id"])
            rows.append(row)
            for c in COLUMNS:
                if row[c] == "":
                    blank[c] += 1
    return rows, blank, empty_blocks


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("registry", nargs="?",
                    help="registry JSON (default: disease_parameters.json, "
                         "looked for in the working directory then beside this "
                         "script)")
    ap.add_argument("-o", "--out", default=None,
                    help="output CSV (default: parameters_from_registry.csv "
                         "beside this script)")
    ap.add_argument("--disease", default="measles",
                    help="which disease block to convert (default: measles)")
    a = ap.parse_args()

    path = a.registry or _find_registry()
    if path is None or not os.path.exists(path):
        raise SystemExit(
            "registry file not found. Looked for "
            + ", ".join(DEFAULT_NAMES) + " in " + os.getcwd() + " and " + HERE
            + f"\npass the path: python3 {os.path.basename(__file__)} "
              "path/to/disease_parameters.json")
    rows, blank, empty_blocks = convert(path, a.disease)
    out = a.out or os.path.join(HERE, "parameters_from_registry.csv")
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)

    n = len(rows)
    print(f"{n} rows converted from the registry -> {out}\n")

    print("blocks that produced no rows:")
    for b in empty_blocks:
        print("  " + b)

    full, partial, none_ = [], [], []
    for c in COLUMNS:
        filled = n - blank[c]
        (full if filled == n else partial if filled else none_).append(
            (c, filled))
    print(f"\ncolumns filled for every row ({len(full)}): "
          + ", ".join(c for c, _ in full))
    print(f"\ncolumns filled for some rows ({len(partial)}):")
    for c, k in sorted(partial, key=lambda t: -t[1]):
        print(f"  {c:<24} {k}/{n}")
    print(f"\ncolumns the registry cannot fill at all ({len(none_)}):")
    print("  " + ", ".join(c for c, _ in none_))

    missing_hard = [c for c in HARD_FILTER_COLUMNS if blank.get(c, 0) == n]
    if missing_hard:
        print(f"\nhard-filter columns left entirely empty: "
              f"{', '.join(missing_hard)}")
        print("  until these are curated the filters cannot remove anything, so "
              "incompatible rows stay in the ranking and still score well.")


if __name__ == "__main__":
    main()