"""The review list of what Starsim's disease library could add to the database (scripts/export_library_candidates.py)."""
import importlib.util
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def _load():
    spec = importlib.util.spec_from_file_location("export_library_candidates", ROOT / "scripts" / "export_library_candidates.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def test_a_source_is_evidence_only_when_it_names_one():
    mod = _load()
    assert mod.source_kind("Wearing and Rohani (2009): R0 of 11 to 15") == "cited"
    assert mod.source_kind("US CDC (mean); the spread is illustrative") == "cited"
    assert mod.source_kind("Illustrative (antigenic drift)") == "illustrative"
    assert mod.source_kind("Standard value") == "none"
    assert mod.source_kind(None) == "none"
    assert mod.source_kind("TBsim lshtm_ode.R") == "model"


def test_r0_is_read_from_the_text_and_never_from_the_rate():
    mod = _load()
    assert mod.r0_from_text("Transmission rate (R0 of 13)", "Wearing and Rohani (2009): R0 of 11 to 15") == (13.0, (11.0, 15.0))
    assert mod.r0_from_text("Transmission rate, giving R0 of about 15", "Guerra et al. (2017)") == (15.0, None)
    assert mod.r0_from_text("Transmission rate", "Illustrative") == (None, None)


def test_the_list_keeps_cited_values_and_says_why_the_rest_are_left_out():
    pytest.importorskip("starsim.library")
    mod = _load()
    found = {d["disease"]: d for d in mod.collect()}
    pertussis = {c["parameter"]: c for c in found["pertussis"]["candidates"]}
    assert pertussis["r0"]["value"] == 13 and pertussis["incubation_days"]["value"] == 8
    assert pertussis["immunity_duration"]["value"] == 30 * 365
    assert "10.1371/journal.ppat.1000647" in found["pertussis"]["sources"]
    # nothing marked illustrative or without a source is a candidate, and every left-out row says why
    for d in found.values():
        assert all(c["kind"] in ("cited", "model") for c in d["candidates"])
        assert all(x["why"] for x in d["left_out"])
    assert not any(c["library_parameter"] == "p_death" for c in found["measles"]["candidates"])     # "Illustrative"
    assert found["dengue"]["candidates"] == []
    text = mod.render(list(found.values()), "test")
    assert "Nothing here is in EpiChat's database" in text and "## Pertussis" in text
