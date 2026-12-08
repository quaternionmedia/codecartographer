"""`/harness/machines`, and the machines drawn in `/harness/gjgf`.

The orchestrator's log is a file each test writes under `tmp_path` and names
in `QM_ORCHESTRATOR_EVENTS`; `conftest.py` points every other test at a path
that holds none. The route tests stand the harness in at `qmcp_client.fetch`,
as `test_harness_graph.py` does.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from codecarto.services import interaction_graph, presence_service, qmcp_client
from tests.test_harness_graph import _harness, _rows


def _line(at: str, kind: str, machine: str | None, by: str = "watch", **detail) -> str:
    return json.dumps({"at": f"2026-01-01T00:{at}+00:00", "by": by, "kind": kind,
                       "machine": machine, "version": "0.0.1", "detail": detail})


LOG = [
    _line("00:01", "expected", "stage-left", "expect", port_here=5001),
    _line("00:02", "expected", "stage-right", "expect", port_here=5002),
    _line("00:03", "away", "stage-left", port_here=5001),
    _line("00:04", "arrived", "stage-left"),
    _line("00:05", "opened", "stage-left", "window", port=6001, port_here=5001),
    "not a line",
    _line("00:06", "not-ready", None, "report", row="listener"),
    _line("00:07", "arrived", "stage-right"),
    _line("00:08", "left", "stage-right"),
]


def _log(tmp_path, monkeypatch, lines=LOG):
    path = tmp_path / "events.jsonl"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    monkeypatch.setenv(presence_service.EVENTS_ENV, str(path))
    return path


def test_a_machine_stands_where_its_newest_line_leaves_it(tmp_path, monkeypatch):
    """Mutations: take where a machine stands from its first line that says
    -- stage-right, which arrived and left, is listed as here; let a line
    that says neither move it -- stage-left, opened in a window after it
    arrived, stands nowhere."""
    _log(tmp_path, monkeypatch)

    found = presence_service.read(base="http://127.0.0.1:3141")

    assert found["this"] is None
    assert [(m["name"], m["stands"], m["since"], m["port_here"], m["lines"])
            for m in found["machines"]] == [
        ("stage-left", "here", "2026-01-01T00:00:04+00:00", 5001, 4),
        ("stage-right", "away", "2026-01-01T00:00:08+00:00", 5002, 3)]
    # Newest first, and only the lines that name a machine.
    assert [(row["machine"], row["kind"]) for row in found["lines"]["rows"]][:3] == [
        ("stage-right", "left"), ("stage-right", "arrived"), ("stage-left", "opened")]
    assert found["lines"]["shown"] == 7
    assert found["log"]["found"] is True
    assert found["log"]["unread"] == 1


def test_a_window_opened_on_a_machine_lists_that_machine_alone(tmp_path, monkeypatch):
    """Mutation: do not narrow to the machine the window was opened on -- a
    window on stage-left's harness lists stage-right's lines beside its rows."""
    _log(tmp_path, monkeypatch)

    found = presence_service.read(base="http://127.0.0.1:5001")

    assert found["this"] == "stage-left"
    assert [m["name"] for m in found["machines"]] == ["stage-left"]
    assert {row["machine"] for row in found["lines"]["rows"]} == {"stage-left"}


def test_no_log_is_said_with_the_path_and_names_no_machine(tmp_path, monkeypatch):
    """Mutation: let the missing file raise -- the route is a 500 on every
    machine that orchestrates nothing."""
    monkeypatch.setenv(presence_service.EVENTS_ENV, str(tmp_path / "none.jsonl"))
    from codecarto.main import app

    answer = TestClient(app).get("/harness/machines")

    assert answer.status_code == 200
    found = answer.json()["results"]
    assert found["log"]["found"] is False
    assert found["log"]["where"].endswith("none.jsonl")
    assert found["log"]["remedy"]
    assert (found["machines"], found["lines"]["rows"]) == ([], [])


def test_a_machine_is_drawn_above_every_name_with_its_lines_oldest_first(tmp_path, monkeypatch):
    """Mutations: draw a machine that left with the kind of one that is here
    -- the two look alike on the canvas; give a line's edge the one grey
    whatever it says -- an arrival and a departure are one colour; number the
    lines newest first -- the newest stands at the top."""
    _log(tmp_path, monkeypatch)

    made = interaction_graph.picture(_rows(), detail=interaction_graph.ROWS,
                                     presence=presence_service.gather(base="http://harness"))

    kinds = {node_id: node["kind"] for node_id, node in made.nodes.items()}
    assert kinds["machine:stage-left"] == interaction_graph.MACHINE_HERE
    assert kinds["machine:stage-right"] == interaction_graph.MACHINE_AWAY
    assert [kinds[f"line:stage-left:{index}"] for index in range(4)] == [
        interaction_graph.LINE, interaction_graph.WENT, interaction_graph.CAME,
        interaction_graph.LINE]
    assert made.nodes["line:stage-left:0"]["label"].startswith("expected ")
    assert made.nodes["line:stage-left:3"]["label"].startswith("opened ")
    for node_id, node in made.nodes.items():
        assert node["rank"] == interaction_graph.MACHINE_RANK, node_id
        assert node["column"] == ("who" if node_id.startswith("machine:") else "instruction")

    graph = interaction_graph.as_graph(made)
    colours = {kind: data["color"] for _, _, kind, data in graph.edges(keys=True, data=True)}
    assert colours["arrived"] == interaction_graph.CAME_COLOUR
    assert colours["left"] == colours["away"] == interaction_graph.WENT_COLOUR
    assert colours["expected"] == colours["opened"] == interaction_graph.OTHER_COLOUR
    assert all(data["style"] == "solid" for _, _, data in graph.edges(data=True))


def test_only_the_newest_lines_of_a_machine_are_drawn_and_the_rest_counted(tmp_path, monkeypatch):
    """Mutation: draw the oldest `DRAWN` lines -- a machine that has come and
    gone many times is drawn by its oldest lines."""
    many = [_line(f"{index:02d}:00", "arrived" if index % 2 else "left", "stage-left")
            for index in range(presence_service.DRAWN + 3)]
    _log(tmp_path, monkeypatch, many)

    made = interaction_graph.picture(_rows(), presence=presence_service.gather())

    drawn = [node for node_id, node in made.nodes.items() if node_id.startswith("line:")]
    assert len(drawn) == presence_service.DRAWN
    assert drawn[-1]["at"] == f"2026-01-01T00:{presence_service.DRAWN + 2:02d}:00+00:00"
    assert made.not_drawn["lines"] == 3


def test_the_route_draws_the_machines_and_says_whose_they_are(tmp_path, monkeypatch):
    """Mutations: do not hand the log to the picture in the route -- the
    canvas holds no machine; keep the sentence that no node is a machine
    beside a machine."""
    _log(tmp_path, monkeypatch)
    monkeypatch.setattr(qmcp_client, "fetch", _harness())
    from codecarto.main import app

    found = TestClient(app).get("/harness/gjgf?detail=rows").json()["results"]

    nodes = found["graph"]["nodes"]
    assert {"machine:stage-left", "machine:stage-right", "line:stage-right:2"} <= set(nodes)
    for node_id in ("machine:stage-left", "line:stage-left:1"):
        held = nodes[node_id]["metadata"]
        assert isinstance(held["x"], float) and held["shape"] and held["color"], node_id
    # Above every name: no row of the harness stands higher than a machine's.
    lowest = max(node["metadata"]["y"] for node_id, node in nodes.items()
                 if node_id.startswith("line:"))
    assert all(node["metadata"]["y"] > lowest for node_id, node in nodes.items()
               if node_id.startswith(("instruction", "question")))
    assert [m["name"] for m in found["metadata"]["machines"]] == ["stage-left", "stage-right"]
    assert interaction_graph.MACHINES in found["metadata"]["caveat"]
    assert interaction_graph.NO_MACHINE not in found["metadata"]["caveat"]


def test_with_no_log_the_graph_is_the_harness_alone(monkeypatch):
    """Mutation: draw a machine from no line -- a harness nobody orchestrates
    gains a node."""
    monkeypatch.setattr(qmcp_client, "fetch", _harness())
    from codecarto.main import app

    found = TestClient(app).get("/harness/gjgf").json()["results"]

    assert not [node_id for node_id in found["graph"]["nodes"]
                if node_id.startswith(("machine:", "line:"))]
    assert found["metadata"]["machines"] == []
    assert found["metadata"]["caveat"] == interaction_graph.CAVEAT + "."
