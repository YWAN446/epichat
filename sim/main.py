"""EpiChat simulation service.

Private FastAPI app: accepts parameters in the v1 flat shape or schema v2
(a v1 body is migrated before validation), runs Starsim through the package's
builder in a child process (`python -m epichat.sim.run_params`), repairs
parameters with the model when a run fails, and returns v2 effective
parameters, stats, series, the replicate block for more than one replicate,
and the diagnostics of spec section 10. Reachable from the web app only through the Vercel service binding
plus a shared secret.
"""
from __future__ import annotations

import hmac
import os
import platform
import sys
import tempfile
import time
from pathlib import Path
from typing import Annotated, Literal

HERE = Path(__file__).resolve().parent
PACKAGE_ROOT = HERE if (HERE / "epichat").is_dir() else HERE.parent   # Vercel copy vs. local checkout
if str(PACKAGE_ROOT) not in sys.path:
    sys.path.insert(0, str(PACKAGE_ROOT))
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
os.environ.setdefault("EPICHAT_CACHE_DIR", str(Path(tempfile.gettempdir()) / "epichat-cache"))

from contextlib import asynccontextmanager  # noqa: E402
from importlib.metadata import version as _package_version  # noqa: E402

from fastapi import Depends, FastAPI, HTTPException, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402
from pydantic import BaseModel, Field, ValidationError  # noqa: E402

from epichat.data_loaders.demographics import get_demographics_for_sim  # noqa: E402
from epichat.params.migrate import coerce_params  # noqa: E402
from epichat.sim.diagnostics import as_dicts, diagnose  # noqa: E402
from runner import warm, write_script  # noqa: E402
from series import scale_stats, scaled_bands, scaled_outcome, thin  # noqa: E402
from service import agent_years, exceeds_cap, simulate  # noqa: E402
from settings import Settings, load_settings  # noqa: E402
import report_render as render  # noqa: E402

# Read from package metadata: importing starsim itself costs over a second
# in the parent, which only ever runs it in a child process (forked from a
# server that has imported it: runner.py).
STARSIM_VERSION = _package_version("starsim")

@asynccontextmanager
async def _lifespan(_: FastAPI):
    warm()                      # the forkserver imports Starsim while the service waits for its first request
    yield


app = FastAPI(title="EpiChat simulation service", docs_url=None, redoc_url=None, lifespan=_lifespan)
_state = {"served": False}


class SimulateRequest(BaseModel):
    params: dict                                     # v1 flat or schema v2; coerced in the route
    pop_scale: float = Field(default=1.0, ge=1.0, le=1e9)
    context_text: str = Field(default="", max_length=6000)
    disease: str | None = Field(default=None, max_length=80)   # the scenario's disease, for the diagnostics' database checks


def _error(status: int, kind: str, **extra) -> JSONResponse:
    return JSONResponse(status_code=status, content={"ok": False, "error": {"kind": kind, **extra}})


@app.exception_handler(Exception)
async def _unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    # Anything the loop did not classify still answers in the contract shape.
    return _error(500, "execution_failed", detail=f"{type(exc).__name__}: {exc}")


@app.exception_handler(HTTPException)
async def _http_error(_: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, dict) else {"kind": "error", "detail": exc.detail}
    return JSONResponse(status_code=exc.status_code, content={"ok": False, "error": detail})


def _validation_detail(errors: list[dict], prefix: tuple[str, ...] = ()) -> list[dict]:
    # pydantic's error objects can carry non-serializable ctx values; copy only what the client needs
    return [{"loc": [*prefix, *[str(p) for p in e.get("loc", [])]], "msg": e.get("msg", ""), "type": e.get("type", "")}
            for e in errors]


@app.exception_handler(RequestValidationError)
async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    return _error(422, "invalid_params", detail=_validation_detail(exc.errors()))


def require_bearer(request: Request) -> Settings:
    settings = load_settings()
    if not settings.shared_secret:
        raise HTTPException(500, {"kind": "misconfigured"})
    given = request.headers.get("authorization", "")
    expected = f"Bearer {settings.shared_secret}"
    if not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(401, {"kind": "unauthorized"})
    return settings


@app.get("/health")
def health() -> dict:
    return {"ok": True, "starsim_version": STARSIM_VERSION,
            "python_version": platform.python_version(), "cold_start": not _state["served"]}


@app.post("/simulate")
def simulate_route(body: SimulateRequest, settings: Settings = Depends(require_bearer)):
    try:
        params = coerce_params(body.params)
    except ValidationError as exc:
        return _error(422, "invalid_params", detail=_validation_detail(exc.errors(), ("params",)))
    except (TypeError, ValueError) as exc:
        # A malformed v1 body fails inside the migration, before pydantic sees it; still the client's fault.
        return _error(422, "invalid_params", detail=[{"loc": ["params"], "msg": f"{type(exc).__name__}: {exc}", "type": "value_error"}])
    if exceeds_cap(params, settings):
        requested = agent_years(params)
        return _error(
            422, "too_large",
            detail=(f"n_agents × sim_dur_years × runs = {requested:,.0f} exceeds the cap of {settings.max_agent_years:,.0f} agent-years "
                    "(runs: n_replicates, and 8 more for a fit); reduce n_agents, sim_dur_years or n_replicates, or drop the fit"),
            agent_years=requested, cap=settings.max_agent_years,
        )
    cold_start = not _state["served"]
    started = time.perf_counter()
    outcome = simulate(params, body.context_text, settings)
    _state["served"] = True
    duration_ms = int((time.perf_counter() - started) * 1000)

    if not outcome.ok:
        if outcome.timed_out:
            return _error(504, "timeout", seconds=settings.timeout_seconds,
                          repairs=outcome.repairs, attempts=outcome.attempts)
        return _error(500, "execution_failed", detail=outcome.error or "unknown execution error",
                      repairs=outcome.repairs, attempts=outcome.attempts)

    stats, series = scaled_outcome(outcome.stats, outcome.series, body.pop_scale)
    replicates = None
    if outcome.replicates:
        # Scaled to the population like stats and series; the bands are thinned on the series' stride.
        replicates = dict(outcome.replicates)
        replicates["stats"] = [scale_stats(s, body.pop_scale) for s in replicates.get("stats", [])]
        replicates["bands"] = scaled_bands(replicates.get("bands", {}), outcome.series["day"], body.pop_scale, settings.series_max_points)
    # Spec 10: on the child's full series, in agent units, with the disease the web app named.
    began = time.perf_counter()
    diagnostics = as_dicts(diagnose(outcome.effective_params, outcome.series, outcome.stats, outcome.replicates, body.disease))
    if "timing" in outcome.stats:   # the seconds of each stage (replicates.py); the checks run here, after duration_ms was taken
        stats["timing"] = outcome.stats["timing"] = {**outcome.stats["timing"], "diagnostics": round(time.perf_counter() - began, 1)}
    return {
        "ok": True,
        "effective_params": outcome.effective_params.model_dump(mode="json"),
        "population": int(round(outcome.effective_params.run.n_agents * body.pop_scale)),
        "stats": stats,
        "stats_agents": outcome.stats,
        "series": thin(series, settings.series_max_points),
        "replicates": replicates,
        "diagnostics": diagnostics,
        "pop_scale": body.pop_scale,
        "repairs": outcome.repairs,
        "attempts": outcome.attempts,
        "duration_ms": duration_ms,
        "cold_start": cold_start,
        "starsim_version": STARSIM_VERSION,
    }


@app.get("/demographics/{iso3}")
def demographics(iso3: str, settings: Settings = Depends(require_bearer)):
    code = iso3.strip().upper()
    try:
        demo = get_demographics_for_sim(code)
    except ValueError:
        return _error(404, "not_found")
    return {"ok": True, "iso3": code, "birth_rate": demo["birth_rate"],
            "death_rate": demo["death_rate"], "source": demo["source"]}


SCRIPT_TIMEOUT_SECONDS = 45.0       # a script is written in a second or two; a library disease's R0 takes a few more (the web app waits 60)


class ScriptSource(BaseModel):
    """One line of where a run's values came from. Free text from the web app (a citation, a title, a link): the script writes
    it in a comment, on one line (epichat/sim/script.py plain)."""
    kind: str = Field(default="", max_length=160)
    what: str = Field(max_length=160)
    value: str = Field(default="", max_length=160)
    source: str = Field(max_length=600)


class ScriptAbout(BaseModel):
    """What the script's header says of the run (epichat/sim/script.py starsim_script); numbers and a date only, since each is
    written into a Python file."""
    run: int | None = Field(default=None, ge=1, le=100_000)
    made: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    pop_scale: float = Field(default=1.0, ge=1.0, le=1e9)
    starsim_version: str | None = Field(default=None, pattern=r"^[0-9A-Za-z.+-]{1,40}$")
    seed: int | None = Field(default=None, ge=0, le=2**31 - 1)
    code: str | None = Field(default=None, pattern=r"^[0-9a-f]{6,40}$")
    sources: list[ScriptSource] | None = Field(default=None, max_length=80)
    shown: dict[Literal["peak_infections", "peak_day", "total_infected", "total_deaths"], Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)]] | None = None


class ScriptRequest(BaseModel):
    params: dict                                     # the run's effective parameters (v1 flat or schema v2)
    about: ScriptAbout = Field(default_factory=ScriptAbout)


@app.post("/script")
def script_route(body: ScriptRequest, settings: Settings = Depends(require_bearer)):
    """A run as a Starsim script the user can download and run again; the web app's download route calls this."""
    try:
        params = coerce_params(body.params)
    except ValidationError as exc:
        return _error(422, "invalid_params", detail=_validation_detail(exc.errors(), ("params",)))
    except (TypeError, ValueError) as exc:
        return _error(422, "invalid_params", detail=[{"loc": ["params"], "msg": f"{type(exc).__name__}: {exc}", "type": "value_error"}])
    output_path = Path(tempfile.gettempdir()) / f"epichat-script-{os.getpid()}-{time.time_ns()}.json"
    result = write_script(params, body.about.model_dump(exclude_none=True), output_path, SCRIPT_TIMEOUT_SECONDS)
    if not result.ok:
        if result.timed_out:
            return _error(504, "timeout", seconds=SCRIPT_TIMEOUT_SECONDS)
        return _error(500, "execution_failed", detail=result.error or "unknown error")
    return Response(content=result.text, media_type="text/x-python; charset=utf-8")


class ExportRequest(BaseModel):
    format: Literal["docx", "pdf"]
    document: dict


@app.post("/export")
def export_route(body: ExportRequest, settings: Settings = Depends(require_bearer)):
    """A report document (web/lib/report/document.ts) as Word or PDF; the web app's download route calls this."""
    problems = render.validate_document(body.document)
    if problems:
        return _error(422, "invalid_document", detail="; ".join(problems[:10]))
    data = render.render_docx(body.document) if body.format == "docx" else render.render_pdf(body.document)
    return Response(content=data, media_type=render.MEDIA[body.format])
