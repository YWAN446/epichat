"""Place data exported from Starsim (scripts/export_place_data.py): the committed tables the web app reads."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "web" / "data"


def test_admin_units_table():
    table = json.loads((DATA / "admin_units.json").read_text(encoding="utf-8"))
    assert table["level"] == 1 and table["year"] == 2020 and "WorldPop" in table["source"]
    countries = table["countries"]
    assert len(countries) > 150
    for iso3, units in countries.items():
        assert len(iso3) == 3 and units
        assert all(u["name"] and u["code"] and isinstance(u["population"], int) and u["population"] >= 1 for u in units)
    assert {u["name"]: u for u in countries["KEN"]}["Nairobi"] == {"name": "Nairobi", "code": "KE047", "population": 5143866}
    assert len(countries["KEN"]) == 47


def test_us_state_ages_table():
    table = json.loads((DATA / "us_state_ages.json").read_text(encoding="utf-8"))
    states = table["states"]
    assert table["year"] == 2023 and len(states) == 51
    for name, state in states.items():
        assert abs(sum(state["shares"]) - 100) < 0.11, name
        assert state["population"] > 500_000
    units = {u["name"] for u in json.loads((DATA / "admin_units.json").read_text(encoding="utf-8"))["countries"]["USA"]}
    assert set(states) <= units                                      # every state with ages is a unit the lookup can find


def test_rows_wrong_upstream_are_left_out():
    countries = json.loads((DATA / "admin_units.json").read_text(encoding="utf-8"))["countries"]
    names = [u["name"] for units in countries.values() for u in units]
    assert not any("Ã" in name for name in names)                    # mis-encoded names (Portugal in starsim_data 2.2.2)
    assert "PRT" not in countries
    assert "Guangzhou Province" not in {u["name"] for u in countries["CHN"]}
