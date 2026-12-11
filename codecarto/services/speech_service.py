"""joe, the speech engine: whether it is there, and where its Voice window is.

joe serves a window a person talks to the harness in, alone on a page made to
be shown in a frame, and the Voice panel shows that page. This module finds
it: `identify` asks joe for the document that says it is joe, and
`voice_window` asks besides whether that joe serves the page.

The frame is the reader's browser asking joe, which listens on the machine it
runs on and lets only pages from that machine show it. So `voice_window` takes
why the request being served came from elsewhere, and says that in place of an
address that would show nothing.

What it cannot do: say that joe would hear anything. Whether joe's microphone
is allowed is joe's to say, and its window does.
"""

from __future__ import annotations

import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from codecarto.services import qmcp_client

DEFAULT_BASE = "http://127.0.0.1:1059"
START_COMMAND = "uv run qm dashboard --start speech"

HEALTH = "/api/health"
VOICE = "/joe/voice/"


def base_url() -> str:
    """Where joe is, with the environment winning."""
    return (os.environ.get("JOE_URL") or DEFAULT_BASE).rstrip("/")


@dataclass
class Found:
    """joe, or why it was not found."""

    ok: bool
    where: str
    detail: str = ""
    problem: str = ""
    remedy: str = ""
    answered: bool = False
    """Whether anything answered at the address."""


def identify(base: str | None = None) -> Found:
    """joe, identified by its health document, which lists what it is allowed.

    A 200 without that list is some other server on the port.
    """
    at = base or base_url()
    reach = qmcp_client.fetch(HEALTH, base=at)
    if reach.ok:
        document = reach.document
        allowed = document.get("allowed") if isinstance(document, dict) else None
        if isinstance(allowed, dict):
            on = [name for name, held in allowed.items() if held is True]
            return Found(True, reach.where, answered=True,
                         detail=f"allowed: {', '.join(on) or 'nothing'}")
    elif "nothing is answering" in reach.problem:
        return Found(False, reach.where, problem=reach.problem,
                     remedy=f"start it with `{START_COMMAND}`")
    elif reach.status is None and "not JSON" not in reach.problem:
        return Found(False, reach.where,
                     problem=f"joe did not answer within {qmcp_client.TIMEOUT:g}s",
                     remedy="ask again once it has finished what it is doing")
    return Found(False, reach.where, answered=True,
                 problem="something answered at joe's address and it did not say it is joe",
                 remedy=("check what is bound there -- `uv run qm dashboard` prints "
                         "the allocation and what holds each port"))


def _status(address: str) -> int | None:
    """The status a page is served with, or None when nothing answered."""
    try:
        with urllib.request.urlopen(address, timeout=qmcp_client.TIMEOUT) as answer:
            return answer.status
    except urllib.error.HTTPError as error:
        return error.code
    except OSError:
        return None


def voice_window(why: str = "", base: str | None = None) -> dict[str, Any]:
    """Where joe's Voice window is, or the one problem.

    `why` is why the request being served may not be shown it, or "": a frame
    is shown only to a person at this machine.
    """
    at = base or base_url()
    page = f"{at}{VOICE}"
    if why:
        return {"unreadable": True, "where": page,
                "problem": f"joe's Voice window is shown only at the machine joe runs on: {why}",
                "remedy": "open this window on that machine"}
    found = identify(at)
    if not found.ok:
        return {"unreadable" if found.answered else "unreachable": True, "where": found.where,
                "problem": found.problem, "remedy": found.remedy}
    status = _status(page)
    if status == 200:
        return {"page": page}
    absent = {
        404: ("this build of joe has no Voice window of its own", "update joe and start it again"),
        503: ("joe is running and its page is not built",
              "run `npm ci` and `npm run build` in joe's folder"),
    }
    problem, remedy = absent.get(status, ("joe is running and did not serve its Voice window", ""))
    return {"unreadable": True, "where": page, "problem": problem, "remedy": remedy}
