"""A run's Starsim script (epichat/sim/script.py) builds the sim build_sim builds: for each structure the script is run beside
the builder, and every result of the two is the same, to the last digit."""
import os
import subprocess
import sys
import typing

import pandas as pd
import pytest

os.environ.setdefault("MPLBACKEND", "Agg")      # the script imports pyplot; no window in a test

from epichat.params import tables
from epichat.params.r0 import with_r0
from epichat.params.registry import MODELS
from epichat.params.schema_v2 import ContactMatrix, SimParamsV2
from epichat.schema import Intervention
from epichat.sim.builder import build_sim, model_code
from epichat.sim.model import LIBRARY
from epichat.sim.outputs import extract
from epichat.sim.script import HEADLINE, starsim_script

SEIR = dict(model="seir", dur_exp=dict(mean_days=3, dist="gamma", sd_days=1.5), dur_inf=dict(mean_days=6, dist="gamma", sd_days=3))
SEIAR = dict(model="seiar", dur_exp=dict(mean_days=3), dur_inf=dict(mean_days=6, dist="lognormal", sd_days=3), p_asymp=0.4, rel_trans_asymp=0.5, rel_trans_exposed=0.1)
SIS_BOOST = dict(model="sis", sis_imm_boost=0.5, sis_waning=2.0, initial_immune_frac=0.2)
CAMPAIGN = dict(type="vaccine", kind="campaign", coverage=0.5, start_day=10, end_day=40, efficacy=0.9)


def kenya(**more) -> dict:
    shares = tables.age_shares("KEN", 2024)
    return dict(age_source="un_wpp", country="KEN", demographics_year=2024, auto_demographics=False,
                age_pct_under18=shares[0] * 100, age_pct_18_64=shares[1] * 100, age_pct_over65=shares[2] * 100) | more


def kenya_contacts() -> dict:
    return dict(network_type="age_structured", contacts=ContactMatrix.from_rows(tables.contact_matrix("KEN")).model_dump(),
                contacts_source=f"{tables.contact_study('KEN')}:KEN")


def case(solver=None, days=90, n=2000, r0=3.0, disease=None, network=None, demographics=None, interventions=(), **run) -> dict:
    return dict(r0=r0, schema_version=2, disease={"seed": {"mode": "count", "value": 20}, **(disease or {})}, network=network or {},
                demographics=demographics or {}, interventions=list(interventions),
                run={"n_agents": n, "sim_dur_years": days / 365, "rand_seed": 3, "solver": solver, **run})


def params(body: dict) -> SimParamsV2:
    """The case at its R0: an outbreak that spreads, so that the two runs have something to differ in."""
    return with_r0(SimParamsV2.model_validate({key: value for key, value in body.items() if key != "r0"}), body["r0"])


BIRTHS = dict(use_demographics=True, birth_rate=30.0, death_rate=8.0, auto_demographics=False)
HYBRID = dict(network_type="hybrid")
LASTING = dict(network_type="random", contact_duration_days=3)
COVID = dict(library="covid", r0_target=3.0, seed=dict(mode="fraction", value=0.002))

CASES = {
    # the six models
    "sir": case("ode"),
    "sir as agents": case("abm"),
    "seir with deaths": case("ode", disease={**SEIR, "p_death": 0.02}),
    "seir with deaths as agents": case("abm", disease={**SEIR, "p_death": 0.02}),
    "a spread narrower than fifty stages": case("ode", disease=dict(dur_inf=dict(mean_days=7, dist="gamma", sd_days=0.5))),
    "sis": case("ode", disease=dict(model="sis")),
    "sis with immunity": case("ode", disease=SIS_BOOST),
    "sis with immunity as agents": case("abm", disease=SIS_BOOST),
    "sirs": case("ode", days=200, disease=dict(model="sirs", dur_immune=dict(mean_days=40, dist="lognormal", sd_days=20))),
    "seirs as agents": case("abm", days=200, disease={**SEIR, "model": "seirs", "dur_immune": dict(mean_days=40)}),
    "seiar": case("ode", disease=SEIAR),
    "seiar as agents": case("abm", disease=SEIAR),
    # who is susceptible, who dies, who starts infected or immune
    "susceptibility and deaths by age": case("ode", disease={**SEIR, "rel_sus_age": dict(children=0.5, adults=1.0, elderly=1.5), "p_death": 0.01, "p_death_age": dict(elderly=0.1)}),
    "susceptibility and deaths by age as agents": case("abm", disease={**SEIR, "rel_sus_age": dict(children=0.5, adults=1.0, elderly=1.5), "p_death_age": dict(children=0.001, adults=0.01, elderly=0.1)}),
    "varying susceptibility": case("ode", disease=dict(rel_sus_cv=1.0)),
    "a share seeded": case("ode", disease=dict(seed=dict(mode="fraction", value=0.004))),
    "seeded later, a count": case("ode", disease=dict(seed=dict(mode="count", value=15, day=20))),
    "seeded later, a share, as agents": case("abm", disease=dict(seed=dict(mode="fraction", value=0.01, day=12))),
    "immune at the start": case("ode", disease=dict(initial_immune_frac=0.3, past_infection_frac=0.1)),
    "immune at the start by age": case("ode", disease=dict(initial_immune_frac=0.8, vaccinated_under_age=15, past_infection_frac=0.4, past_infection_min_age=30)),
    "immune at the start by age as agents": case("abm", disease=dict(initial_immune_frac=0.8, vaccinated_under_age=15), demographics=kenya()),
    # contacts
    "a network beta": case("ode", network=dict(network_beta=0.5, n_contacts=12)),
    "contacts that vary": case(network=dict(contacts_dist="poisson")),
    "contacts that last": case(network=LASTING),
    "contacts by age": case("ode", network=dict(network_type="age_structured")),
    "contacts by age as agents": case("abm", network=dict(network_type="age_structured"), demographics=dict(age_source="shares", age_pct_under18=40, age_pct_18_64=52, age_pct_over65=8)),
    "a country's contacts, less of them at school": case("ode", network=kenya_contacts(), demographics=kenya(), interventions=[dict(type="contact_reduction", layer="school", scale=0.6, start_day=10, end_day=50)]),
    "a country's contacts, less of them at school and at work, as agents": case("abm", network=kenya_contacts(), demographics=kenya(), interventions=[
        dict(type="contact_reduction", layer="school", scale=0.6, start_day=10), dict(type="contact_reduction", layer="work", scale=0.3, start_day=20, end_day=50)]),
    "the hybrid network": case(network=HYBRID),
    "the hybrid network with schools closed": case(network={**HYBRID, "layer_beta": dict(household=3.0, school=0.6, work=0.6, community=0.3)}, interventions=[dict(type="contact_reduction", layer="school", scale=1.0, start_day=10, end_day=50)]),
    # births and deaths
    "births and deaths": case("ode", days=200, demographics=BIRTHS),
    "births and deaths as agents": case("abm", days=200, demographics=BIRTHS),
    "a country's births and deaths by age": case("ode", days=800, demographics=kenya(**BIRTHS)),
    "a country's births and deaths by age as agents": case("abm", days=800, demographics=kenya(**BIRTHS)),
    # interventions
    "routine vaccination": case("ode", days=400, demographics=BIRTHS, interventions=[dict(type="vaccine", coverage=0.9, at_age_months=9, start_day=5)]),
    "routine vaccination as agents": case("abm", days=400, demographics=BIRTHS, interventions=[dict(type="vaccine", coverage=0.9, at_age_months=24, start_day=5, end_day=300)]),
    "a campaign": case("ode", interventions=[CAMPAIGN]),
    "a campaign for some ages, wearing off, as agents": case("abm", interventions=[{**CAMPAIGN, "age_min": 5, "age_max": 40, "protection_days": 30, "leaky": False}]),
    "a vaccination on one day for the young": case("ode", interventions=[dict(type="vaccine", kind="campaign", coverage=0.6, start_day=8, end_day=8, age_max=18)]),
    "treatment": case("ode", disease=SEIR, interventions=[dict(type="treatment", coverage=0.5, efficacy=0.9, start_day=10)]),
    "treatment after a delay, with a limit, as agents": case(disease=SEIAR, interventions=[dict(type="treatment", coverage=0.6, efficacy=0.9, start_day=10, end_day=60, delay_days=2, capacity=30, rel_trans_treated=0.5, symptomatic_only=True)]),
    "treatment that isolates": case("ode", disease=SEIAR, interventions=[dict(type="treatment", coverage=0.6, start_day=5, rel_trans_treated=0.3)]),
    "treatment where recovery gives some immunity": case("ode", disease=SIS_BOOST, interventions=[dict(type="treatment", coverage=0.6, start_day=5)]),
    "isolation": case("ode", disease=SEIAR, interventions=[dict(type="isolation", coverage=0.5, efficacy=0.8, start_day=10)]),
    "isolation after a delay, as agents": case(disease=SEIR, interventions=[dict(type="isolation", coverage=0.5, efficacy=0.8, start_day=10, delay_days=1, symptomatic_only=True)]),
    "seasonality": case("ode", days=300, interventions=[dict(type="seasonality", scale=0.3, shift=0.25)]),
    "testing": case("ode", disease=SEIAR, interventions=[dict(type="testing", coverage=0.2, every_days=7, sensitivity=0.9, specificity=0.98, efficacy=0.95, start_day=7, end_day=70)]),
    "testing as agents, where recovery gives some immunity": case("abm", disease=SIS_BOOST, interventions=[dict(type="testing", coverage=0.2, every_days=5, start_day=7)]),
    "less transmission and fewer contacts": case("ode", interventions=[dict(type="transmission_reduction", scale=0.3, start_day=15, end_day=60), dict(type="contact_reduction", scale=0.2, start_day=30)]),
    "a response of behavior": case("ode", disease=SEIAR, interventions=[dict(type="behavior_response", scale=0.6, half_prevalence=0.02, memory_days=7, start_day=5)]),
    "a response of behavior as agents": case("abm", interventions=[dict(type="behavior_response", scale=0.6, start_day=5, end_day=60)]),
    # Starsim's library
    "covid": case("ode", disease=COVID),
    "covid as agents, with a campaign": case("abm", disease={**COVID, "initial_immune_frac": 0.1}, interventions=[CAMPAIGN, dict(type="transmission_reduction", scale=0.2, start_day=20)]),
    "covid in a country": case("ode", days=400, disease=COVID, demographics=kenya(**BIRTHS)),
    "covid in a country as agents, seeded later with a count": case("abm", days=120, disease={**COVID, "seed": dict(mode="count", value=12, day=5)}, demographics=kenya(), interventions=[dict(type="seasonality", scale=0.2, shift=0.1)]),
    "covid seeded with a count": case("ode", disease={**COVID, "seed": dict(mode="count", value=10)}),
    # branches the review of 2026-12-14 found without a case
    "every setting of a country's contacts named": case("ode", network=kenya_contacts(), demographics=kenya(), interventions=[
        dict(type="contact_reduction", layer=layer, scale=0.2 + 0.1 * k, start_day=10 + k) for k, layer in enumerate(("household", "school", "work", "community"))]),
    "routine vaccination at birth": case("abm", days=400, demographics=BIRTHS, interventions=[dict(type="vaccine", coverage=0.8, at_age_months=0, start_day=5)]),
    "treatment for everyone, no coverage given": case("ode", disease=SEIR, interventions=[dict(type="treatment", start_day=10, efficacy=0.7)]),
    "no random seed given": case("abm", rand_seed=None),
    # infections brought in from outside (manual testing, 2026-12-15)
    "imported cases": case("ode", disease={**SEIR, "imports_per_day": 2}),
    "imported cases as agents, fewer than one a day": case("abm", days=200, disease={"imports_per_day": 0.2}),
    "covid with imported cases and a later seeding": case("ode", disease={**COVID, "seed": dict(mode="count", value=10, day=7), "imports_per_day": 1.5}),
}


def script_sim(text: str, **kwargs):
    """The script's own sim and its headline function, without running its main part."""
    space = {"__name__": "epichat_run"}
    exec(compile(text, "epichat_run.py", "exec"), space)
    return space["make_sim"](**kwargs), space["headline"]


@pytest.mark.parametrize("name", list(CASES))
def test_the_script_gives_the_run_the_builder_gives(name):
    p = params(CASES[name])
    sim, headline = script_sim(starsim_script(p))
    sim.run()
    ref = build_sim(p)
    ref.run()
    assert sim.solver.name == ref.solver.name == (CASES[name]["run"]["solver"] or ref.solver.name)
    pd.testing.assert_frame_equal(sim.to_df(), ref.to_df(), check_exact=True)
    stats = extract(ref, p, light=True)["stats"]
    assert headline(sim) == {key: stats[key] for key in HEADLINE}
    assert stats["total_infected"] > 5 * stats["seeds"], "the outbreak has to spread for the comparison to mean anything"
    drawn(sim, headline, stats)
    # reading the run changes nothing of it: the numbers come out the same again, and the results saved afterwards are the run's
    assert headline(sim) == {key: stats[key] for key in HEADLINE}
    pd.testing.assert_frame_equal(sim.to_df(), ref.to_df(), check_exact=True)


def drawn(sim, headline, stats):
    """The script's plot(): the four charts EpiChat shows first, drawn from the run's own results (the owner, 2026-12-14:
    "Does the code include visualizations code?")."""
    import matplotlib.pyplot as plt
    import numpy as np
    fig = headline.__globals__["plot"](sim)           # the script's functions share its namespace
    try:
        axes = fig.axes
        assert [ax.get_title() for ax in axes] == ["Currently infected", "People in each state", "New infections a day", "Running totals"]
        infected, states, new, totals = ([np.asarray(line.get_ydata(), dtype=float) for line in ax.get_lines()] for ax in axes)
        assert len(infected) == 1 and int(round(infected[0].max())) == stats["peak_infections"] and int(infected[0].argmax()) == stats["peak_day"]
        assert len(states) >= 2 and all(len(line) == stats["sim_days"] and np.isfinite(line).all() for line in states)
        assert int(round(new[0].sum())) == stats["total_infected"] and int(round(totals[0][-1])) == stats["total_infected"]
        assert len(totals) == (2 if stats["total_deaths"] > 0 else len(totals)) and (len(totals) == 1 or int(round(totals[1][-1])) == stats["total_deaths"])
        labels = [text.get_text() for text in axes[1].get_legend().get_texts()]
        assert labels[0] == "Susceptible" and len(labels) == len(states) and all(ax.get_ylabel() == "People" for ax in axes)
    finally:
        plt.close(fig)


def test_the_cases_cover_every_model_and_every_intervention():
    """A model or an intervention added to EpiChat needs its case above (and its lines in the script)."""
    bodies = [params(body) for body in CASES.values()]
    assert {p.disease.model for p in bodies if p.disease.library is None} == set(MODELS)
    assert {p.disease.library for p in bodies if p.disease.library} == set(LIBRARY)
    assert {i.type for p in bodies for i in p.interventions} == set(typing.get_args(Intervention.model_fields["type"].annotation))
    assert {p.network.network_type for p in bodies} == {"random", "age_structured", "hybrid"}


def test_another_seed_is_another_run_of_agents_and_the_seed_given_is_the_scripts_own():
    p = params(case("abm", n_replicates=5))
    text = starsim_script(p, about=dict(seed=5))
    assert "SEED = 5 " in text and "for seed in range(3, 8):" in text and "This script runs that one (random seed 5)" in " ".join(text.split())
    sim, _ = script_sim(text)
    sim.run()
    ref = build_sim(p, seed=5)
    ref.run()
    pd.testing.assert_frame_equal(sim.to_df(), ref.to_df(), check_exact=True)
    other, _ = script_sim(text, rand_seed=4)
    other.run()
    assert not other.to_df().equals(sim.to_df())
    first = starsim_script(p)
    assert "SEED = 3 " in first and "runs the first (random seed 3), so its numbers differ" in " ".join(first.split())


def test_the_header_says_what_the_run_was_and_what_the_script_leaves_out():
    p = params(case("ode", n=20000, disease=SEIR, interventions=[CAMPAIGN, CAMPAIGN], calibration=dict(cases=[3, 8, 20, 45, 80, 120], period_days=7)))
    shown = dict(peak_infections=1250000, peak_day=61, total_infected=3900000, total_deaths=0)
    text = starsim_script(p, about=dict(run=4, made="2026-12-14", pop_scale=250.0, starsim_version="4.0.0rc3", shown=shown))
    head = text.split('"""')[1]
    assert head.startswith("EpiChat run 4 as a Starsim script (run made 2026-12-14).")
    assert "An SEIR model: 20,000 simulated people standing for 5,000,000 over 90 days, run as a compartmental model (ODE)." in head
    assert "Interventions: vaccination." in head
    assert "a peak of 1,250,000 infected at once, on day 61; 3,900,000 infections in all; 0 deaths" in " ".join(head.split())
    assert "made the run on Starsim 4.0.0rc3" in head and "fitted the model to reported counts" in head and "replicates" not in head
    assert "should give the same" not in head          # another Starsim: the numbers can differ, and no promise beside that
    assert "SCALE = 250.0" in text and "* SCALE:,.0f}" in text and '"epichat-run-4.csv"' in text and "epichat-run-4.csv" in head
    plain = starsim_script(params(case("ode")))
    assert "SCALE" not in plain and plain.split('"""')[1].startswith("An EpiChat run as a Starsim script.")
    assert "import pandas" not in plain and "starsim.library" not in plain and "fitted" not in plain


@pytest.mark.parametrize("name", sorted(CASES))
def test_every_value_of_the_model_is_explained(name):
    """The owner, 2026-12-14: the code has "enough comments to explain each parameters and settings". Every argument that sets
    a value says what it is, beside it or on the lines above it."""
    text = starsim_script(params(CASES[name]))
    lines = text[text.index("def make_sim"):text.index("def headline")].splitlines()
    bare = []
    for k, line in enumerate(lines):
        arg = line.strip()
        if len(line) - len(line.lstrip()) != 8 or arg.startswith("#") or arg[0].isdigit() or arg[0] in "-]":
            continue                                    # not an argument: a comment, or a row of a list of numbers
        if "=" not in arg or arg.startswith(("name=", "ss.contacts(")):
            continue                                    # a variable passed on, a name, a matrix of the contacts (explained above its list)
        if "#" not in arg and not lines[k - 1].strip().startswith("#"):
            bare.append(arg)
    assert bare == []
    for statement in ("beta = ", "dur_inf = ", "disease.stratify(", "network = ", "people = ", "births = ", "deaths = "):
        for k, line in enumerate(lines):
            if line.startswith("    " + statement):
                above = next(other for other in reversed(lines[:k]) if not other.startswith("     ") and other.strip() not in ("", "]"))
                assert "#" in line or above.strip().startswith("#") or above.startswith(("    age_counts", "    age_weights", "    dying_at_age")), line
    assert "POPULATION = " in text and all("#" in line for line in text.splitlines() if line.startswith(("POPULATION = ", "DAYS = ", "SEED = ", "SCALE = ")))


def test_the_same_numbers_are_promised_only_for_a_run_the_model_was_built_the_same_way_for():
    """Review, 2026-12-14: the script is written as the model is built today, and a run made before a change to the builder,
    or stored before its Starsim version was, was told it should give the same numbers."""
    from importlib.metadata import version
    p = params(case("ode"))
    shown = dict(peak_infections=900, peak_day=40, total_infected=1800, total_deaths=0)
    head = lambda **about: " ".join(starsim_script(p, about=dict(shown=shown, **about)).split('"""')[1].split())
    today = head(code=model_code(), starsim_version=version("starsim"))
    assert f"With Starsim {version('starsim')} this script should give the same." in today and "can differ" not in today
    for about in (dict(code="0123abcd4567", starsim_version=version("starsim")), dict(starsim_version=version("starsim")), dict(code=model_code()), {}):
        earlier = head(**about)
        assert "a peak of 900 infected at once" in earlier and "should give the same" not in earlier, about
        assert "code for building the model has changed since this run was made, or the run is from before" in earlier and "can differ from the run's" in earlier
    assert len(model_code()) == 12 and model_code() == model_code()
    assert "can differ" not in starsim_script(p)          # nothing known of a run: nothing said of its numbers


def test_the_script_says_where_its_values_came_from():
    """The owner, 2026-12-14: "Do we provide the source of data we used like the literature and from public API in the comments
    of the code?" The sources recorded with the run are listed with their citations, and a table the script holds names its own."""
    p = params(case("abm", network=kenya_contacts(), demographics=kenya(**BIRTHS), days=800,
                    interventions=[dict(type="contact_reduction", layer="school", scale=0.4, start_day=10)]))
    sources = [dict(kind="Data (public sources and EpiChat's bundled tables)", what="Birth rate", value="27.4 per 1,000", source="UN WPP 2024, Kenya, 2024. https://population.un.org/dataportal/"),
               dict(kind="Literature references chosen in the conversation", what="Infectious period (literature)", value="8 days", source="Measles in households (2019). https://example.org/paper"),
               dict(kind="EpiChat's disease database, for Measles", what="R0", value="15", source="https://pubmed.ncbi.nlm.nih.gov/28757186/")]
    text = starsim_script(p, about=dict(run=1, sources=sources))
    block = text[text.index("# Where the values came from"):text.index("import matplotlib")]
    said = " ".join(line.lstrip("# ").strip() for line in block.splitlines())
    assert all(line.startswith("#") or not line for line in block.splitlines())            # comments, every line
    for item in sources:
        assert f"{item['kind']}:" in block and f"- {item['what']}: {item['value']}. {item['source']}" in said
    assert "A value not listed here was set in the conversation" in said
    # the tables the script holds name their own sources, beside them
    body = " ".join(text.replace("#", " ").split())           # a long comment is wrapped over lines
    assert "Source: UN World Population Prospects 2024, population by single year of age." in body
    assert "KEN's death rates by age. Source: UN World Population Prospects 2024." in body
    assert "KEN's projected crude birth rates. Source: UN World Population Prospects 2024." in body
    assert "Source: the synthetic contact matrices of Prem et al. 2021 for KEN" in body
    assert "Source: EpiChat's default, values like those of the POLYMOD surveys" in " ".join(starsim_script(params(case("ode", network=dict(network_type="age_structured")))).replace("#", " ").split())

    # nothing recorded is said; and a script written without a stored run says nothing of sources
    none = starsim_script(p, about=dict(run=1, sources=[]))
    assert "EpiChat recorded no data source or reference for this run" in " ".join(none.split())
    assert "Where the values came from" not in starsim_script(p)


def test_a_source_cannot_write_code_into_the_script():
    """A citation is text from outside: a title a web search found, a reference's name. It stands in a comment on one line,
    whatever it holds."""
    p = params(case("ode"))
    breaks = ["\n", "\r", "\r\n", "\x0b", "\x0c", "\x1c", "\x1d", "\x1e", "\x85", "\u2028", "\u2029"]
    for br in breaks:
        hostile = f'A title{br}import os{br}os.system("echo owned"){br}"""'
        text = starsim_script(p, about=dict(sources=[dict(kind=f"Data{br}raise SystemExit(1)", what=f"Birth rate{br}x = 1", value=f"1{br}y = 2", source=hostile)]))
        block = text[text.index("# Where the values came from"):text.index("import matplotlib")]
        assert all(line.startswith("#") or not line for line in block.splitlines()), repr(br)
        assert all(line.lstrip().startswith("#") or "os.system" not in line for line in text.splitlines()), repr(br)
        compile(text, "script", "exec")
        import ast
        names = {node.id for node in ast.walk(ast.parse(text)) if isinstance(node, ast.Name)}
        assert "os" not in names and "SystemExit" not in names, repr(br)
    long = starsim_script(p, about=dict(sources=[dict(kind="Data", what="Birth rate", value="1", source="x" * 5000)] * 500))
    assert long.count("- Birth rate") == 80 and max(len(line) for line in long.splitlines() if "xxxx" in line) <= 620


def test_the_script_runs_on_its_own_and_prints_what_epichat_shows(tmp_path):
    """As a user runs it: python <file>, with nothing of EpiChat on the path."""
    p = params(case("ode", disease={**SEIR, "p_death": 0.02}))
    ref = build_sim(p)
    ref.run()
    stats = extract(ref, p, light=True)["stats"]
    path = tmp_path / "epichat-run-1.py"
    path.write_text(starsim_script(p, about=dict(pop_scale=50.0)), encoding="utf-8")
    env = {key: value for key, value in os.environ.items() if key != "PYTHONPATH"} | {"MPLBACKEND": "Agg"}
    done = subprocess.run([sys.executable, str(path)], cwd=tmp_path, env=env, capture_output=True, text=True, timeout=300)
    assert done.returncode == 0, done.stderr[-2000:]
    assert f"Peak: {stats['peak_infections'] * 50:,.0f} infected at once, on day {stats['peak_day']}" in done.stdout
    assert f"Infections in all: {stats['total_infected'] * 50:,.0f}" in done.stdout and f"Deaths from the disease: {stats['total_deaths'] * 50:,.0f}" in done.stdout
    assert "The charts are in epichat-run.png" in done.stdout and (tmp_path / "epichat-run.png").stat().st_size > 20_000          # the four charts, drawn
    saved = pd.read_csv(tmp_path / "epichat-run.csv")
    pd.testing.assert_frame_equal(saved, pd.DataFrame(ref.to_df()), check_exact=False, check_dtype=False, rtol=1e-12)      # the run itself: reading its numbers first changed nothing
    assert len(saved) == stats["sim_days"] and "seir_infected" in saved.columns
