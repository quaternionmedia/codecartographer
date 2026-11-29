"""`/harness/surfaces` and `/harness/surfaces/gjgf`: what each other surface calls of the harness.

The harness is stood in for at `qmcp_client.fetch`, as in `test_coverage.py`,
and the surfaces by a table of three invented for these tests, so every test
of a route here runs the real route, the real coverage reading and the real
service above those two. The last section holds `SURFACES`, the service's
declaration, to its own form and to the surfaces the pinned governance
dashboard names. Nothing here holds it against the other repositories'
sources.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from codecarto.services import coverage_service, qmcp_client, surface_service
from codecarto.services.qmcp_client import Reach
from codecarto.services.surface_service import Surface

BASE = "http://harness"
ROOT = Path(__file__).resolve().parents[1]

DOCUMENT = {"openapi": "3.1.0", "info": {"title": "A Harness", "version": "9"}, "paths": {
    "/health": {"get": {"summary": "Health"}},
    "/v1/threads": {"get": {"summary": "List Threads"}},
    "/v1/threads/{source}/{identifier}": {"get": {"summary": "Get Thread"}},
    "/v1/threads/import": {"post": {"summary": "Import Export"}},
    "/v1/human/requests": {"get": {"summary": "List Human Requests"}},
    "/v1/tongs": {"get": {"summary": "List Tongs"}},
}}

THREE = (
    Surface("terminal", "dossier", "the front end in a terminal", "abc1234", (
        ("GET", "/v1/threads"),
        ("GET", "/v1/threads/{}/{}"),
        ("POST", "/v1/threads/import"),
        ("GET", "/v1/tongs"),
        ("POST", "/v1/threads"),
    )),
    Surface("prose", "looksatwords", "reads conversations", "def5678", (
        ("GET", "/v1/threads"),
        ("GET", "/v1/tongs"),
    )),
    Surface("editor", "alfred", "a video editor", "0123abc"),
)


class Harness:
    """Answers the document of routes as told."""

    def __init__(self, down=False):
        self.down = down

    def __call__(self, path, base=None, remedy_404=None):
        where = BASE + path
        if self.down:
            return Reach(False, where, problem=f"nothing is answering at {BASE}",
                         remedy="start it with `uv run qm dashboard --start harness`")
        return Reach(True, where, DOCUMENT, status=200)


@pytest.fixture()
def estate(monkeypatch):
    def stand(down=False, surfaces=THREE) -> None:
        monkeypatch.setattr(qmcp_client, "fetch", Harness(down))
        monkeypatch.setattr(surface_service, "SURFACES", surfaces)
    return stand


def _get(route: str, **params) -> dict:
    from codecarto.main import app

    answer = TestClient(app).get(route, params=params)
    assert answer.status_code == 200
    return answer.json()["results"]


def _graph(**params) -> tuple[dict, list, dict]:
    results = _get("/harness/surfaces/gjgf", **params)
    return results["graph"]["nodes"], results["graph"]["edges"], results["metadata"]


def _named(results: dict) -> dict[str, dict]:
    return {surface["name"]: surface for surface in results["surfaces"]}


# --- the reading ------------------------------------------------------------------

def test_each_route_a_surface_calls_is_sorted_by_whether_this_window_uses_it(estate):
    """Mutations: match a call by the harness's names for its parameters --
    one conversation's route reads as not listed; sort a call by its path
    alone -- a write the harness does not list takes the read's kind; count
    a route the harness does not list as left -- it is this window's to
    take on."""
    estate()
    results = _get("/harness/surfaces")
    terminal = _named(results)["terminal"]
    assert [(route["method"], route["path"], route["kind"]) for route in terminal["routes"]] == [
        ("GET", "/v1/threads", "read"),
        ("GET", "/v1/threads/{source}/{identifier}", "read"),
        ("POST", "/v1/threads/import", "unwritten"),
        ("GET", "/v1/tongs", "unread"),
        ("POST", "/v1/threads", "unlisted"),
    ]
    assert terminal["counts"] == {"calls": 5, "shown": 2, "left": 2, "unlisted": 1}
    assert terminal["routes"][0]["uses"] == [
        {"method": "GET", "route": "/harness/threads", "panel": "threads-panel", "label": "Threads"}]
    assert terminal["routes"][3]["summary"] == "List Tongs"
    assert (terminal["repository"], terminal["read_at"]) == ("dossier", "abc1234")
    assert results["where"] == BASE + coverage_service.DOCUMENT


def test_a_surface_that_calls_nothing_is_listed_and_counted_apart(estate):
    """Mutations: leave a surface that calls nothing out -- the estate reads
    as two surfaces; count every surface as calling."""
    estate()
    results = _get("/harness/surfaces")
    assert list(_named(results)) == ["terminal", "prose", "editor"]
    assert _named(results)["editor"]["routes"] == []
    assert _named(results)["editor"]["counts"] == {"calls": 0, "shown": 0, "left": 0, "unlisted": 0}
    assert results["counts"] == {"surfaces": 3, "calling": 2, "left": 2, "unlisted": 1}


def test_a_route_this_window_does_not_use_is_listed_once_with_each_surface_that_calls_it(estate):
    """Mutations: list a route once for each surface -- the count of what is
    left is too high; keep the first surface alone; list a route this window
    uses among them."""
    estate()
    results = _get("/harness/surfaces")
    assert [(route["method"], route["path"], route["surfaces"]) for route in results["left"]] == [
        ("POST", "/v1/threads/import", ["terminal"]),
        ("GET", "/v1/tongs", ["terminal", "prose"]),
    ]
    assert results["left"][1]["kind"] == "unread" and results["left"][1]["summary"] == "List Tongs"


def test_the_caveat_counts_what_is_left_and_says_nothing_of_none(estate):
    """Mutations: leave the count out; say `0 route(s)` of an estate this
    window covers; leave the unlisted routes out of the sentence."""
    estate()
    caveat = _get("/harness/surfaces")["caveat"]
    assert "Called by another surface and not used by this window: 2 route(s)" in caveat
    assert "not listed by this harness: 1" in caveat
    assert "not held against them" in caveat
    estate(surfaces=(Surface("prose", "looksatwords", "reads", "def5678", (("GET", "/v1/threads"),)),))
    caveat = _get("/harness/surfaces")["caveat"]
    assert "not used by this window:" not in caveat and "not listed by this harness" not in caveat


def test_a_harness_that_is_not_answering_is_a_problem_and_not_surfaces_that_call_nothing(estate):
    """Mutation: answer the surfaces with no routes sorted for a harness
    that is down -- every surface reads as covered."""
    estate(down=True)
    for route in ("/harness/surfaces", "/harness/surfaces/gjgf"):
        results = _get(route)
        assert results["unreachable"] is True
        assert "surfaces" not in results and "graph" not in results
        assert results["where"] == BASE + coverage_service.DOCUMENT


# --- the picture ------------------------------------------------------------------

def test_a_route_a_surface_calls_and_this_window_does_not_is_a_row_that_stops(estate):
    """Mutations: join such a route to a window route -- the row runs on;
    draw the edge to it solid; leave the circle off its name."""
    estate()
    nodes, edges, _ = _graph()
    for hole, kind in (("route:terminal:GET /v1/tongs", "unread"),
                       ("route:terminal:POST /v1/threads/import", "unwritten")):
        assert nodes[hole]["metadata"]["kind"] == kind
        assert nodes[hole]["label"].startswith(coverage_service.HOLE)
        assert nodes[hole]["metadata"]["type"] == "Unknown"
        assert not [edge for edge in edges if edge["source"] == hole]
        into = [edge for edge in edges if edge["target"] == hole]
        assert [edge["metadata"]["style"] for edge in into] == ["dashed"]
    assert "does not read it" in nodes["route:terminal:GET /v1/tongs"]["metadata"]["hover"]


def test_a_route_this_window_uses_too_runs_on_to_the_window_route_and_the_panel(estate):
    """Mutations: say a write is read -- the edge from a surface to a post
    says `reads`; draw a route once for every surface -- two surfaces' rows
    share a node and the second surface has no row of its own."""
    estate()
    nodes, edges, _ = _graph()
    found = {(edge["source"], edge["target"], edge["metadata"]["kind"]) for edge in edges}
    assert ("surface:terminal", "route:terminal:GET /v1/threads", "reads") in found
    assert ("surface:prose", "route:prose:GET /v1/threads", "reads") in found
    assert ("surface:terminal", "route:terminal:POST /v1/threads/import", "writes") in found
    assert ("route:terminal:GET /v1/threads", "window:GET /harness/threads", "read by") in found
    assert ("route:prose:GET /v1/threads", "window:GET /harness/threads", "read by") in found
    assert ("window:GET /harness/threads", "panel:threads-panel", "shown in") in found
    assert nodes["route:terminal:GET /v1/threads"]["label"] == "GET threads"
    assert nodes["surface:terminal"]["label"] == "terminal"
    assert "dossier abc1234" in nodes["surface:terminal"]["metadata"]["hover"]
    assert "calls 5 of the harness's routes" in nodes["surface:terminal"]["metadata"]["hover"]
    assert len([name for name in nodes if name.startswith("window:GET /harness/threads")]) == 1


def test_a_route_a_surface_calls_and_the_harness_does_not_list_is_drawn_as_not_listed(estate):
    """Mutation: draw it as a route this window does not use -- its name
    opens with the circle and it reads as work for this window."""
    estate()
    nodes, edges, _ = _graph()
    unlisted = nodes["route:terminal:POST /v1/threads"]
    assert unlisted["metadata"]["kind"] == "unlisted"
    assert not unlisted["label"].startswith(coverage_service.HOLE)
    assert "this harness does not list it" in unlisted["metadata"]["hover"]
    into = [edge for edge in edges if edge["target"] == "route:terminal:POST /v1/threads"]
    assert [edge["metadata"]["style"] for edge in into] == ["dashed"]


def test_a_surface_that_calls_nothing_stands_alone_and_says_so(estate):
    """Mutations: leave it off the canvas -- the estate reads as two
    surfaces; name it as the surfaces that call the harness are named."""
    estate()
    nodes, edges, _ = _graph()
    editor = nodes["surface:editor"]
    assert editor["label"] == coverage_service.HOLE + "editor"
    assert editor["metadata"]["kind"] == "apart" and editor["metadata"]["type"] == "Unknown"
    assert "calls none of the harness's routes" in editor["metadata"]["hover"]
    assert not [edge for edge in edges if "surface:editor" in (edge["source"], edge["target"])]


def test_the_rows_read_left_to_right_and_a_surface_apart_stands_under_them(estate):
    """Mutations: put a route in the surface's column; put a surface that
    calls nothing among the rows."""
    estate()
    nodes, _, _ = _graph()
    at = {name: (node["metadata"]["x"], node["metadata"]["y"]) for name, node in nodes.items()}
    assert (at["surface:terminal"][0] < at["route:terminal:GET /v1/threads"][0]
            < at["window:GET /harness/threads"][0] < at["panel:threads-panel"][0])
    assert at["route:terminal:GET /v1/tongs"][0] == at["route:terminal:GET /v1/threads"][0]
    assert at["surface:editor"][0] == at["surface:terminal"][0]
    assert at["surface:editor"][1] > max(y for name, (_, y) in at.items() if name.startswith("route:"))


def test_the_graph_says_what_it_is_and_what_cannot_be_read_from_it(estate):
    """Mutations: leave the counts off the metadata; call the graph
    coverage -- the caveat of the other drawing is shown under it."""
    estate()
    _, _, metadata = _graph()
    assert metadata["kind"] == "surfaces" and metadata["names"] is True
    assert metadata["counts"] == {"surfaces": 3, "calling": 2, "left": 2, "unlisted": 1}
    assert metadata["source"] == BASE + coverage_service.DOCUMENT
    assert "not that it shows what the surface shows of the answer" in metadata["caveat"]


def test_an_unknown_layout_is_a_sentence_naming_the_registered_ones(estate):
    """Mutation: let the `ValueError` through -- the route answers 500."""
    estate()
    results = _get("/harness/surfaces/gjgf", layout="Nonsense")
    assert results.get("unreadable") is True
    assert "kamada_kawai_layout" in results["remedy"]
    assert "graph" not in results


# --- the declaration --------------------------------------------------------------

def test_every_call_the_declaration_names_is_a_route_as_the_harness_is_matched():
    """Mutations: name a parameter in a call -- it matches no route and
    reads as not listed; name a call twice for one surface -- it is counted
    twice; name a method the harness's document cannot hold."""
    for surface in surface_service.SURFACES:
        assert len(set(surface.calls)) == len(surface.calls), surface.name
        for method, path in surface.calls:
            assert method in coverage_service.METHODS, (surface.name, method)
            assert path == coverage_service.template(path), (surface.name, path)
            assert path.startswith("/"), (surface.name, path)
    names = [surface.name for surface in surface_service.SURFACES]
    assert len(set(names)) == len(names)


def test_every_surface_is_read_at_a_commit_of_a_repository():
    """Mutation: leave a surface's commit out -- the table says what a
    repository calls and not which of its sources say so."""
    for surface in surface_service.SURFACES:
        assert re.fullmatch(r"[0-9a-f]{7,40}", surface.read_at), surface.name
        assert surface.repository and surface.role, surface.name


def test_every_surface_the_pinned_dashboard_names_beside_this_window_is_declared():
    """Holds `SURFACES` to the surfaces `governance/qm/ci/dashboard.py`
    names at the pinned commit, each under its repository. A surface the
    declaration names and the pinned dashboard does not is not held.

    Mutations: take a surface the dashboard names out; name one under
    another repository."""
    page = ROOT / "governance/qm/ci/dashboard.py"
    if not page.exists():
        pytest.skip("the governance submodule is not checked out")
    named = dict(re.findall(r'name="([a-z]+)",\s+repo="([a-z-]+)"',
                            page.read_text(encoding="utf-8")))
    assert {"harness", "web"} <= set(named), "the dashboard's surfaces are not read"
    declared = {surface.name: surface.repository for surface in surface_service.SURFACES}
    for name, repository in named.items():
        if name not in ("harness", "web"):
            assert declared.get(name) == repository, name
