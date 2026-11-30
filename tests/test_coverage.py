"""`/harness/coverage` and `/harness/coverage/gjgf`: the harness's routes against this window's.

The harness is stood in for at `qmcp_client.fetch`, the one function that
reads it, so every test of a route here runs the real route and the real
service above that call. The last section holds `USES`, the service's
declaration, against this backend's sources, this application's routes and
the panels the window registers.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from codecarto.services import coverage_service, qmcp_client
from codecarto.services.coverage_service import Use
from codecarto.services.qmcp_client import Reach

BASE = "http://harness"
ROOT = Path(__file__).resolve().parents[1]


def _document(**paths) -> dict:
    listed = paths or {
        "/health": {"get": {"summary": "Health"}},
        "/v1/threads": {"get": {"summary": "List Threads"}},
        "/v1/threads/{source}/{identifier}": {"get": {"summary": "Get Thread"},
                                              "parameters": [{"name": "source"}]},
        "/v1/threads/import": {"post": {"summary": "Import Export"}},
        "/v1/human/requests": {"get": {"summary": "List Human Requests"},
                               "post": {"summary": "Create Human Request"}},
        "/v1/instructions": {"post": {"summary": "Record Instruction"}},
        "/v1/tongs": {"get": {"summary": "List Tongs"}},
    }
    return {"openapi": "3.1.0", "info": {"title": "A Harness", "version": "9"}, "paths": listed}


class Harness:
    """Answers the document of routes as told, and records what it was asked."""

    def __init__(self, document=None, down=False, status=None):
        self.document = _document() if document is None else document
        self.down, self.status = down, status
        self.asked: list[str] = []

    def __call__(self, path, base=None, remedy_404=None):
        self.asked.append(path)
        where = BASE + path
        if self.down:
            return Reach(False, where, problem=f"nothing is answering at {BASE}",
                         remedy="start it with `uv run qm dashboard --start harness`")
        if self.status == 404:
            return Reach(False, where, status=404,
                         problem=f"the harness is running but does not serve {path}",
                         remedy=remedy_404 or "")
        return Reach(True, where, self.document, status=200)


@pytest.fixture()
def harness(monkeypatch):
    def stand(**how) -> Harness:
        made = Harness(**how)
        monkeypatch.setattr(qmcp_client, "fetch", made)
        return made
    return stand


def _get(route: str, **params) -> dict:
    from codecarto.main import app

    answer = TestClient(app).get(route, params=params)
    assert answer.status_code == 200
    return answer.json()["results"]


def _graph(**params) -> tuple[dict, list, dict]:
    results = _get("/harness/coverage/gjgf", **params)
    return results["graph"]["nodes"], results["graph"]["edges"], results["metadata"]


def _kinds(results: dict) -> dict[str, str]:
    return {f"{route['method']} {route['path']}": route["kind"] for route in results["routes"]}


# --- the reading ------------------------------------------------------------------

def test_each_route_the_harness_lists_is_sorted_by_whether_this_window_uses_it(harness):
    """Mutations: match a route by the harness's names for its parameters --
    one conversation's route reads as unread; match a route by its path alone
    -- the post beside a read reads as written; count a path's every key as a
    method -- `parameters` is a route."""
    asked = harness()
    results = _get("/harness/coverage")
    assert asked.asked == [coverage_service.DOCUMENT]
    assert _kinds(results) == {
        "GET /health": "read",
        "GET /v1/human/requests": "read",
        "POST /v1/human/requests": "unwritten",
        "POST /v1/instructions": "written",
        "GET /v1/threads": "read",
        "POST /v1/threads/import": "unwritten",
        "GET /v1/threads/{source}/{identifier}": "read",
        "GET /v1/tongs": "unread",
    }
    assert results["counts"] == {"read": 4, "written": 1, "unread": 1, "unwritten": 2,
                                 "served": 8, "unserved": len(results["unserved"])}
    assert results["title"] == "A Harness" and results["version"] == "9"
    assert results["where"] == BASE + coverage_service.DOCUMENT


def test_a_route_this_window_uses_names_each_window_route_and_panel_that_uses_it(harness):
    """Mutations: keep the first use of a route -- the second panel that
    reads it is gone; name a panel by its id -- the label a reader knows is
    not there."""
    harness()
    by_name = {f"{route['method']} {route['path']}": route for route in _get("/harness/coverage")["routes"]}
    assert by_name["GET /v1/human/requests"]["uses"] == [
        {"method": "GET", "route": "/harness/data", "panel": "harness-panel", "label": "Harness"},
        {"method": "GET", "route": "/harness/interactions", "panel": "interactions-panel",
         "label": "Interactions"},
        {"method": "GET", "route": "/harness/queue", "panel": "harness-panel", "label": "Harness"},
        {"method": "GET", "route": "/harness/queue/gjgf", "panel": "harness-panel", "label": "Harness"}]
    assert by_name["GET /v1/tongs"]["uses"] == []
    assert by_name["GET /v1/tongs"]["summary"] == "List Tongs"
    assert by_name["GET /v1/tongs"]["group"] == "tongs"
    assert by_name["GET /health"]["group"] == coverage_service.SERVER


def test_a_route_this_window_uses_and_the_harness_does_not_list_is_named(harness):
    """Mutations: leave the unserved routes out -- a window ahead of its
    harness reads as whole; list a route once for each of its uses."""
    harness(document=_document(**{"/v1/tongs": {"get": {}}}))
    results = _get("/harness/coverage")
    unserved = {f"{route['method']} {route['path']}": route for route in results["unserved"]}
    assert len(unserved) == len(results["unserved"])
    assert unserved["GET /v1/threads/{}/{}"]["kind"] == "unserved"
    assert unserved["GET /v1/threads/{}/{}"]["uses"][0]["route"] == "/harness/thread"
    assert len(unserved["GET /v1/instructions"]["uses"]) == 2
    assert results["counts"]["unserved"] == len({(use.method, use.path) for use in coverage_service.USES})
    assert f"not listed by this harness: {results['counts']['unserved']}" in results["caveat"]


def test_the_caveat_counts_the_routes_not_used_and_says_nothing_of_none(harness):
    """Mutations: leave the count out -- a harness half shown reads as
    shown; say `0 route(s)` of a harness this window uses all of."""
    harness()
    assert ("Not used by this window: 1 route(s) it could read and 2 it could write"
            in _get("/harness/coverage")["caveat"])
    harness(document=_document(**{"/v1/threads": {"get": {}}}))
    assert "Not used by this window" not in _get("/harness/coverage")["caveat"]


def test_a_harness_that_is_not_answering_is_a_problem_and_not_an_empty_list(harness):
    """Mutations: answer an empty list of routes for a harness that is down
    -- it reads as a harness that serves nothing; say the harness's sentence
    about an archive for a missing document."""
    harness(down=True)
    for route in ("/harness/coverage", "/harness/coverage/gjgf"):
        results = _get(route)
        assert results["unreachable"] is True and "routes" not in results and "graph" not in results
        assert results["where"] == BASE + coverage_service.DOCUMENT
    harness(status=404)
    results = _get("/harness/coverage")
    assert results["unreadable"] is True and results["remedy"] == coverage_service.NO_ROUTE
    harness(document={"info": {}})
    results = _get("/harness/coverage")
    assert results["unreadable"] is True and "lists no paths" in results["problem"]


# --- the picture ------------------------------------------------------------------

def test_a_route_this_window_does_not_use_is_a_row_that_stops_at_the_route(harness):
    """Mutations: join a route this window does not use to a window route --
    the row runs on; draw the edge to it solid -- it reads as a route in
    use; leave the circle off its name."""
    harness()
    nodes, edges, _ = _graph()
    for hole, kind in (("route:GET /v1/tongs", "unread"), ("route:POST /v1/threads/import", "unwritten")):
        assert nodes[hole]["metadata"]["kind"] == kind
        assert nodes[hole]["label"].startswith(coverage_service.HOLE)
        assert nodes[hole]["metadata"]["type"] == "Unknown"
        assert not [edge for edge in edges if edge["source"] == hole]
        into = [edge for edge in edges if edge["target"] == hole]
        assert [edge["metadata"]["style"] for edge in into] == ["dashed"]
    assert "does not read it" in nodes["route:GET /v1/tongs"]["metadata"]["hover"]
    assert "does not write it" in nodes["route:POST /v1/threads/import"]["metadata"]["hover"]


def test_a_route_this_window_uses_runs_on_to_the_window_route_and_the_panel(harness):
    """Mutations: say a write is read -- the edge from a post says `read
    by`; draw one window route node for each use -- a window route that reads
    two of the harness's stands twice."""
    harness()
    nodes, edges, _ = _graph()
    found = {(edge["source"], edge["target"], edge["metadata"]["kind"]) for edge in edges}
    assert ("group:threads", "route:GET /v1/threads", "serves") in found
    assert ("route:GET /v1/threads", "window:GET /harness/threads", "read by") in found
    assert ("window:GET /harness/threads", "panel:threads-panel", "shown in") in found
    assert ("route:POST /v1/instructions", "window:POST /harness/instructions", "written by") in found
    assert ("route:GET /health", "window:GET /harness/interactions", "read by") in found
    assert ("route:GET /v1/human/requests", "window:GET /harness/interactions", "read by") in found
    assert nodes["route:GET /v1/threads"]["label"] == "GET threads"
    assert nodes["panel:threads-panel"]["label"] == "Threads"
    assert all(edge["metadata"]["style"] == "solid" for edge in edges
               if edge["source"].startswith(("route:", "window:")))
    assert {name for name in nodes if name.startswith("window:")} == {
        f"window:{use.via_method} {use.via}" for use in coverage_service.USES}


def test_the_rows_read_left_to_right_and_a_row_that_stops_has_nothing_to_its_right(harness):
    """Mutation: put a window route in the route's column -- the two stand in one column."""
    harness()
    nodes, _, _ = _graph()
    x = {name: node["metadata"]["x"] for name, node in nodes.items()}
    assert (x["group:threads"] < x["route:GET /v1/threads"] < x["window:GET /harness/threads"]
            < x["panel:threads-panel"])
    assert x["route:GET /v1/tongs"] == x["route:GET /v1/threads"]


def test_a_route_is_named_without_its_version_and_cut_to_a_length():
    """Mutations: keep `/v1/` in a name -- every name opens alike; leave a
    long name whole -- it runs under the next column's."""
    assert coverage_service.short("GET", "/v1/threads/{source}/{identifier}") == "GET threads/{…}/{…}"
    assert coverage_service.short("GET", "/health") == "GET /health"
    long = coverage_service.short("POST", "/v1/a-very-long-group/of-routes/{name}/and-more")
    assert len(long) == coverage_service.LABEL and long.endswith("…")
    assert coverage_service.group("/metrics/json") == coverage_service.SERVER


def test_an_unserved_route_is_drawn_with_its_window_route_and_panel(harness):
    """Mutation: draw only what the harness lists -- a route this window
    asks for and will not get is not on the canvas."""
    harness(document=_document(**{"/v1/tongs": {"get": {}}}))
    nodes, edges, _ = _graph()
    assert nodes["route:GET /v1/threads"]["metadata"]["kind"] == "unserved"
    found = {(edge["source"], edge["target"]) for edge in edges}
    assert ("route:GET /v1/threads", "window:GET /harness/threads") in found
    into = [edge for edge in edges if edge["target"] == "route:GET /v1/threads"]
    assert into[0]["metadata"]["style"] == "dashed"
    assert "does not list" in nodes["route:GET /v1/threads"]["metadata"]["hover"]


def test_the_graph_says_what_it_is_and_what_cannot_be_read_from_it(harness):
    """Mutations: leave the counts off the metadata; call the graph a thread
    -- the Threads panel takes the canvas for its own."""
    harness()
    _, _, metadata = _graph()
    assert metadata["kind"] == "coverage" and metadata["names"] is True
    assert metadata["counts"]["unread"] == 1 and metadata["counts"]["unwritten"] == 2
    assert metadata["source"] == BASE + coverage_service.DOCUMENT
    assert "not how much of its answer a panel shows" in metadata["caveat"]


def test_an_unknown_layout_is_a_sentence_naming_the_registered_ones(harness):
    """Mutation: let the `ValueError` through -- the route answers 500."""
    harness()
    results = _get("/harness/coverage/gjgf", layout="Nonsense")
    assert results.get("unreadable") is True
    assert "kamada_kawai_layout" in results["remedy"]
    assert "graph" not in results


# --- the declaration --------------------------------------------------------------

def _sources() -> dict[str, str]:
    return {str(page.relative_to(ROOT)): page.read_text(encoding="utf-8")
            for page in (ROOT / "codecarto").rglob("*.py")
            if page.name not in ("coverage_service.py", "surface_service.py")}


def _static(path: str) -> str:
    """A path up to its first parameter, which is as much as a source spells out."""
    return path.split("{")[0].rstrip("/")


def _named(sources: dict[str, str]) -> set[str]:
    found = set()
    for text in sources.values():
        found.update(match.rstrip("/") for match in re.findall(r"/v1/[a-z][a-z/_-]*", text))
    return found


def test_every_path_of_the_harness_this_backend_names_is_declared_and_no_other():
    """Holds `USES` against the sources. It reads a path up to its first
    parameter, so it cannot tell a list's route from one row's, and it
    cannot tell that a path a source names is asked for.

    Mutations: take a route out of `USES` -- a path the sources name is not
    declared; add a route no source names -- it is declared and not named."""
    named = _named(_sources())
    declared = {_static(use.path) for use in coverage_service.USES if use.path.startswith("/v1/")}
    assert named - declared == set(), "named in a source and not in USES"
    assert declared - named == set(), "in USES and named in no source"
    assert '"/health"' in _sources()[str(Path("codecarto/services/qmcp_client.py"))]


def test_the_scan_of_the_sources_finds_a_path_that_is_not_declared():
    """The scan above, seen to find what it is for.

    Mutation: match only a quoted path -- a path built into a longer string is missed."""
    assert _named({"a.py": 'fetch(f"/v1/tongs/{name}?x=1")', "b.py": "LIST = '/v1/threads/'"}) == {
        "/v1/tongs", "/v1/threads"}


def test_every_window_route_the_declaration_names_is_served_by_this_application():
    """Mutation: name a route this application does not serve, or under
    another method -- the canvas draws a row to a route that is not there."""
    from codecarto.main import app

    served = {(method, route.path) for route in app.routes
              for method in getattr(route, "methods", None) or ()}
    missing = {(use.via_method, use.via) for use in coverage_service.USES} - served
    assert missing == set()


def test_every_panel_the_declaration_names_is_registered_under_that_label():
    """Mutations: name a panel the window does not register; give a panel a
    label the `+` menu does not show."""
    registry = (ROOT / "web/src/layout/panel_registry.ts").read_text(encoding="utf-8")
    registered = dict(re.findall(r"id: '([a-z-]+)',\s+menuLabel: '([^']+)'", registry))
    assert registered, "the registry is not read"
    for use in coverage_service.USES:
        assert coverage_service.PANELS.get(use.panel) == registered.get(use.panel), use
    assert set(coverage_service.PANELS) == {use.panel for use in coverage_service.USES}


def test_a_use_is_matched_by_its_method_and_its_path_together():
    """Mutation: match by path alone -- a use of the read claims the write."""
    uses = (Use("GET", "/v1/things/{}", "GET", "/harness/things", "harness-panel"),)

    class Stub:
        def __call__(self, path, base=None, remedy_404=None):
            return Reach(True, BASE + path, {"paths": {"/v1/things/{thing_id}": {
                "get": {}, "put": {}}}}, status=200)

    original = qmcp_client.fetch
    qmcp_client.fetch = Stub()
    try:
        results = coverage_service.read(uses=uses)
    finally:
        qmcp_client.fetch = original
    assert _kinds(results) == {"GET /v1/things/{thing_id}": "read", "PUT /v1/things/{thing_id}": "unwritten"}
    assert results["unserved"] == []
