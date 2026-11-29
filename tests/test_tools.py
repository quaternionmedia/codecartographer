"""`/harness/tools`: the tools the harness offers, read for a panel.

The harness is stood in for at `qmcp_client.fetch`, the one function that
reads it, so every test here runs the real route and the real service above
that call.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from codecarto.services import coverage_service, qmcp_client, tool_service
from codecarto.services.qmcp_client import Reach

BASE = "http://harness"


def _tool(name: str, says: str = "", properties: dict | None = None, required: list | None = None) -> dict:
    schema: dict = {"type": "object", "properties": properties or {}}
    if required is not None:
        schema["required"] = required
    return {"name": name, "description": says or f"{name} does its one thing", "input_schema": schema}


def _tools() -> list[dict]:
    return [
        _tool("weigh", "Weigh a parcel.", {
            "parcel": {"type": "string", "description": "Which parcel,\n by its label"},
            "unit": {"type": ["string", "null"]},
            "tare": {"description": "What to take off"}}, ["parcel"]),
        _tool("count"),
        _tool("sort", properties={"by": {"type": "string"}}),
    ]


class Harness:
    """Answers the list as told, and records what it was asked."""

    def __init__(self, answer=None, down=False):
        self.answer = {"tools": _tools()} if answer is None else answer
        self.down = down
        self.asked: list[str] = []

    def __call__(self, path, base=None, remedy_404=None):
        self.asked.append(path)
        where = BASE + path
        if self.down:
            return Reach(False, where, problem=f"nothing is answering at {BASE}",
                         remedy="start it with `uv run qm dashboard --start harness`")
        if self.answer == 404:
            return Reach(False, where, status=404,
                         problem=f"the harness is running but does not serve {path}",
                         remedy=remedy_404 or "")
        return Reach(True, where, self.answer, status=200)


@pytest.fixture()
def harness(monkeypatch):
    def stand(**how) -> Harness:
        made = Harness(**how)
        monkeypatch.setattr(qmcp_client, "fetch", made)
        return made
    return stand


def _get() -> dict:
    from codecarto.main import app

    answer = TestClient(app).get("/harness/tools")
    assert answer.status_code == 200
    return answer.json()["results"]


def test_the_tools_are_listed_in_the_harnesss_order_from_its_own_route(harness):
    """Mutations: sort the tools by name -- `count` heads the list; ask another route."""
    stood = harness()
    results = _get()
    assert stood.asked == ["/v1/tools"]
    assert results["where"] == BASE + "/v1/tools"
    assert [tool["name"] for tool in results["tools"]] == ["weigh", "count", "sort"]
    assert results["count"] == 3 and results["more"] == 0
    assert results["tools"][0]["says"] == "Weigh a parcel." and results["tools"][0]["cut"] is False


def test_a_tool_takes_each_property_of_its_schema_with_its_type_and_whether_it_is_required(harness):
    """Mutations: say every property is required; say none is; name a type
    the schema does not state; keep a description's line breaks."""
    harness()
    takes = _get()["tools"][0]["takes"]
    assert takes == [
        {"name": "parcel", "type": "string", "required": True, "says": "Which parcel, by its label"},
        {"name": "unit", "type": "string or null", "required": False, "says": ""},
        {"name": "tare", "type": "", "required": False, "says": "What to take off"},
    ]


def test_a_tool_that_takes_nothing_and_a_schema_that_is_not_one_both_take_nothing(harness):
    """Mutation: read a schema's own keys as what the tool takes -- `type` is listed as a parameter."""
    tools = _tools() + [{"name": "bare"}, {"name": "odd", "input_schema": "none"},
                        {"name": "flat", "input_schema": {"properties": ["a"]}},
                        {"name": "loose", "input_schema": {"properties": {"x": "a word"}, "required": "x"}}]
    harness(answer={"tools": tools})
    by_name = {tool["name"]: tool for tool in _get()["tools"]}
    assert by_name["count"]["takes"] == []
    assert by_name["bare"]["takes"] == [] and by_name["odd"]["takes"] == [] and by_name["flat"]["takes"] == []
    assert by_name["loose"]["takes"] == [{"name": "x", "type": "", "required": False, "says": ""}]
    assert by_name["bare"]["says"] == ""


def test_a_long_list_is_cut_and_counted_and_a_long_description_is_cut_and_says_so(harness):
    """Mutations: send every tool; count the listed as all there are; cut a description without saying so."""
    many = [_tool(f"t-{index}") for index in range(tool_service.SHOWN + 4)]
    many[0]["description"] = "word " * 300
    harness(answer={"tools": many + ["not a tool"]})
    results = _get()
    assert len(results["tools"]) == tool_service.SHOWN
    assert results["count"] == tool_service.SHOWN + 4 and results["more"] == 4
    first = results["tools"][0]
    assert first["cut"] is True and len(first["says"]) <= tool_service.SAID and first["says"].endswith("…")


def test_a_harness_that_offers_no_tool_is_an_empty_list_and_not_a_problem(harness):
    """Mutation: answer a problem for an empty list -- offering nothing reads as the harness failing."""
    harness(answer={"tools": []})
    results = _get()
    assert results["tools"] == [] and results["count"] == 0
    assert "unreadable" not in results and "unreachable" not in results


@pytest.mark.parametrize("answer", [{"schema": 1}, {"tools": "none"}, ["a list"]])
def test_an_answer_with_no_list_of_tools_is_unreadable(harness, answer):
    """Mutation: read a missing list as none -- another document is a harness that offers nothing."""
    harness(answer=answer)
    results = _get()
    assert results.get("unreadable") is True and "no list of `tools`" in results["problem"]
    assert "tools" not in results


def test_a_harness_that_is_not_answering_is_unreachable_and_one_without_the_route_says_so(harness):
    """Mutations: answer an empty list when nothing answers; drop the remedy for a build with no such route."""
    harness(down=True)
    results = _get()
    assert results.get("unreachable") is True and "nothing is answering" in results["problem"]
    assert "tools" not in results
    harness(answer=404)
    results = _get()
    assert results.get("unreadable") is True and "serves no list of tools" in results["remedy"]


def test_the_window_declares_that_it_reads_the_list_of_tools_and_no_route_that_runs_one():
    """Mutations: leave the use out of `USES` -- the Coverage panel says this
    window does not read the route; declare the route that runs a tool."""
    assert coverage_service.Use("GET", "/v1/tools", "GET", "/harness/tools",
                                "harness-panel") in coverage_service.USES
    assert not [use for use in coverage_service.USES if use.path == "/v1/tools/{}"]
