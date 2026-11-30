"""Reaching the harness, and saying so plainly when it is not there.

**THIS IS THE SEAM.** `codecarto` does not import `qmcp` and cannot: they are
separate repositories with separate environments. It fetches a document over
HTTP and draws it. Everything this module knows about the harness is a URL and
the shape of a JSON payload.

**A HARNESS THAT IS NOT RUNNING IS THE ORDINARY CASE, NOT AN ERROR.** Somebody
opening this page has very often not started the harness yet -- it is a separate
process on a separate port. So a refused connection produces a `Reach` carrying
the reason and the command that fixes it, and the page renders that sentence.
A stack trace would be accurate and useless, and a blank graph would be worse
than either: it looks like an answer.

**THE FAILURES ARE KEPT APART.** Not running, running but too old to have the
route, running and refusing, and answering with something unreadable are four
different problems with four different fixes, and a single "could not load"
sends a reader to look in the wrong place.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any

# e, for the front end; pi for the harness. A memory aid, not a claim -- both
# are overridable and nothing depends on the digits.
DEFAULT_BASE = "http://127.0.0.1:3141"

TIMEOUT = 6.0
"""Seconds. Short on purpose: this sits in front of a page render, and a
front end that hangs is worse than one that says the harness is slow."""

START_COMMAND = "uv run qm dashboard --start harness"


def base_url() -> str:
    """Where the harness is, with the environment winning."""
    return (os.environ.get("QMCP_URL") or DEFAULT_BASE).rstrip("/")


@dataclass
class Reach:
    """What came back, or why nothing did."""

    ok: bool
    where: str
    document: dict[str, Any] = field(default_factory=dict)
    problem: str = ""
    remedy: str = ""
    """What the reader can actually do. Empty when there is nothing they
    could do, which is itself worth not pretending about."""

    status: int | None = None

    detail: Any = None
    """The far side's own `detail` for a refusal, as it gave it: a sentence, or
    a document naming each field it is about."""


def fetch(path: str, base: str | None = None,
          remedy_404: str | None = None) -> Reach:
    """One document from the harness -- or, given `base`, from any sibling.

    Never raises. A front end that threw on a missing harness would turn "not
    started yet" into a 500, and the page would report a fault in itself.

    `remedy_404` is what a caller asking a different server says about a route
    it does not have; the default sentence is the harness's, and would send a
    reader of the prose seam to re-index an archive that has nothing to do with
    it.
    """
    where = f"{base or base_url()}{path}"
    request = urllib.request.Request(where, headers={"Accept": "application/json"})
    return _answer(request, where, path, base, remedy_404)


def send(path: str, payload: dict[str, Any], base: str | None = None,
         remedy_404: str | None = None) -> Reach:
    """Post one JSON document to the harness, and return its answer.

    Never raises, as `fetch` never does, and tells the same failures apart. A
    refusal carries the harness's own words in `problem`, with its status. Sent
    once: nothing here retries, because a post the harness received and could
    not answer in time may have been recorded.
    """
    where = f"{base or base_url()}{path}"
    request = urllib.request.Request(
        where, data=json.dumps(payload).encode("utf-8"), method="POST",
        headers={"Accept": "application/json", "Content-Type": "application/json"})
    return _answer(request, where, path, base, remedy_404)


def _answer(request: urllib.request.Request, where: str, path: str,
            base: str | None, remedy_404: str | None) -> Reach:
    """One request's answer as a `Reach`, each failure kept apart."""
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
            body = answer.read()
            return Reach(True, where, json.loads(body), status=answer.status)
    except urllib.error.HTTPError as error:
        told = _told(error)
        detail = "" if told is None else str(told)
        if error.code == 404:
            return Reach(
                False, where, status=404,
                problem=(f"the harness is running and has no {path}. "
                         f"{detail}" if detail else
                         f"the harness is running but does not serve {path}"),
                remedy=(remedy_404 if remedy_404 is not None else
                        "this build of the harness predates the topology "
                        "routes, or the archive it needs has not been indexed"))
        return Reach(False, where, status=error.code,
                     problem=f"the harness refused: {error.code} {detail}",
                     remedy="", detail=told)
    except urllib.error.URLError as error:
        return Reach(
            False, where,
            problem=f"nothing is answering at {base or base_url()}",
            remedy=f"start it with `{START_COMMAND}`",
            status=None)
    except (TimeoutError, OSError) as error:
        return Reach(False, where,
                     problem=f"the harness did not answer within {TIMEOUT:g}s",
                     remedy="", status=None)
    except json.JSONDecodeError:
        return Reach(False, where,
                     problem="the harness answered with something that is not "
                             "JSON",
                     remedy="", status=None)


def _told(error: urllib.error.HTTPError) -> Any:
    """The harness's own explanation, which is better than any this can write."""
    try:
        return json.loads(error.read()).get("detail")
    except Exception:                              # noqa: BLE001
        return None


def topologies(base: str | None = None) -> Reach:
    """Every topology the harness knows, with the encoding."""
    return fetch("/v1/topology", base)


def shape(kind: str, level: int = 2, base: str | None = None) -> Reach:
    """One topology, at a resolution."""
    return fetch(f"/v1/topology/shape/{kind}?level={level}", base)


def relations(subject: str, base: str | None = None) -> Reach:
    """What the archive says one project is related to.

    Loopback-only at the harness, so this is a 404 from anywhere else -- which
    is the harness's decision and not this side's to route around.
    """
    return fetch(f"/v1/topology/relations/{subject}", base)


LOOPBACK_ONLY = ("the harness serves this route only on a loopback bind, or "
                 "this build of the harness does not have it")


def invocations(limit: int, base: str | None = None) -> Reach:
    """The tool runs the harness recorded, newest first, at most `limit`."""
    return fetch(f"/v1/invocations?limit={limit}", base,
                 remedy_404="this build of the harness does not list its runs")


def queue(limit: int, base: str | None = None) -> Reach:
    """The questions the harness holds for a person, at most `limit`."""
    return fetch(f"/v1/human/requests?limit={limit}", base,
                 remedy_404="this build of the harness does not list its queue")


def waiting(limit: int, base: str | None = None) -> Reach:
    """The questions the harness itself lists as waiting, oldest first, at most `limit`.

    The harness leaves a question past its expiry out of this list and leaves
    the status it stored for it alone, so the status of a row in the whole
    list goes on saying `pending`. This list, and not that status, says which
    questions a person can still answer.
    """
    return fetch(f"/v1/human/requests?status=pending&oldest_first=true&limit={limit}", base,
                 remedy_404="this build of the harness does not list its queue")


LAPSED = "expired"
"""The status given here to a question the harness stores as pending and does
not list as waiting. It is the harness's own word for a question past its
expiry, which is what it calls one when asked for it alone."""


def as_listed(asks: list[dict[str, Any]], listed: Reach) -> list[dict[str, Any]]:
    """The questions, each with the status the harness's list of waiting ones gives it.

    A row whose stored status is `pending` and which that list does not hold
    is returned with `LAPSED` for its status; every other row is returned as
    it was. When the list of waiting ones was not read, every row is returned
    as it was.

    What this cannot do: tell a question past its expiry from one created
    between the two reads, which the list of waiting ones, read first, does
    not hold either. The next reading holds it.
    """
    if not listed.ok:
        return asks
    found = listed.document.get("requests") if isinstance(listed.document, dict) else None
    held = {str(row.get("id")) for row in found or [] if isinstance(row, dict)}
    return [{**row, "status": LAPSED} if row.get("status") == "pending" and str(row.get("id")) not in held
            else row for row in asks]


def instructions(limit: int, base: str | None = None) -> Reach:
    """The instructions the harness recorded, newest first, at most `limit`."""
    return fetch(f"/v1/instructions?limit={limit}", base,
                 remedy_404=LOOPBACK_ONLY)


def health(base: str | None = None) -> Reach:
    """The harness's health answer, which says which server it is."""
    return fetch("/health", base,
                 remedy_404="what answers there serves no health route")


def question(request_id: str, base: str | None = None) -> Reach:
    """One question with its answer, if it has one.

    The harness's list of questions carries no answer, so an answer is read
    one question at a time.
    """
    return fetch(f"/v1/human/requests/{urllib.parse.quote(request_id, safe='')}",
                 base, remedy_404="the harness holds no such question")
