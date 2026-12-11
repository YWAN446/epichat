"""Bundle the synthetic contact matrices of Prem et al., by setting, aggregated to the three age groups (network audit, 2026-12-07):

    .venv/Scripts/python.exe scripts/fetch_contact_matrices.py [--sample GBR KEN]

Reads each country's matrices from Starsim's own data (ss.internals.data.contacts: Prem 2021 where it has the country, else Prem 2017, e.g. Japan
and Australia; the 2017 file is downloaded by starsim_data on first use), for the four settings home, school, work and community.
Each sixteen-band matrix is aggregated with epichat.params.tables.aggregate_contacts and the country's 2024 pyramid (so run
scripts/fetch_un_wpp_tables.py first), and written to epichat/data/contact_matrices.csv - iso3, study, layer, source, target,
contacts (rows source, columns target; ss.contacts(matrix=...) takes the transpose). The layer "all" is the sum of the four as
written, so the settings add up to it exactly. The run reads this table, not Starsim's data: nothing is downloaded at run time.
--sample writes the named countries' raw 16x16 "all" matrices to tests/fixtures/prem_2021_sample.csv for the aggregation test.
Countries Starsim has no matrix for are skipped and listed."""
from __future__ import annotations

import argparse
import csv
import sys
import warnings
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from epichat.params import tables  # noqa: E402

GROUPS = ("children", "adults", "elderly")
LAYERS = ("home", "school", "work", "community")
STUDIES = {"prem2021": "prem_2021", "prem": "prem_2017", "prem2017": "prem_2017"}


def main() -> int:
    import starsim as ss
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sample", nargs="*", default=[], help="ISO3 codes whose raw matrices go to tests/fixtures/prem_2021_sample.csv")
    args = parser.parse_args()
    warnings.filterwarnings("ignore")
    rows, skipped, raw = [], [], {}
    for iso3 in tables.countries():
        pop = tables.age_histogram(iso3)
        try:
            frames = {layer: ss.internals.data.contacts(iso3, layer=layer) for layer in LAYERS + ("all",)}
        except Exception:
            skipped.append(iso3)
            continue
        study = STUDIES[frames["all"].attrs["ref"]["source"]]
        raw[iso3] = np.asarray(frames["all"].values, dtype=float)
        total = np.zeros((3, 3))
        for layer in LAYERS:
            c = np.round(tables.aggregate_contacts(np.asarray(frames[layer].values, dtype=float), pop), 4)
            total += c
            rows += [(iso3, study, layer, GROUPS[i], GROUPS[j], float(c[i, j])) for i in range(3) for j in range(3)]
        rows += [(iso3, study, "all", GROUPS[i], GROUPS[j], round(float(total[i, j]), 4)) for i in range(3) for j in range(3)]
    path = ROOT / "epichat" / "data" / "contact_matrices.csv"
    with open(path, "w", newline="\n", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["iso3", "study", "layer", "source", "target", "contacts"])
        w.writerows(rows)
    print(f"wrote {path} ({len(rows) // 45} countries); no matrix for {len(skipped)}: {' '.join(skipped)}", file=sys.stderr)
    if args.sample:
        sample = ROOT / "tests" / "fixtures" / "prem_2021_sample.csv"
        with open(sample, "w", newline="\n", encoding="utf-8") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(["iso3", "row", "col", "value"])
            for iso3 in args.sample:
                m = raw[iso3.upper()]
                w.writerows((iso3.upper(), i, j, round(float(m[i, j]), 6)) for i in range(16) for j in range(16))
        print(f"wrote {sample}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
