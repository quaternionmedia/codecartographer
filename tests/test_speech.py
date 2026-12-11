"""`/estate/voice` and the speech seam: joe, found or not, and the window it serves.

joe is stood in for by a server on a port the system gives, so every test here
runs the real route, the real service and the real requests it makes. What joe
serves is the two things this window asks of it: `/api/health`, and the page at
`/joe/voice/`.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from codecarto.services import estate_service, qmcp_client, speech_service

JOE = {"status": "ok", "allowed": {"media": True, "microphone": True, "library": False}}
HERE = ("127.0.0.1", 50000)


@pytest.fixture()
def joe(monkeypatch):
    """A server in joe's place, as `JOE_URL` names it: `health` is what it
    answers about itself, `page` the status its Voice window is served with."""
    made = []

    def stand(health=JOE, page: int = 200):
        asked = []

        class Answers(BaseHTTPRequestHandler):
            def do_GET(self):
                asked.append(self.path)
                if self.path == "/joe/voice/":
                    self._send(page, "text/html", b"<!DOCTYPE html><title>Voice</title>")
                elif self.path == "/api/health" and health is not None:
                    body = health if isinstance(health, bytes) else json.dumps(health).encode()
                    self._send(200, "application/json", body)
                else:
                    self._send(404, "application/json", b'{"detail": "Not Found"}')

            def _send(self, status, kind, body):
                self.send_response(status)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Answers)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        made.append(server)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        monkeypatch.setenv("JOE_URL", base + "/")
        return base, asked

    yield stand
    for server in made:
        server.shutdown()
        server.server_close()


@pytest.fixture()
def nobody(monkeypatch):
    """joe's address, with nothing listening there."""
    with socket.socket() as held:
        held.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{held.getsockname()[1]}"
    monkeypatch.setenv("JOE_URL", base)
    return base


def _voice(base_url="http://127.0.0.1:2718", client=HERE, **headers):
    from codecarto.main import app

    answer = TestClient(app, base_url=base_url, client=client).get("/estate/voice", headers=headers)
    assert answer.status_code == 200
    return answer.json()["results"]


# --- where the window is ---------------------------------------------------------

def test_the_window_is_at_the_address_joe_answers_at(joe):
    """Mutations: leave the trailing slash on `JOE_URL` -- the address holds
    two; answer before the page is asked for -- joe is asked one thing."""
    base, asked = joe()
    assert _voice() == {"page": f"{base}/joe/voice/"}
    assert asked == ["/api/health", "/joe/voice/"]


def test_joe_is_looked_for_where_the_family_keeps_it_unless_told(monkeypatch):
    """Mutation: another default port."""
    monkeypatch.delenv("JOE_URL", raising=False)
    assert speech_service.base_url() == "http://127.0.0.1:1059"


# --- what there is to say when there is none -------------------------------------

def test_nothing_running_says_how_joe_is_started(nobody):
    """Mutation: pass the harness's remedy on -- it starts the harness."""
    results = _voice()
    assert results["unreachable"] is True and "page" not in results
    assert results["problem"] == f"nothing is answering at {nobody}"
    assert "--start speech" in results["remedy"]


@pytest.mark.parametrize("health", [{"status": "ok"}, ["joe"], {"allowed": "all"}, b"<html>", None])
def test_another_server_on_joes_port_is_not_joe(joe, health):
    """Mutations: take any 200 for joe; take a 404 for joe not running."""
    _, asked = joe(health=health)
    results = _voice()
    assert results["unreadable"] is True and "page" not in results
    assert "did not say it is joe" in results["problem"]
    assert "qm dashboard" in results["remedy"]
    assert "/joe/voice/" not in asked


@pytest.mark.parametrize("status, problem, remedy", [
    (404, "no Voice window", "update joe"), (503, "not built", "npm run build"), (500, "did not serve", "")])
def test_a_joe_that_does_not_serve_the_window_says_which_is_missing(joe, status, problem, remedy):
    """Mutation: frame whatever the page is served with."""
    base, _ = joe(page=status)
    results = _voice()
    assert results["unreadable"] is True and "page" not in results
    assert problem in results["problem"] and remedy in results["remedy"]
    assert results["where"] == f"{base}/joe/voice/"


def test_a_slow_joe_is_named_as_joe(monkeypatch):
    """Mutation: pass the client's own sentence on -- it names the harness."""
    monkeypatch.setattr(qmcp_client, "fetch", lambda path, base=None, remedy_404=None: qmcp_client.Reach(
        False, f"{base}{path}", problem="the harness did not answer within 6s"))
    results = _voice()
    assert results["unreachable"] is True
    assert results["problem"].startswith("joe did not answer") and "harness" not in results["problem"]
    assert results["remedy"]


@pytest.mark.parametrize("how", [
    {"base_url": "http://192.168.1.20:2718"},
    {"client": ("192.168.1.30", 50000)},
    {"x-forwarded-for": "192.168.1.30"},
])
def test_a_reader_elsewhere_is_told_where_the_window_is_shown(joe, how):
    """joe lets a page on its own machine show it, and no other: a frame on
    another would be empty. Mutation: pass no reason -- the address is given."""
    _, asked = joe()
    results = _voice(**how)
    assert results["unreadable"] is True and "page" not in results
    assert "only at the machine joe runs on" in results["problem"]
    assert results["remedy"] and asked == []


# --- the seam --------------------------------------------------------------------

def test_the_seam_says_what_joe_allows_and_which_panel_shows_it(joe):
    """Mutations: drop the panel -- the row says nothing draws it; list what
    joe has off among what it allows."""
    base, _ = joe()
    seam = estate_service.BY_NAME["speech"]
    assert seam.panel == "voice-panel" and seam.routes == ("/estate/voice",)
    found = seam.probe()
    assert found.ok and found.where == f"{base}/api/health"
    assert found.detail == "allowed: media, microphone"


def test_the_seam_is_down_when_joe_is(nobody):
    """Mutation: an `Identity` that is `ok` whatever was found."""
    found = estate_service.BY_NAME["speech"].probe()
    assert not found.ok
    assert nobody in found.problem and "--start speech" in found.remedy
