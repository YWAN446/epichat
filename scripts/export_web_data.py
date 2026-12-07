"""Export the disease database, pre-flattened, its literature references, the
parameter registry and the agent's system prompt for the web app. Python stays the source of truth; the TypeScript side reads
these files and never re-derives summaries or range text.

    py -3.12 scripts/export_web_data.py          # writes web/data/
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from epichat.agent import _SYSTEM  # noqa: E402
from epichat.disease_db import _range_of, _rich_param, default_model_view, listed_estimates, load_db, parameter_summary  # noqa: E402
from epichat.params import tables  # noqa: E402
from epichat.params.indicators import VACCINE_INDICATORS  # noqa: E402
from epichat.params.registry import export as export_registry  # noqa: E402

PARAMS = ("r0", "incubation_days", "infectious_days", "fatality_rate",
          "average_contacts_daily", "immunity_duration", "asymptomatic_fraction")
# What one literature estimate carries to the panel's reference list, when present.
ESTIMATE_KEYS = ("value", "range", "year", "country", "population", "source_type",
                 "title", "url", "doi", "notes", "special_value", "metric")


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def flat_view(entry: dict, param: str) -> dict | None:
    data = entry.get(param)
    if not isinstance(data, dict):
        return None
    rng = _range_of(entry, param)
    return {
        "min": data.get("min"),
        "max": data.get("max"),
        "typical": data.get("typical"),
        "source": data.get("source", ""),
        "unit": data.get("unit"),
        "note": data.get("note"),
        # Python prints an int as 12 and a float as 1.0; JavaScript cannot tell
        # them apart after parsing, so the text travels pre-rendered.
        "range_text": f"{rng[0]}–{rng[1]}" if rng else None,
    }


def disease_db_payload() -> dict:
    db = load_db()
    return {"diseases": {
        key: {
            "display_name": entry.get("display_name"),
            "aliases": list(entry.get("aliases", [])),
            **({"model_note": entry["model_note"]} if entry.get("model_note") else {}),
            **({"past_infection": entry["past_infection"]} if entry.get("past_infection") else {}),
            **({"default_model": default_model_view(entry)} if entry.get("default_model") else {}),
            "summaries": {p: parameter_summary(entry, p) for p in PARAMS},
            "flat": {p: flat_view(entry, p) for p in PARAMS},
        }
        for key, entry in db["diseases"].items()
    }}


def references_payload() -> dict:
    """Every estimate behind every parameter, with its citation; the consensus
    source is the one parameter_summary reports, so the panel agrees with the tool."""
    db = load_db()
    diseases = {}
    for key, entry in db["diseases"].items():
        parameters = {}
        for p in PARAMS:
            rich = _rich_param(entry, p) or {}
            summary = parameter_summary(entry, p) or {}
            estimates = [{k: est[k] for k in ESTIMATE_KEYS if est.get(k) not in (None, "", "N/A")} for est in listed_estimates(rich)]
            parameters[p] = {"source": summary.get("source") or None, "estimates": estimates}
        diseases[key] = {"display_name": entry.get("display_name"), "parameters": parameters}
    return {"diseases": diseases}


def country_demographics_payload() -> dict:
    """Part 2, section 10: the per-country values fetch_demographics applies from the bundled tables (shares as percentages)."""
    countries = {}
    for iso3 in tables.countries():
        shares = {str(year): [round(100 * v, 1) for v in tables.age_shares(iso3, year)] for year in tables.AGE_YEARS}
        m = tables.contact_matrix(iso3)
        countries[iso3] = {"shares": shares, "household_size": tables.household_size(iso3),
                           "contacts": None if m is None else [round(float(v), 4) for v in m.flatten()],
                           "contacts_study": tables.contact_study(iso3)}          # prem_2021, or prem_2017 where 2021 lacks the country
    return {"version": 1, "countries": countries}


def country_ages_payload() -> dict:
    """The share of people under each five-year age, by country and pyramid year: what the web app's estimate of the share immune
    at the start uses (web/lib/sim/params.ts shareUnder). Its own small file, one line per country: it ships to the browser."""
    return {"version": 1, "ages": list(tables.CUMULATIVE_AGES),
            "countries": {iso3: {str(year): tables.age_cumulative(iso3, year) for year in tables.AGE_YEARS} for iso3 in tables.countries()}}


def main(web_dir: Path = ROOT / "web") -> None:
    text = json.dumps(country_ages_payload(), separators=(",", ":")).replace(chr(125) + ",", chr(125) + "," + chr(10)) + chr(10)
    (web_dir / "data").mkdir(parents=True, exist_ok=True)
    (web_dir / "data" / "country_ages.json").write_text(text, encoding="utf-8", newline=chr(10))
    write_json(web_dir / "data" / "disease_db.json", disease_db_payload())
    write_json(web_dir / "data" / "country_demographics.json", country_demographics_payload())
    write_json(web_dir / "data" / "disease_refs.json", references_payload())
    write_json(web_dir / "data" / "system_prompt.json", {"system": _SYSTEM})
    write_json(web_dir / "data" / "param_registry.json", export_registry())
    write_json(web_dir / "data" / "vaccine_indicators.json", {"indicators": VACCINE_INDICATORS})        # follow-up spec 7.2: one list


if __name__ == "__main__":
    main()
    print("wrote web/data/disease_db.json, disease_refs.json, system_prompt.json, param_registry.json and vaccine_indicators.json")
