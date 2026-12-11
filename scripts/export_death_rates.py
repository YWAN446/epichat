"""Write epichat/data/un_wpp_mx.csv: each country's UN WPP 2024 death rates by age (mx, deaths per person per year, the mean of the
two sexes) for 2020 and 2030, from Starsim's bundled data (`ss.internals.data.rates(country, "deaths")`, which has one table a decade).

Run with the environment that has Starsim:  .venv/Scripts/python.exe scripts/export_death_rates.py

The builder uses the pattern across ages only: it scales the rates so that, on the scenario's age pyramid, they add up to the
scenario's crude death rate (epichat/sim/builder.py death_by_age). Countries Starsim's data does not have are left out and keep the
crude rate for every age.
"""
from __future__ import annotations

import csv
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import starsim as ss  # noqa: E402

from epichat.params import tables  # noqa: E402

YEARS = tables.MX_YEARS


def main() -> None:
    warnings.simplefilter("ignore")
    rows, missing = [], []
    for iso in tables.countries():
        try:
            d = ss.internals.data.rates(iso, "deaths")
        except Exception:
            missing.append(iso)
            continue
        for year in YEARS:
            by_age = d[d.Time == year].groupby("AgeGrpStart").mx.mean()
            if list(by_age.index) != list(tables.MX_AGES):
                raise SystemExit(f"{iso} {year}: unexpected age groups {list(by_age.index)}")
            rows += [(iso, year, int(age), f"{mx:.6g}") for age, mx in by_age.items()]
    with open(tables.DATA / "un_wpp_mx.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["iso3", "year", "age_start", "mx"])
        w.writerows(rows)
    print(f"{len(rows)} rows for {len(rows) // (len(YEARS) * len(tables.MX_AGES))} countries; not in Starsim's data: {len(missing)} ({', '.join(missing)})")


if __name__ == "__main__":
    main()
