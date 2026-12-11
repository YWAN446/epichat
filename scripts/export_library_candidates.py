"""List what Starsim's disease library (`starsim.library`) could add to EpiChat's disease database, for the owner to review.

Nothing here changes the database. The script reads each library disease's parameters with their `source` and `doc`
(`ss.par`), keeps the ones that name a source and stand for one of the database's parameters, and sets each beside what the
database already has. Values the library marks "Illustrative", values with no source, and parameters the database has no
field for are listed separately, so the reader sees what was left out and why.

    .venv/Scripts/python.exe scripts/export_library_candidates.py --out ../starsim-library-candidates.md
"""
from __future__ import annotations

import argparse
import re
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from epichat.disease_db import _DAYS_PER_UNIT, _rich_param, listed_estimates, load_db  # noqa: E402

# The library's class for each database disease. Dengue is a set of serotypes; one serotype carries the parameters.
LIBRARY_CLASS = {
    "measles": "Measles", "covid19": "COVID", "influenza": "Influenza", "rsv": "RSV", "pertussis": "Pertussis",
    "polio": "Polio", "ebola": "Ebola", "cholera": "Cholera", "dengue": "DengueSerotype", "tuberculosis": "TB",
}
# Library diseases the database does not cover, named only so the reader knows they exist.
NOT_COVERED = ("Typhoid", "Malaria", "HIV", "Syphilis", "Gonorrhea")

# The database parameter a library parameter stands for. A latent period (infection to infectious) is what EpiChat's models
# use incubation_days for, though the two are not the same thing clinically; the note travels with the candidate.
MAPPING = {
    "dur_exp": ("incubation_days", "The library's value is the latent period (infection to infectious); the database's parameter is the incubation period (infection to symptoms), which EpiChat's models use as the latent period."),
    "dur_inf": ("infectious_days", None),
    "dur_imm": ("immunity_duration", None),
    "p_death": ("fatality_rate", "Check what the library's probability is conditional on (its description is quoted)."),
    "p_symp": ("asymptomatic_fraction", "Shown as 1 minus the library's symptomatic share."),
}
LIFELONG_DAYS = 100 * 365.25           # a duration above a century stands for lifelong (typhoid's immunity is 1,000 years)
OTHER_MODELS = ("MEmilio", "TBsim", "STIsim")
UNCITED = ("standard value", "death from severe disease is rapid")


def source_kind(source: str | None) -> str:
    """How far a library source can stand as evidence: 'cited' names a publication or an agency; 'model' is another model's
    defaults; 'illustrative' and 'none' are not evidence."""
    if not source or not source.strip():
        return "none"
    low = source.strip().lower()
    if low.startswith("illustrative"):
        return "illustrative"
    if low in UNCITED:
        return "none"
    if any(name.lower() in low for name in OTHER_MODELS):
        return "model"
    return "cited"


def r0_from_text(doc: str | None, source: str | None) -> tuple[float | None, tuple[float, float] | None]:
    """The R0 a transmission rate was chosen to give, and the range its source reports, when the library's own text states
    them ("Transmission rate (R0 of 13)", "Wearing and Rohani (2009): R0 of 11 to 15"). A rate per day is never converted:
    it belongs to the library's model and mixing."""
    value = rng = None
    for text in (doc or "", source or ""):
        m = re.search(r"R0 of (?:about )?(\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)", text)
        if m and rng is None:
            rng = (float(m.group(1)), float(m.group(2)))
            continue
        m = re.search(r"R0 of (?:about )?(\d+(?:\.\d+)?)", text)
        if m and value is None:
            value = float(m.group(1))
    return value, rng


def days_of(value) -> tuple[float | None, str | None]:
    """A duration's mean in days, with a note on its spread when it is a distribution; (None, why) when it has no single mean."""
    if hasattr(value, "days") and not callable(value.days):
        return float(value.days), None
    pars = getattr(value, "pars", None)
    if pars is not None and hasattr(pars, "mean") and hasattr(pars.mean, "days"):
        spread = f"{type(value).__name__}, sd {float(pars.std.days):g} days" if hasattr(pars, "std") and hasattr(pars.std, "days") else type(value).__name__
        return float(pars.mean.days), spread
    if pars is not None and hasattr(pars, "low") and hasattr(pars, "high") and hasattr(pars.low, "days"):
        lo, hi = float(pars.low.days), float(pars.high.days)
        return (lo + hi) / 2, f"uniform, {lo:g} to {hi:g} days"
    if type(value).__name__ == "by":
        return None, "differs by age group"
    return None, "no single duration"


def number_of(value) -> float | None:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def ours(entry: dict, parameter: str) -> dict:
    """What the database holds for a parameter, in the candidate's unit (days; a fraction of 1 for shares)."""
    flat = entry.get(parameter)
    rich = _rich_param(entry, parameter) or {}
    estimates = listed_estimates(rich)
    out: dict = {"n_estimates": len(estimates), "dois": {str(e.get("doi", "")).lower().removeprefix("https://doi.org/") for e in estimates if e.get("doi")},
                 "urls": {str(e.get("url", "")).lower() for e in estimates if e.get("url")}}
    if not isinstance(flat, dict) or flat.get("typical") is None:
        return out | {"typical": None}
    unit = flat.get("unit") or ""
    factor = 0.01 if unit == "percentage" else _DAYS_PER_UNIT.get(unit, 1.0)
    conv = lambda v: None if v is None else round(float(v) * factor, 6)  # noqa: E731
    return out | {"typical": conv(flat.get("typical")), "min": conv(flat.get("min")), "max": conv(flat.get("max"))}


def verdict(value: float | None, have: dict) -> str:
    if value is None:
        return "not comparable"
    if have.get("typical") is None:
        return "the database has no value"
    lo, hi = have.get("min"), have.get("max")
    if lo is not None and hi is not None:
        return "inside the database's range" if lo <= value <= hi else "outside the database's range"
    return "same as the database's value" if abs(value - have["typical"]) < 1e-9 else "differs from the database's value"


def sources_paragraph(doc: str | None) -> str:
    """The "Sources:" paragraph of a library class's description, where the full citations are. Since Starsim 4.0.0 the
    heading stands alone and the citations follow as a list, which is taken with it."""
    paragraphs = [" ".join(p.split()) for p in re.split(r"\n\s*\n", doc or "")]
    at = next((i for i, p in enumerate(paragraphs) if p.startswith("Sources:") or p.startswith("Source:")), None)
    if at is None:
        return ""
    found = [paragraphs[at]]
    for p in paragraphs[at + 1:]:
        if not p.startswith("- "):
            break
        found.append(p)
    return " ".join(found)


def dois_in(text: str) -> set[str]:
    return {m.rstrip(".,;)").lower() for m in re.findall(r"10\.\d{4,9}/[^\s)\]]+", text)}


def candidates(disease: str, entry: dict, cls) -> dict:
    """One disease: the candidates (a cited source and a database parameter) and what was left out, with the reason."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        module = cls()
    paragraph = sources_paragraph(cls.__doc__)
    cited_dois = dois_in(paragraph)
    keep, left = [], []
    for name, par in module.pars.items():
        value = getattr(par, "value", par)
        source, doc = getattr(par, "source", None), getattr(par, "doc", None)
        kind = source_kind(source)
        row = {"library_parameter": name, "library_value": repr(value), "source": source, "doc": doc, "kind": kind}
        if name == "beta":
            r0, rng = r0_from_text(doc, source)
            if r0 is None and rng is None:
                left.append(row | {"why": "a transmission rate, tied to the library's model; its text states no R0"})
                continue
            parameter, note, number, spread = "r0", "Read from the library's own text; the rate per day is not carried over.", r0, (f"source's range {rng[0]:g} to {rng[1]:g}" if rng else None)
        elif name in MAPPING:
            parameter, note = MAPPING[name]
            if parameter in ("fatality_rate", "asymptomatic_fraction"):
                number, spread = number_of(value), (None if number_of(value) is not None else "differs by age group")
                if number is not None and name == "p_symp":
                    number = round(1 - number, 6)
            else:
                number, spread = days_of(value)
                if number is not None and number >= LIFELONG_DAYS:
                    spread = "stands for lifelong"
        else:
            left.append(row | {"why": "the database has no parameter for it"})
            continue
        if kind in ("none", "illustrative"):
            left.append(row | {"why": "no source" if kind == "none" else "marked illustrative", "parameter": parameter})
            continue
        have = ours(entry, parameter)
        already = bool(cited_dois & have["dois"]) or any(d in u for d in cited_dois for u in have["urls"])
        keep.append(row | {"parameter": parameter, "value": number, "spread": spread, "note": note, "ours": have,
                           "verdict": verdict(number, have), "citation_already_listed": already})
    return {"disease": disease, "display_name": entry.get("display_name"), "class": cls.__name__,
            "structure": " ".join((cls.__doc__ or "").strip().split("\n")[0].split()), "sources": paragraph, "candidates": keep, "left_out": left}


def collect() -> list[dict]:
    import starsim.library as ssl

    db = load_db()["diseases"]
    return [candidates(key, db[key], getattr(ssl, name)) for key, name in LIBRARY_CLASS.items() if key in db]


UNIT = {"r0": "", "incubation_days": " days", "infectious_days": " days", "immunity_duration": " days", "fatality_rate": "", "asymptomatic_fraction": ""}


def fmt(value: float | None, parameter: str) -> str:
    return "n/a" if value is None else f"{value:g}{UNIT.get(parameter, '')}"


def have_text(have: dict, parameter: str) -> str:
    if have.get("typical") is None:
        return f"none ({have['n_estimates']} listed estimates)"
    rng = f", range {have['min']:g} to {have['max']:g}" if have.get("min") is not None and have.get("max") is not None else ""
    return f"{fmt(have['typical'], parameter)}{rng} ({have['n_estimates']} listed estimates)"


def cell(text) -> str:
    return str(text if text is not None else "").replace("|", "\\|").replace("\n", " ")


def render(found: list[dict], versions: str) -> str:
    n_keep = sum(len(d["candidates"]) for d in found)
    n_left = sum(len(d["left_out"]) for d in found)
    lines = [
        "# Candidate estimates from Starsim's disease library",
        "",
        f"Generated by `scripts/export_library_candidates.py` ({versions}). Nothing here is in EpiChat's database: this is a list to review.",
        "",
        f"- **{n_keep} candidates** across {sum(1 for d in found if d['candidates'])} diseases: a library value that names a source and stands for one of the database's parameters.",
        f"- **{n_left} left out**, each with the reason: marked illustrative, no source, a transmission rate with no R0 stated, or a parameter the database has no field for.",
        f"- Library diseases the database does not cover: {', '.join(NOT_COVERED)}.",
        "",
        "How to read a candidate: \"Kind\" is `cited` (a publication or an agency) or `model` (the defaults of another model, such as MEmilio or TBsim, which is weaker evidence). The library's source labels are short; the full citations are in each disease's \"Sources\" paragraph, quoted from the library. A candidate becomes a database estimate only after someone opens the paper and confirms the value, its population and its meaning.",
        "",
    ]
    for d in found:
        lines += [f"## {d['display_name']} (`ssl.{d['class']}`)", "", f"Library model: {d['structure']}.", ""]
        if d["sources"]:
            lines += [f"> {d['sources']}", ""]
        if d["candidates"]:
            lines += ["| Database parameter | Library value | Library's source label | Kind | Database has | Compared | Citation already in our list | Notes |", "|---|---|---|---|---|---|---|---|"]
            for c in d["candidates"]:
                notes = "; ".join(x for x in (c["spread"], f"library: \"{c['doc']}\"" if c["doc"] else None, c["note"]) if x)
                lines.append(f"| {c['parameter']} | {fmt(c['value'], c['parameter'])} (`{cell(c['library_parameter'])}`) | {cell(c['source'])} | {c['kind']} | {have_text(c['ours'], c['parameter'])} | {c['verdict']} | {'yes' if c['citation_already_listed'] else 'no'} | {cell(notes)} |")
            lines.append("")
        else:
            lines += ["No candidates.", ""]
        if d["left_out"]:
            lines += ["<details><summary>Left out (" + str(len(d["left_out"])) + ")</summary>", "", "| Library parameter | Value | Source label | Why left out |", "|---|---|---|---|"]
            lines += [f"| `{cell(x['library_parameter'])}` | `{cell(x['library_value'])}` | {cell(x['source']) or 'none'} | {x['why']} |" for x in d["left_out"]]
            lines += ["", "</details>", ""]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--out", type=Path, help="where to write the Markdown list; printed when omitted")
    args = parser.parse_args()
    import starsim as ss

    text = render(collect(), f"starsim {ss.__version__}")
    if args.out:
        args.out.write_text(text + "\n", encoding="utf-8", newline="\n")
        print(f"wrote {args.out}")
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        print(text)


if __name__ == "__main__":
    main()
