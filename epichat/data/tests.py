"""Measles test cases: the hand-built rankings, as expected top-1 results.

Each case is (name, Scenario, expected_row_id). A mismatch is not automatically a
bug in the scorer: the hand rankings were not all built on one rule, so no single
weight set reproduces all of them. The failures are the list of places where the
hand rankings and the weights disagree, which is what to settle before tuning.

    python3 tests.py                                   # curated table
    python3 tests.py parameters_from_registry.csv      # registry-derived table
"""
import signal, sys

from rank import Scenario, rank, load

CASES = [
    # --- R0 --------------------------------------------------------------
    ("R0, Kenya",
     Scenario(quantity="r0", disease="measles", country="Kenya",
              setting="community"),
     "MEA-R0-01"),
    ("R0, undervaccinated US school",
     Scenario(quantity="r0", disease="measles", country="United States",
              setting="school", immunity_context="high",
              immunity_source="vaccination"),
     "MEA-R0-11"),
    ("R0, pre-vaccine village",
     Scenario(quantity="r0", disease="measles", setting="community", year=1870,
              interventions="none", immunity_context="naive"),
     "MEA-R0-04"),

    # --- fatality --------------------------------------------------------
    ("CFR, Kenya community",
     Scenario(quantity="cfr", disease="measles", country="Kenya",
              setting="community", year=2024),
     "MEA-CFR-08"),
    ("CFR, US present day",
     Scenario(quantity="cfr", disease="measles", country="United States",
              setting="community", year=2025),
     "MEA-CFR-06"),
    ("CFR by age, US children",
     Scenario(quantity="cfr", disease="measles", country="United States",
              age_band="0-17", setting="community", year=2025),
     "MEA-CFRA-04"),
    ("CFR, hospitalised cases in a low-income setting",
     Scenario(quantity="cfr", disease="measles", country="Kenya",
              severity="hospitalised", year=2024),
     "MEA-CFR-02"),

    # --- incubation and infectious period --------------------------------
    ("incubation, infants and daycare",
     Scenario(quantity="incubation_days", disease="measles", age_band="0-1",
              setting="daycare"),
     "MEA-INC-03"),
    ("incubation, general default",
     Scenario(quantity="incubation_days", disease="measles"),
     "MEA-INC-01"),
    ("incubation, to the start of infectiousness",
     Scenario(quantity="incubation_days", disease="measles",
              endpoint="prodrome"),
     "MEA-INC-04"),
    ("infectious period, general",
     Scenario(quantity="infectious_days", disease="measles",
              setting="community"),
     "MEA-INF-01"),

    # --- contacts ---------------------------------------------------------
    ("contacts, school layer",
     Scenario(quantity="contacts_daily", disease="measles", setting="school",
              country="United States"),
     "MEA-CON-02"),
    ("contacts, daycare layer",
     Scenario(quantity="contacts_daily", disease="measles", setting="daycare",
              country="United States", age_band="0-2"),
     "MEA-CON-01"),

    # --- vaccine and treatment --------------------------------------------
    ("vaccine, two doses",
     Scenario(quantity="vaccine_efficacy", disease="measles", doses=2,
              country="United States"),
     "MEA-VE-02"),
    ("vaccine, one dose, children",
     Scenario(quantity="vaccine_efficacy", disease="measles", doses=1,
              age_band="0-18"),
     "MEA-VE-03"),
    ("treatment, under-2s",
     Scenario(quantity="treatment_efficacy", disease="measles",
              age_band="0-2"),
     "MEA-TRT-01"),

    # --- intervention parameters -------------------------------------------
    ("mask effect",
     Scenario(quantity="mask_scale", disease="measles", setting="community"),
     "SH-MSK-01"),
    ("school closure",
     Scenario(quantity="school_closure_scale", disease="measles",
              setting="school"),
     "SH-SCH-01"),
    ("presymptomatic transmission",
     Scenario(quantity="presymptomatic_transmission_fraction",
              disease="measles"),
     "MEA-PRE-01"),
]


def run(rows=None):
    try:                                 # do not traceback when piped to `head`
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    except (AttributeError, ValueError):
        pass
    rows = rows if rows is not None else load()
    have = {r["row_id"] for r in rows}
    if not have & {want for _, _, want in CASES}:
        print("This table holds none of the row ids these cases expect, so the\n"
              "comparison is meaningless. The cases are written against the\n"
              "curated table (MEA-* and SH-* ids). Run tests.py with no argument.")
        return 0
    passed, tied, failed = [], [], []
    for name, sc, want in CASES:
        got = rank(rows, sc)
        if not got:
            failed.append((name, want, "no rows passed the filters", []))
            continue
        top = got[0]
        tie_ids = [s.row["row_id"] for s in got if s.tied_with_top]
        if top.row["row_id"] == want:
            passed.append((name, top))
        elif want in tie_ids:
            tied.append((name, want, top.row["row_id"], len(tie_ids)))
        else:
            failed.append((name, want, top.row["row_id"],
                           [(s.row["row_id"], s.score, s.label) for s in got[:3]]))

    print(f"{len(passed)}/{len(CASES)} hand rankings reproduced exactly, "
          f"{len(tied)} inside the tie band, {len(failed)} disagree\n")
    if tied:
        import rank as _r
        print(f"too close for the table to separate (within {_r.TIE_EPS}):")
        for name, want, got, n in tied:
            print(f"  {name}: expected {want}, scorer put {got} first, "
                  f"{n} rows tied")
        print()
    if failed:
        print("disagreements between the hand rankings and the weights:")
        for name, want, got, top3 in failed:
            print(f"\n  {name}")
            print(f"    hand ranking expected {want}, scorer put {got} first")
            for rid, sco, lab in top3:
                print(f"      {rid:<14} {sco:.3f}  {lab}")
    labels = {}
    for _, s in passed:
        labels[s.label] = labels.get(s.label, 0) + 1
    print("\nmatch labels among reproduced cases:", labels)
    return len(failed)


if __name__ == "__main__":
    table = sys.argv[1] if len(sys.argv) > 1 else None
    raise SystemExit(1 if run(load(table)) else 0)