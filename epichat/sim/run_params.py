"""Subprocess entry point for the simulation service (spec 8.8):

    python -m epichat.sim.run_params <params.json> <out.json> [script]

The service forks child() from a server that has already imported Starsim, where it can (sim/runner.py), and runs this
command only where it cannot. The parent writes the parameters (v1 or v2) as JSON; this process imports
Starsim (the expensive part), validates and migrates them, runs every
replicate, and writes {"stats", "series"[, "replicates"]} to the output
path. Any failure is a traceback on stderr and a non-zero exit; the parent
keeps the stderr tail as the error.

With the task "script" the input is {"params", "about"} and the output {"script"}: the run as a Starsim script
(script.py), written here because it reads Starsim (a library disease's R0), which the service itself never imports."""
from __future__ import annotations

import json
import sys
import traceback

from epichat.params.migrate import coerce_params

from .replicates import run_replicates


def run(params) -> dict:
    return run_replicates(coerce_params(params))


def script(job: dict) -> dict:
    """job: {"params": the run's parameters, "about": what the script's header says of the run (script.starsim_script)}."""
    from .script import starsim_script
    return {"script": starsim_script(job["params"], about=job.get("about"))}


TASKS = {"run": run, "script": script}


def child(params: dict, output_path: str, conn, task: str = "run") -> None:
    """The forked child (sim/runner.py): do the task, write the result file, and send None, or the traceback on a failure."""
    try:
        payload = TASKS[task](params)
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(payload, f)
        conn.send(None)
    except BaseException:
        conn.send(traceback.format_exc()[-4000:])      # well under a pipe buffer, so the send never blocks the exit
        raise SystemExit(1)
    finally:
        conn.close()


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) not in (2, 3) or (len(argv) == 3 and argv[2] not in TASKS):
        print("usage: python -m epichat.sim.run_params <params.json> <out.json> [script]", file=sys.stderr)
        return 2
    with open(argv[0], encoding="utf-8") as f:
        job = json.load(f)
    payload = TASKS[argv[2] if len(argv) == 3 else "run"](job)
    with open(argv[1], "w", encoding="utf-8") as f:
        json.dump(payload, f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
