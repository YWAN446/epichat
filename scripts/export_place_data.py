"""Export the first-level administrative units of every country (states, counties, provinces) with their populations, and the
age shares of the US states, for the web app. The data is Starsim's (`ss.internals.data` since Starsim 4.0.0, from the starsim_data package): the units and
their populations ship with it; the US states' ages are downloaded on first use. Run by hand when Starsim's data changes and
commit the result; the web app only reads the files.

    .venv/Scripts/python.exe scripts/export_place_data.py     # writes web/data/admin_units.json and us_state_ages.json
"""
from __future__ import annotations

import json
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

UNITS_SOURCE = "WorldPop 2020 (1 km, UN-adjusted), summed within each unit; boundaries from UNOCHA COD-AB and geoBoundaries; via starsim_data"
UNITS_YEAR = 2020
# Rows that are wrong upstream (starsim_data 2.2.2): China's Guangdong is named "Guangzhou Province", after its capital city.
WRONG_ROWS = {("CHN", "Guangzhou Province")}
AGES_SOURCE = "US Census Bureau, Population Estimates Program (Vintage 2023); via starsim_data"


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def countries() -> list[tuple[str, str]]:
    """(ISO3, starsim_data's name) of every country it has units for, by ISO3."""
    import starsim_data as ssd

    out = []
    for location in ssd.list_all_locations():
        try:
            row = ssd.load_nodes(location)
        except Exception:
            continue
        out.append((str(row.iso3.iloc[0]), location))
    return sorted(set(out))


def admin_units_payload() -> dict:
    """Every country's first-level units: name, code (a p-code where UNOCHA has one) and population, rounded to people."""
    import starsim as ss

    by_country = {}
    for iso3, location in countries():
        try:
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                g = ss.internals.data.geography(location, level=1)
        except Exception:
            continue
        if any("has no population" in str(w.message) for w in caught):
            continue                                                 # some units' populations would be a guess by area: leave the country out
        units = [{"name": str(name), "code": str(code), "population": int(round(float(pop)))}
                 for name, code, pop in zip(g["names"], g["codes"], g["pop"]) if float(pop) >= 1 and (iso3, str(name)) not in WRONG_ROWS]
        if any("Ã" in u["name"] for u in units):
            continue                                                 # the names are mis-encoded upstream (Portugal in starsim_data 2.2.2)
        if units:
            by_country[iso3] = sorted(units, key=lambda u: u["name"])
    return {"version": 1, "level": 1, "year": UNITS_YEAR, "source": UNITS_SOURCE, "countries": by_country}


def us_state_ages_payload() -> dict:
    """The age shares of each US state in EpiChat's three bands (under 18, 18 to 64, 65 and over), as percentages that sum to 100."""
    import starsim as ss

    ssd = ss.internals.data.starsim_data()
    states = {}
    year = None
    for name in ss.internals.data.geography("United States", level=1)["names"]:
        try:
            df = ss.internals.data.fetch(ssd, f"United States:{name}", "population_us")
        except Exception:
            continue                                                 # a territory the Census table does not carry
        single = df.sort_values("AgeGrp").Value.values.astype(float)  # by single year of age; the last is 84 and over
        total = float(single.sum())
        year = int(df.Time.iloc[0])
        under18 = round(100 * float(single[:18].sum()) / total, 1)
        over65 = round(100 * float(single[65:].sum()) / total, 1)
        states[str(name)] = {"shares": [under18, round(100 - under18 - over65, 1), over65], "population": int(round(total))}
    return {"version": 1, "year": year, "source": AGES_SOURCE, "states": dict(sorted(states.items()))}


def main(web_dir: Path = ROOT / "web") -> None:
    write_json(web_dir / "data" / "admin_units.json", admin_units_payload())
    write_json(web_dir / "data" / "us_state_ages.json", us_state_ages_payload())


if __name__ == "__main__":
    main()
    print("wrote web/data/admin_units.json and us_state_ages.json")
