"""Relaying a person's answer to a question the harness holds for a person.

The harness holds a question until somebody answers it, and takes one answer:
the first. This module sends the question's id, the answer and the name of
whoever gave it to `POST /v1/human/responses`, once, and returns the harness's
row or its refusal in its own words. It keeps nothing and checks nothing the
harness checks: whether the answer is one of the question's options, whether
the question is answered already and whether it expired are the harness's to
say.

Three things are refused here with nothing sent, because the harness would
take each: a request that does not stand as `instruct_service.standing`
describes, an answer that is blank, and an answer that names nobody. The
harness records a response with no name; the window does not send one, and
never fills the name in.

What this cannot see: whether the name typed is the person at the keyboard.
"""

from __future__ import annotations

from typing import Any

from codecarto.services import qmcp_client

TERMINAL = "qmcp human respond <id> <option>"

ROUTE = "/harness/answers"

NO_SUCH = "the harness holds no such question"

AFTER = {
    409: "it is answered already, here or at another surface",
    410: "it expired; whoever asked may ask again",
}
"""What to make of a refusal the harness gives by status, where there is
something to make of it."""


def availability(why: str) -> dict[str, Any]:
    """Whether the window relays an answer for this request, as a document."""
    if not why:
        return {"available": True, "problem": "", "remedy": "", "where": ROUTE}
    return _refused(f"an answer is not taken here: {why}")


def _refused(problem: str, remedy: str = f"give it in a terminal: `{TERMINAL}`",
             where: str = ROUTE) -> dict[str, Any]:
    return {"available": False, "refused": True, "problem": problem,
            "remedy": remedy, "where": where}


def give(request_id: str, response: str, answered_by: str, why: str) -> dict[str, Any]:
    """Send one answer, and return the harness's row or why there is none.

    `why` is `instruct_service.standing`'s answer for the request being
    served. The answer is sent as typed, since an option is matched whole; the
    id and the name are sent without the space around them.
    """
    if why:
        return availability(why)
    asked = (request_id or "").strip()
    if not asked:
        return _refused("there is no question to answer: its id is blank",
                        remedy="answer from a question's row")
    if not (response or "").strip():
        return _refused("there is no answer to send: it is blank",
                        remedy="choose an option, or type the answer")
    named = (answered_by or "").strip()
    if not named:
        return _refused("an answer names who gave it, and the name is blank",
                        remedy="type the name the answer is given under")
    reach = qmcp_client.send(
        "/v1/human/responses",
        {"request_id": asked, "response": response, "responded_by": named},
        remedy_404=NO_SUCH)
    if reach.ok:
        return {"answered": True, "response": reach.document, "where": reach.where}
    if reach.status is None:
        return {"unreachable": True, "problem": reach.problem,
                "remedy": reach.remedy, "where": reach.where}
    return _refused(reach.problem, remedy=AFTER.get(reach.status, reach.remedy),
                    where=reach.where)
