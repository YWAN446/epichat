"""Run one simulation in a child process.

Where the platform has forkserver (Linux, macOS), the first run starts a server that imports Starsim once, and every run is a
child forked from it: separate from the service and from other runs, and killed at the timeout, without paying Starsim's import
(about a second) each time. warm() starts the server ahead of the first request. The server inherits sys.path and the cache
directories below; the child writes the result file and sends its traceback, if any, back on a pipe. Neither the server nor
a child is told about the service's __main__ (_plain_main), so neither runs it: on Vercel that module is the launcher, which
starts a whole second service when it runs. SIM_RUNNER=subprocess switches to the command-line child below anywhere.

Elsewhere (Windows) the child is `python -m epichat.sim.run_params <params.json> <out.json>`, given the parent's import path, the
cache directories and the same timeout; stdout is ignored and stderr's tail is the error.

A child does one of two tasks (epichat/sim/run_params.py): "run", a simulation, or "script", the run of some parameters written
as a Starsim script (write_script)."""
from __future__ import annotations

import json
import multiprocessing as mp
import os
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import types
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from epichat.params.schema_v2 import SimParamsV2

STDERR_TAIL = 2000


@dataclass
class ScriptResult:
    ok: bool
    text: str
    error: str | None
    timed_out: bool


@dataclass
class RunResult:
    ok: bool
    stats: dict
    series: dict
    error: str | None
    timed_out: bool
    duration_ms: int
    replicates: dict | None = None
    effective_params: dict | None = None      # the child's parameters as run (a fitted lever)
    script: str | None = None                 # the task "script": the run as a Starsim script


def forkserver_allowed(env=os.environ) -> bool:
    """Forkserver where the platform has it; SIM_RUNNER=subprocess runs each simulation as its own process anywhere."""
    if env.get("SIM_RUNNER") == "subprocess":
        return False
    return "forkserver" in mp.get_all_start_methods()


FORKS = forkserver_allowed()
_lock = threading.Lock()
_main_lock = threading.Lock()
_context = None


@contextmanager
def _plain_main():
    """While the forkserver or a child starts, __main__ is an empty module.

    Multiprocessing re-runs the parent's __main__ in every server and child it starts, so that functions defined there exist
    in the child. On Vercel __main__ is the launcher (vc__handler__python, which imports vercel_runtime.vc_init), and running
    it starts the whole service: every child booted a second service, whose startup failed, and exited with code 1 before
    the simulation ran (production, 2026-11-21). Nothing a run needs lives in __main__ (the target is runner._child), so
    neither the server nor a child is given one to run. Starts take the lock, since sys.modules is shared by all threads."""
    with _main_lock:
        main = sys.modules.get("__main__")
        sys.modules["__main__"] = types.ModuleType("__main__")
        try:
            yield
        finally:
            if main is None:
                del sys.modules["__main__"]
            else:
                sys.modules["__main__"] = main


def cache_dirs() -> dict[str, str]:
    """Writable numba and matplotlib cache directories (Vercel's package directory is read-only)."""
    scratch = Path(tempfile.gettempdir()) / "epichat-sim"
    return {"NUMBA_CACHE_DIR": str(scratch / "numba"), "MPLCONFIGDIR": str(scratch / "mpl")}


def child_environment() -> dict[str, str]:
    env = dict(os.environ)
    env["PYTHONPATH"] = os.pathsep.join(p for p in sys.path if p)
    env.update(cache_dirs())
    env.setdefault("PYTHONIOENCODING", "utf-8")
    return env


def _forkserver():
    """The forkserver context, set up once; its server, when started, imports Starsim through epichat.sim.run_params."""
    global _context
    with _lock:
        if _context is None:
            for key, value in cache_dirs().items():      # read by the server when it starts, so set before it does
                os.environ.setdefault(key, value)
            context = mp.get_context("forkserver")
            context.set_forkserver_preload(["epichat.sim.run_params"])
            _context = context
    return _context


def warm() -> None:
    """Start the forkserver now, so the first run does not wait for Starsim's import."""
    if FORKS:
        from multiprocessing import forkserver
        _forkserver()
        with _plain_main():
            forkserver.ensure_running()


def _child(params: dict, output_path: str, conn, task: str = "run") -> None:
    try:
        from epichat.sim.run_params import child     # already imported in the forkserver, so this costs nothing
    except BaseException:
        conn.send(traceback.format_exc()[-STDERR_TAIL:])   # a child that cannot start says why instead of a bare exit code 1
        raise
    child(params, output_path, conn, task)


def _read(output_path: Path, elapsed) -> RunResult:
    if not output_path.exists():
        return RunResult(False, {}, {}, "Simulation finished but wrote no result file.", False, elapsed())
    with open(output_path, encoding="utf-8") as f:
        payload = json.load(f)
    return RunResult(True, payload.get("stats", {}), payload.get("series", {}), None, False, elapsed(), payload.get("replicates"),
                     payload.get("effective_params"), payload.get("script"))


def run_params(params: SimParamsV2, output_path: Path, timeout: float) -> RunResult:
    return _run_task(params.model_dump(mode="json"), output_path, timeout, "run")


def write_script(params: SimParamsV2, about: dict, output_path: Path, timeout: float) -> ScriptResult:
    """The run of these parameters as a Starsim script (epichat/sim/script.py), written in a child as a run is: the script
    reads Starsim, which this process never imports."""
    result = _run_task({"params": params.model_dump(mode="json"), "about": about}, output_path, timeout, "script")
    if result.ok and not result.script:
        return ScriptResult(False, "", "The script was not written.", False)
    return ScriptResult(result.ok, result.script or "", result.error, result.timed_out)


def _run_task(job: dict, output_path: Path, timeout: float, task: str) -> RunResult:
    output_path = Path(output_path)
    started = time.perf_counter()

    def elapsed() -> int:
        return int((time.perf_counter() - started) * 1000)

    try:
        return (_run_forked if FORKS else _run_subprocess)(job, output_path, timeout, elapsed, task)
    finally:
        output_path.unlink(missing_ok=True)


def _run_forked(job: dict, output_path: Path, timeout: float, elapsed, task: str = "run") -> RunResult:
    context = _forkserver()
    receive, send = context.Pipe(duplex=False)
    proc = context.Process(target=_child, args=(job, str(output_path), send, task), daemon=True)
    with _plain_main():
        proc.start()
    send.close()
    try:
        proc.join(timeout)
        if proc.is_alive():
            proc.kill()
            proc.join()
            return RunResult(False, {}, {}, f"Simulation timed out after {timeout:g} seconds.", True, elapsed())
        try:
            message = receive.recv() if receive.poll() else None
        except EOFError:                              # the child died before it could say why
            message = None
        if proc.exitcode != 0:
            tail = (message or "").strip()[-STDERR_TAIL:] or f"exit code {proc.exitcode}"
            return RunResult(False, {}, {}, tail, False, elapsed())
        return _read(output_path, elapsed)
    finally:
        receive.close()
        proc.close()


def _run_subprocess(job: dict, output_path: Path, timeout: float, elapsed, task: str = "run") -> RunResult:
    with tempfile.NamedTemporaryFile("w", prefix="epichat-params-", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(job, f)
        params_path = Path(f.name)

    try:
        completed = subprocess.run(
            [sys.executable, "-m", "epichat.sim.run_params", str(params_path), str(output_path)] + ([task] if task != "run" else []),
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=timeout, env=child_environment(),
        )
    except subprocess.TimeoutExpired:
        return RunResult(False, {}, {}, f"Simulation timed out after {timeout:g} seconds.", True, elapsed())
    finally:
        params_path.unlink(missing_ok=True)

    if completed.returncode != 0:
        tail = (completed.stderr or "").strip()[-STDERR_TAIL:] or f"exit code {completed.returncode}"
        return RunResult(False, {}, {}, tail, False, elapsed())
    return _read(output_path, elapsed)
