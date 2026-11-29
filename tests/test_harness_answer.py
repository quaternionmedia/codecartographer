"""`/harness/answers`: an answer to a held question, relayed once under a name.

The harness is stood in for at `urllib.request.urlopen`, below the client, so
each test runs the real route, the real service and the real `send`. The
window relays only for a request that stands on this machine, and only an
answer that names who gave it.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import io
import json
import urllib.error
import urllib.request

import pytest
from fastapi.testclient import TestClient

from codecarto.services import answer_service, coverage_service, qmcp_client

HERE = ("127.0.0.1", 50000)


class Harness:
    """Stands at `urlopen`: records each request and answers as told."""

    def __init__(self, status: int = 201, body: dict | None = None,
                 error: Exception | None = None):
        self.status, self.error = status, error
        self.body = body if body is not None else {
            "id": "res-1", "request_id": "ask-1", "response": "accept",
            "responded_by": "Pat Example", "created_at": "2026-01-01T00:00:00"}
        self.requests: list[urllib.request.Request] = []

    def __call__(self, request, timeout=None):
        self.requests.append(request)
        if self.error is not None:
            raise self.error
        if self.status >= 400:
            raise urllib.error.HTTPError(request.full_url, self.status, "refused", {},
                                         io.BytesIO(json.dumps(self.body).encode()))
        return _Answer(self.status, self.body)

    def sent(self) -> list[dict]:
        return [json.loads(r.data) for r in self.requests]


class _Answer:
    def __init__(self, status: int, body: dict):
        self.status, self._body = status, json.dumps(body).encode()

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None


def stand_in(monkeypatch, **told) -> Harness:
    made = Harness(**told)
    monkeypatch.setattr(urllib.request, "urlopen", made)
    monkeypatch.delenv("QMCP_URL", raising=False)
    return made


@pytest.fixture
def harness(monkeypatch):
    return stand_in(monkeypatch)


def window(client=HERE, base="http://127.0.0.1:2718") -> TestClient:
    from codecarto.main import app

    return TestClient(app, base_url=base, client=client)


def post(request_id="ask-1", response="accept", answered_by="Pat Example",
         headers=None, **where) -> dict:
    body = {"request_id": request_id, "response": response, "answered_by": answered_by}
    answer = window(**where).post("/harness/answers", json=body, headers=headers or {})
    assert answer.status_code == 200
    return answer.json()["results"]


# --- what is sent ---------------------------------------------------------------

def test_an_answer_is_relayed_once_with_the_name_it_was_given_under(harness):
    """Mutations: call `send` twice, and the second is the harness's refusal
    of an answered question; send the name under another key, and the
    harness records an answer nobody gave; strip the answer, and an option
    that carries a space is not the option."""
    results = post(request_id="  ask-1 ", response="accept ", answered_by="  Pat Example ")
    assert harness.sent() == [
        {"request_id": "ask-1", "response": "accept ", "responded_by": "Pat Example"}]
    (request,) = harness.requests
    assert request.get_method() == "POST"
    assert request.full_url == "http://127.0.0.1:3141/v1/human/responses"
    assert results == {"answered": True, "response": harness.body,
                       "where": "http://127.0.0.1:3141/v1/human/responses"}


@pytest.mark.parametrize("given, said", [
    ({"answered_by": ""}, "the name is blank"),
    ({"answered_by": "   "}, "the name is blank"),
    ({"response": "  "}, "there is no answer to send"),
    ({"request_id": " "}, "there is no question to answer"),
])
def test_an_answer_that_names_nobody_or_says_nothing_is_not_sent(harness, given, said):
    """Mutations, one per line: drop the name test, and the harness records an
    answer with no name, which it takes; fill the name in; drop the blank
    answer test; drop the blank id test."""
    results = post(**given)
    assert harness.requests == []
    assert results["refused"] is True and said in results["problem"]
    assert "answered" not in results


def test_a_body_with_no_name_is_an_answer_that_names_nobody(harness):
    """Mutation: default `answered_by` to a name in the route's model."""
    answer = window().post("/harness/answers", json={"request_id": "ask-1", "response": "accept"})
    results = answer.json()["results"]
    assert harness.requests == []
    assert results["refused"] is True and "the name is blank" in results["problem"]


# --- what comes back ------------------------------------------------------------

@pytest.mark.parametrize("status, detail, remedy", [
    (409, "Request has already been responded to", answer_service.AFTER[409]),
    (410, "Request has expired", answer_service.AFTER[410]),
    (400, "Response must be one of: ['accept', 'reject']", ""),
])
def test_the_harnesss_refusal_is_shown_in_its_own_words(monkeypatch, status, detail, remedy):
    """Mutations: report every failure as `unreachable`, and a question
    answered elsewhere tells the reader to start a harness that is running;
    say the terminal's command under every refusal, and a reader is sent to
    answer again what is answered."""
    stand_in(monkeypatch, status=status, body={"detail": detail})
    results = post()
    assert results["refused"] is True and "unreachable" not in results
    assert str(status) in results["problem"] and detail in results["problem"]
    assert results["remedy"] == remedy
    assert results["where"].endswith("/v1/human/responses")


def test_a_question_the_harness_does_not_hold_says_so(monkeypatch):
    """Mutation: leave the route's 404 to the client's default sentence, and
    the reader is told to index an archive."""
    stand_in(monkeypatch, status=404, body={"detail": "Request 'ask-9' not found"})
    results = post(request_id="ask-9")
    assert results["refused"] is True
    assert "ask-9" in results["problem"]
    assert results["remedy"] == answer_service.NO_SUCH


def test_a_harness_that_is_not_running_is_unreachable_and_asked_once(monkeypatch):
    """Mutations: report every failure as `refused`, and a harness that is
    down reads as one that said no; retry, and an answer the harness took and
    could not acknowledge is refused the second time."""
    made = stand_in(monkeypatch, error=urllib.error.URLError("refused"))
    results = post()
    assert results["unreachable"] is True and "refused" not in results
    assert qmcp_client.START_COMMAND in results["remedy"]
    assert len(made.requests) == 1


# --- who may answer -------------------------------------------------------------

@pytest.mark.parametrize("where, headers", [
    ({"client": ("192.168.1.31", 50000)}, {}),
    ({"base": "http://192.168.1.20:2718"}, {}),
    ({}, {"X-Forwarded-For": "203.0.113.9"}),
    ({}, {"Origin": "https://example.org"}),
])
def test_the_route_sends_nothing_for_a_request_that_does_not_stand(harness, where, headers):
    """Mutation: pass "" for `why` in the route, and a page on another site, or
    a device the window is shared to, answers a question held for a person."""
    results = post(headers=headers, **where)
    assert harness.requests == []
    assert results["refused"] is True and results["available"] is False
    assert "qmcp human respond" in results["remedy"]


def test_the_panel_is_told_whether_an_answer_is_taken(harness):
    """Mutation: answer `available` whatever `standing` said, and the controls
    are offered where their press is refused."""
    here = window().get("/harness/answers").json()["results"]
    assert here == {"available": True, "problem": "", "remedy": "", "where": "/harness/answers"}
    away = window(client=("192.168.1.31", 50000)).get("/harness/answers").json()["results"]
    assert away["available"] is False and "another machine" in away["problem"]
    assert "qmcp human respond" in away["remedy"]
    assert harness.requests == [], "asking whether sends nothing"


def test_the_coverage_table_names_the_write():
    """Mutation: leave the use out of `USES`, and the coverage reading says
    this window does not write a route it writes."""
    assert coverage_service.Use("POST", "/v1/human/responses", "POST", "/harness/answers",
                                "harness-panel") in coverage_service.USES
