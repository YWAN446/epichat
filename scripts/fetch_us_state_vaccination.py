"""Write web/data/us_state_vaccination.json: childhood vaccination coverage for each US state, from CDC's National Immunization
Survey-Child (ChildVaxView), for the diseases EpiChat has a national coverage indicator for.

    py -3.12 scripts/fetch_us_state_vaccination.py

The owner's decision of 2026-12-05: a US state uses its own coverage; every other area keeps its country's. The measures are the
nearest the survey has to the national indicators (WHO/UNICEF's first measles and rubella doses and third DTP dose, the World
Bank's third polio dose): coverage by the age of 35 months among children born in the cohort below. CDC's data are in the public
domain; EpiChat cites CDC as the source. Dataset: https://data.cdc.gov/d/fhky-rtsk
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = "fhky-rtsk"
COHORT = "2021-2022"          # birth years; two years together, for the sample size
AGE = "35 Months"
# disease -> the field the national fetch uses, and the survey's vaccine and dose
MEASURES = {
    "measles": ("mcv1_coverage", "≥1 Dose MMR", None, "at least one dose of MMR"),
    "rubella": ("rcv1_coverage", "≥1 Dose MMR", None, "at least one dose of MMR"),
    "pertussis": ("dtp3_coverage", "DTaP", "≥3 Doses", "at least three doses of DTaP"),
    "polio": ("polio_coverage", "Polio", "≥3 Doses", "at least three doses of polio vaccine"),
}


def rows() -> list[dict]:
    where = f"geography_type='States/Local Areas' AND year_season='{COHORT}' AND dimension_type='Age' AND dimension='{AGE}'"
    url = f"https://data.cdc.gov/resource/{DATASET}.json?" + urllib.parse.urlencode({"$where": where, "$limit": 5000})
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "python-urllib"}), timeout=120) as r:
        return json.load(r)


def main() -> None:
    states = json.loads((ROOT / "web" / "data" / "us_state_ages.json").read_text(encoding="utf-8"))["states"]
    found = {(r["geography"], r["vaccine"], r.get("dose") or None): r for r in rows()}
    out: dict[str, dict] = {}
    for state in sorted(states):
        entry = {}
        for disease, (field, vaccine, dose, _) in MEASURES.items():
            r = found.get((state, vaccine, dose))
            if r is None or r.get("coverage_estimate") in (None, "", "NA"):
                raise SystemExit(f"{state}: no {vaccine} {dose or ''} for {COHORT}")
            entry[disease] = {"value": float(r["coverage_estimate"]), "ci": r.get("_95_ci"), "sample": int(r["population_sample_size"])}
        out[state] = entry
    payload = {
        "source": "CDC National Immunization Survey-Child (ChildVaxView)", "url": f"https://data.cdc.gov/d/{DATASET}",
        "cohort": COHORT, "age": AGE.lower(),
        "measures": {d: {"field": f, "label": label} for d, (f, _, _, label) in MEASURES.items()},
        "states": out,
    }
    path = ROOT / "web" / "data" / "us_state_vaccination.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(out)} states -> {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
