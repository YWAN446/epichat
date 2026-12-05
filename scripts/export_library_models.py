"""Write web/data/library_models.json: for each Starsim library disease EpiChat can run (epichat/sim/model.py LIBRARY), its
values, what each means, and its source, read from the Starsim class itself so the web app shows what the run uses.

Run with the environment that has Starsim (the repo's .venv): `python scripts/export_library_models.py`.
tests/test_library_disease.py fails when the committed file differs from what the installed Starsim gives."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

AGE_LABELS = {"covid": ["0-4", "5-14", "15-34", "35-59", "60-79", "80+"]}
ABOUT = {
    "covid": dict(
        disease="covid19", label="COVID-19 (Starsim library)",
        summary="A chain of increasingly severe states by age: exposed, infectious without symptoms, with symptoms, severe (in hospital), "
                "critical (in intensive care), with recovery from each and death from the last.",
        adds=["people in hospital and in intensive care each day", "admissions to each", "severity and deaths that follow the population's ages"],
        limits=["mixing with no network only (no age-structured or hybrid network, no lasting or Poisson contacts, no contact layers)",
                "no treatment and no behavior response", "no fit to an outcome",
                "a vaccine's age limits must be one of its own group edges (0, 5, 15, 35, 60, 80)",
                "its durations and severity are the library's, for the first strains of COVID-19 (2020), and are not edited in EpiChat"],
    ),
}
SKIP = ("beta", "init_prev")       # the rate is set from the target R0; the seeding is the scenario's


def numbers(text: str) -> list[float]:
    return [float(x) for x in re.findall(r"(?<![\w.])-?\d+(?:\.\d+)?", text)]


def payload() -> dict:
    import starsim.library as ssl

    from epichat.sim.model import LIBRARY

    out = {}
    for key, spec in LIBRARY.items():
        cls = getattr(ssl, spec["cls"])
        disease = cls()
        source = None
        pars = []
        for name, par in disease.pars.items():
            if name in SKIP:
                continue
            declared = getattr(cls, name, None)
            text = repr(par)
            inner = text[text.index("(") + 1:].split(", doc=")[0].rstrip(")")
            values = numbers(inner)
            source = source or (str(declared.source) if getattr(declared, "source", None) else None)
            pars.append(dict(name=name, label=getattr(declared, "doc", None) or name, unit="days" if "days(" in inner else "",
                             by_age="by(age=" in inner, values=values))
        doc = " ".join((cls.__doc__ or "").split())
        cited = re.search(r"Source: (.*?)(?= MEmilio's transmission| With `ages=False`| Note:| Args:)", doc)
        out[key] = dict(**ABOUT[key], age_groups=AGE_LABELS[key], source=source, citation=cited.group(1) if cited else None, parameters=pars)
    return {"version": 1, "models": out}


def main(web_dir: Path = ROOT / "web") -> None:
    path = web_dir / "data" / "library_models.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
    print("wrote web/data/library_models.json")
