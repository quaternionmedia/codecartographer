"""Which machines came and went, as the orchestrator's log says.

`qm orchestrator` in the corpus appends one line of JSON to a log for each
thing it does: a machine expected, a machine arriving, leaving or restarting,
a window opened on one. Each line carries `at`, `by`, `kind`, `machine`,
`detail` and the `version` of the requirements it was written under. This
module reads that file and returns the lines that name a machine, with where
each machine stands by its newest line.

The log is a file on the machine this window runs on: `EVENTS_ENV` names it,
and `DEFAULT_LOG` is where the orchestrator writes when nothing does. A log
that is not there is the ordinary case on a machine that orchestrates nothing,
and is returned as `found` false with the path looked at.

A window the orchestrator opened on one machine's harness reads that harness
through a port on this machine, and the log's `opened` line for it carries
that port as `detail.port_here`. `this_machine` reads the name from the newest
such line whose port is the one this window's harness address names. With a
name, only that machine's lines are returned; with none, every machine's.

This module reads. It writes nothing, starts nothing and asks no server;
`tests/test_boundaries.py` holds it to that.

What it cannot do: say a machine is reachable now. Where a machine stands is
its newest line, and a watch that is not running writes none. It reads the
last `READ` lines, so a machine whose every line is older is not listed. A
line that is not a JSON object with a kind is counted in `unread` and skipped.
"""

from __future__ import annotations

import json
import os
import urllib.parse
from pathlib import Path
from typing import Any

from codecarto.services import qmcp_client

EVENTS_ENV = "QM_ORCHESTRATOR_EVENTS"

DEFAULT_LOG = Path.home() / ".qm" / "orchestrator-events.jsonl"

READ = 2000
"""Lines read, from the end of the log."""

SHOWN = 30
"""Lines a panel is handed, newest first."""

DRAWN = 12
"""Lines drawn for one machine, the newest."""

HERE, AWAY, EXPECTED = "here", "away", "expected"

# Where a machine stands after a line of each kind. A kind that is not here
# leaves it where it stood: a window opened on a machine says nothing of it.
STANDS = {"arrived": HERE, "restarted": HERE, "here": HERE,
          "left": AWAY, "away": AWAY, "expected": EXPECTED}

WATCH_COMMAND = "uv run qm orchestrator --watch"

CAVEAT = ("each line is the orchestrator's, as its log holds it. Where a "
          "machine stands is its newest line, written by a watch while one "
          "runs: a machine listed as here was here at that line's time")


def log_path() -> Path:
    """The log this window reads, with the environment winning."""
    named = os.environ.get(EVENTS_ENV)
    return Path(named) if named else DEFAULT_LOG


def _line(text: str) -> dict[str, Any] | None:
    try:
        found = json.loads(text)
    except ValueError:
        return None
    if not isinstance(found, dict) or not isinstance(found.get("kind"), str):
        return None
    detail = found.get("detail")
    return {"at": found.get("at"), "kind": found["kind"], "by": found.get("by"),
            "machine": found.get("machine") if isinstance(found.get("machine"), str) else None,
            "version": found.get("version"),
            "detail": detail if isinstance(detail, dict) else {}}


def lines(path: Path) -> tuple[list[dict[str, Any]], int, str]:
    """The log's last `READ` lines oldest first, how many were skipped, and
    why the file was not read, or ''. Never raises."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        return [], 0, "no log is there"
    except OSError as why:
        return [], 0, f"the log is not read: {why}"
    found, unread = [], 0
    for raw in text.splitlines()[-READ:]:
        if not raw.strip():
            continue
        line = _line(raw)
        if line is None:
            unread += 1
        else:
            found.append(line)
    return found, unread, ""


def harness_port(base: str | None = None) -> int | None:
    """The port this window's harness address names, or None."""
    try:
        return urllib.parse.urlsplit(base or qmcp_client.base_url()).port
    except ValueError:
        return None


def this_machine(found: list[dict[str, Any]], port: int | None) -> str | None:
    """The machine whose harness this window reads, by the newest `opened`
    line that carries `port` as its port here, or None."""
    if port is None:
        return None
    for line in reversed(found):
        if (line["kind"] == "opened" and line["machine"]
                and line["detail"].get("port_here") == port):
            return line["machine"]
    return None


def machines(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each machine the lines name, by name, with where it stands."""
    held: dict[str, dict[str, Any]] = {}
    for line in found:
        name = line["machine"]
        if not name:
            continue
        machine = held.setdefault(name, {"name": name, "stands": None, "since": None,
                                         "port_here": None, "lines": 0, "last": None})
        machine["lines"] += 1
        machine["last"] = line["at"]
        if isinstance(line["detail"].get("port_here"), int):
            machine["port_here"] = line["detail"]["port_here"]
        stands = STANDS.get(line["kind"])
        if stands and stands != machine["stands"]:
            machine["stands"], machine["since"] = stands, line["at"]
    return sorted(held.values(), key=lambda machine: machine["name"])


def gather(base: str | None = None, path: Path | None = None) -> dict[str, Any]:
    """The log as read: its lines that name a machine, and which is this window's."""
    where = path or log_path()
    found, unread, problem = lines(where)
    named = [line for line in found if line["machine"]]
    this = this_machine(found, harness_port(base))
    if this:
        named = [line for line in named if line["machine"] == this]
    return {"where": str(where), "found": not problem, "problem": problem,
            "unread": unread, "this": this, "lines": named}


def read(base: str | None = None, path: Path | None = None) -> dict[str, Any]:
    """Everything a panel shows of the machines."""
    held = gather(base, path)
    newest = list(reversed(held["lines"]))
    page = newest[:SHOWN]
    return {
        "log": {"where": held["where"], "found": held["found"], "problem": held["problem"],
                "remedy": "" if held["found"] else f"`{WATCH_COMMAND}` writes one",
                "unread": held["unread"]},
        "this": held["this"],
        "machines": machines(held["lines"]),
        "lines": {"rows": page, "shown": len(page), "more": len(newest) - len(page)},
        "caveat": CAVEAT,
    }
