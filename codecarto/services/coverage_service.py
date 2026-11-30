"""What the harness serves, against what this window reads and writes of it.

`read` asks the harness for the document it publishes of its own routes and
sets each route beside `USES`, the table of the routes this window's backend
reads or writes and the panel that shows each. `picture` turns that into
nodes and edges and hands them to the serializer every other graph here goes
through.

    group     --serves-->      route       a route the harness serves
    route     --read by-->     window      a route of this window that reads it
    route     --written by-->  window      a route of this window that writes it
    window    --shown in-->    panel       the panel that shows or sends it

A row reads left to right: the group a route stands in, the route, this
window's route that uses it, the panel. A route this window neither reads nor
writes is a row that stops at the route: nothing stands to its right, and
its name opens with `HOLE`. A route `USES` names and the harness does not
list is drawn with its window route and panel, as `unserved`.

Each node says which column it stands in, and `reading_order.place` lays the
rows out from those, set close and wrapped into blocks.

What this cannot do: tell that a route is read well, or that a panel shows
all of what a route answers, because `USES` says only that a route is used;
see a route the harness serves and leaves out of its own document; or see
what the harness does that no route serves. `USES` is a declaration:
`tests/test_coverage.py` holds it against the paths this backend's sources
name, the routes this application serves and the panels the window registers.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from typing import Any

from codecarto.services import qmcp_client
from codecarto.services.reading_order import (ANSWERER, INSTRUCTION_COLUMN, QUESTION_COLUMN,
                                              WHO)

DOCUMENT = "/openapi.json"

NO_ROUTE = ("this build of the harness publishes no document of its routes; "
            "update the harness")

LAYOUT = "Reading Order"

LABEL = 30
"""Characters of a route in its name, the width `reading_order` leaves a dense graph."""

HOLE = "○ "
"""Opens the name of a route this window does not use."""

SERVER = "the server"
"""The group of a route outside the harness's versioned paths."""

METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
READS = ("GET",)


@dataclass(frozen=True)
class Use:
    """One route of the harness this window's backend reads or writes."""

    method: str
    path: str
    """The harness's route, with a parameter as `{}` whatever the harness calls it."""

    via_method: str
    via: str
    """This window's route that makes the read or the write."""

    panel: str
    """The id of the panel that shows it, as `panel_registry.ts` registers it."""


PANELS = {
    "estate-panel": "Estate",
    "topology-panel": "Topology",
    "harness-panel": "Harness",
    "interactions-panel": "Interactions",
    "threads-panel": "Threads",
    "designer-panel": "Designer",
    "compose-panel": "Compose",
}
"""The label of each panel `USES` names, as the `+` menu shows it."""

USES: tuple[Use, ...] = (
    Use("GET", "/health", "GET", "/harness/interactions", "interactions-panel"),
    Use("GET", "/v1/invocations", "GET", "/harness/data", "harness-panel"),
    Use("GET", "/v1/invocations", "GET", "/harness/interactions", "interactions-panel"),
    Use("GET", "/v1/human/requests", "GET", "/harness/data", "harness-panel"),
    Use("GET", "/v1/human/requests", "GET", "/harness/interactions", "interactions-panel"),
    Use("GET", "/v1/human/requests/{}", "GET", "/harness/interactions", "interactions-panel"),
    Use("GET", "/v1/human/requests", "GET", "/harness/queue", "harness-panel"),
    Use("GET", "/v1/human/requests", "GET", "/harness/queue/gjgf", "harness-panel"),
    Use("GET", "/v1/human/requests/{}", "GET", "/harness/queue/gjgf", "harness-panel"),
    Use("POST", "/v1/human/responses", "POST", "/harness/answers", "harness-panel"),
    Use("GET", "/v1/instructions", "GET", "/harness/data", "harness-panel"),
    Use("GET", "/v1/instructions", "GET", "/harness/interactions", "interactions-panel"),
    Use("POST", "/v1/instructions", "POST", "/harness/instructions", "harness-panel"),
    Use("GET", "/v1/tools", "GET", "/harness/tools", "harness-panel"),
    Use("GET", "/v1/topology", "GET", "/topology/available", "topology-panel"),
    Use("GET", "/v1/topology/shape/{}", "GET", "/topology/gjgf", "topology-panel"),
    Use("GET", "/v1/topology/relations/{}", "GET", "/topology/gjgf", "topology-panel"),
    Use("GET", "/v1/topology/encoding", "GET", "/estate/seams", "estate-panel"),
    Use("GET", "/v1/orchestration/plane", "GET", "/designer/data", "designer-panel"),
    Use("GET", "/v1/orchestration/runnable", "GET", "/designer/data", "designer-panel"),
    Use("GET", "/v1/topologies", "GET", "/designer/designs", "compose-panel"),
    Use("POST", "/v1/topologies", "POST", "/designer/designs", "compose-panel"),
    Use("GET", "/v1/topology-components", "GET", "/designer/designs", "compose-panel"),
    Use("GET", "/v1/topology/schema/{}", "GET", "/designer/schema/{kind}", "compose-panel"),
    Use("GET", "/v1/threads", "GET", "/harness/threads", "threads-panel"),
    Use("GET", "/v1/threads/{}/{}", "GET", "/harness/thread", "threads-panel"),
    Use("GET", "/v1/threads/{}/{}/deltas", "GET", "/harness/thread/deltas", "threads-panel"),
)

SERVES, READ_BY, WRITTEN_BY, SHOWN_IN = "serves", "read by", "written by", "shown in"
COLOURS = {SERVES: "#6db2ff", READ_BY: "#5ac8b0", WRITTEN_BY: "#e0c069", SHOWN_IN: "#b39ddb"}
HELD_STYLE, HOLE_STYLE = "solid", "dashed"
HOLE_COLOUR = "#8a8f98"

GROUP, READ, WRITTEN, UNREAD, UNWRITTEN, UNSERVED, WINDOW, PANEL = (
    "group", "read", "written", "unread", "unwritten", "unserved", "window", "panel")
KIND_TO_TYPE = {GROUP: "Input", READ: "Worker", WRITTEN: "Worker", UNREAD: "Unknown",
                UNWRITTEN: "Unknown", UNSERVED: "Output", WINDOW: "Gate", PANEL: "Store"}
HOLES = (UNREAD, UNWRITTEN)

SAYS = {
    READ: "this window reads it",
    WRITTEN: "this window writes it",
    UNREAD: "this window does not read it",
    UNWRITTEN: "this window does not write it",
    UNSERVED: "this window uses it and this harness does not list it",
}

CAVEAT = ("Read left to right: a group of the harness's routes, a route, this "
          "window's route that reads or writes it, the panel that shows it. A "
          "row that stops at a route, its name opening with a circle, is a "
          "route this window neither reads nor writes. The routes are the "
          "harness's own document of them; what this window uses is a table "
          "in its backend, which says that a route is used and not how much "
          "of its answer a panel shows")


def template(path: str) -> str:
    """A route with each parameter as `{}`, so two spellings of one route are equal."""
    return re.sub(r"\{[^}]*\}", "{}", path)


def group(path: str) -> str:
    """The group a route stands in: the first part of a versioned path, or the server."""
    parts = [part for part in path.split("/") if part]
    return parts[1] if len(parts) > 1 and parts[0] == "v1" else SERVER


def short(method: str, path: str) -> str:
    """A route's name on the canvas: its method and its path without the version."""
    shown = template(path).replace("{}", "{…}")
    if shown.startswith("/v1/"):
        shown = shown[len("/v1/"):]
    name = f"{method} {shown}"
    return name if len(name) <= LABEL else name[: LABEL - 1].rstrip() + "…"


def _problem(kind: str, problem: str, remedy: str, where: str) -> dict[str, Any]:
    return {kind: True, "problem": problem, "remedy": remedy, "where": where}


def _uses(method: str, path: str, uses: tuple[Use, ...]) -> list[dict[str, str]]:
    return [{"method": use.via_method, "route": use.via, "panel": use.panel,
             "label": PANELS.get(use.panel, use.panel)}
            for use in uses if use.method == method and use.path == template(path)]


def _kind(method: str, used: bool) -> str:
    if method in READS:
        return READ if used else UNREAD
    return WRITTEN if used else UNWRITTEN


def served(document: dict[str, Any]) -> list[tuple[str, str, str]]:
    """Each route the harness's document lists: its method, its path, what it calls it."""
    paths = document.get("paths")
    rows = []
    for path, methods in (paths.items() if isinstance(paths, dict) else ()):
        for method, said in (methods.items() if isinstance(methods, dict) else ()):
            if str(method).upper() in METHODS:
                summary = said.get("summary") if isinstance(said, dict) else ""
                rows.append((str(method).upper(), str(path), str(summary or "")))
    return sorted(rows, key=lambda row: (row[1], METHODS.index(row[0])))


def read(base: str | None = None, uses: tuple[Use, ...] = USES) -> dict[str, Any]:
    """The harness's routes, each with what this window uses of it, or the one problem."""
    reach = qmcp_client.fetch(DOCUMENT, base, remedy_404=NO_ROUTE)
    if not reach.ok:
        kind = ("unreachable" if reach.status is None and "not JSON" not in reach.problem
                else "unreadable")
        return _problem(kind, reach.problem, reach.remedy, reach.where)
    if not isinstance(reach.document.get("paths"), dict):
        return _problem("unreadable", "the harness's document of its routes lists no paths",
                        "update the harness", reach.where)
    info = reach.document.get("info")
    info = info if isinstance(info, dict) else {}
    routes = []
    listed = set()
    for method, path, summary in served(reach.document):
        listed.add((method, template(path)))
        used = _uses(method, path, uses)
        routes.append({"method": method, "path": path, "summary": summary,
                       "group": group(path), "kind": _kind(method, bool(used)),
                       "uses": used})
    unserved = []
    for method, path in dict.fromkeys((use.method, use.path) for use in uses):
        if (method, path) not in listed:
            unserved.append({"method": method, "path": path, "summary": "",
                             "group": group(path), "kind": UNSERVED,
                             "uses": _uses(method, path, uses)})
    counts = {kind: sum(1 for route in routes if route["kind"] == kind)
              for kind in (READ, WRITTEN, UNREAD, UNWRITTEN)}
    return {
        "where": reach.where,
        "title": info.get("title"),
        "version": info.get("version"),
        "routes": routes,
        "unserved": unserved,
        "counts": {**counts, "served": len(routes), UNSERVED: len(unserved)},
        "caveat": caveat(counts, len(unserved)),
    }


def caveat(counts: dict[str, int], unserved: int = 0) -> str:
    """The sentence a reader needs before believing the shape."""
    parts = [CAVEAT]
    holes = counts.get(UNREAD, 0) + counts.get(UNWRITTEN, 0)
    if holes:
        parts.append(f"Not used by this window: {counts.get(UNREAD, 0)} route(s) it could "
                     f"read and {counts.get(UNWRITTEN, 0)} it could write")
    if unserved:
        parts.append(f"Used by this window and not listed by this harness: {unserved}")
    return ". ".join(parts) + "."


@dataclass
class Picture:
    """Nodes and edges, before a graph library or a layout sees them."""

    nodes: dict[str, dict[str, Any]] = field(default_factory=dict)
    edges: dict[tuple[str, str], dict[str, Any]] = field(default_factory=dict)


def picture(document: dict[str, Any]) -> Picture:
    """What `read` returned as nodes and edges. Reads nothing and lays out nothing."""
    made = Picture()
    for route in [*document.get("routes", ()), *document.get("unserved", ())]:
        kind = route["kind"]
        hole = kind in HOLES
        name = f"{route['method']} {route['path']}"
        node = f"route:{route['method']} {template(route['path'])}"
        called = f" · {route['summary']}" if route.get("summary") else ""
        made.nodes[node] = {
            "label": (HOLE if hole else "") + short(route["method"], route["path"]),
            "kind": kind, "hover": f"{name}{called} — {SAYS[kind]}", "rank": 0,
            "label_at": "above", "column": INSTRUCTION_COLUMN}
        owner = f"group:{route['group']}"
        made.nodes.setdefault(owner, {
            "label": route["group"], "kind": GROUP, "hover": f"the harness's {route['group']} routes",
            "rank": 0, "label_at": "left", "column": WHO})
        made.edges[(owner, node)] = {
            "kind": SERVES, "hole": hole or kind == UNSERVED,
            "hover": (f"this harness does not list {name}" if kind == UNSERVED
                      else f"the harness serves {name}")}
        for use in route.get("uses", ()):
            via = f"window:{use['method']} {use['route']}"
            said = f"{use['method']} {use['route']}"
            made.nodes.setdefault(via, {
                "label": said, "kind": WINDOW, "hover": f"{said} — a route of this window",
                "rank": 0, "label_at": "above", "column": QUESTION_COLUMN})
            how = READ_BY if route["method"] in READS else WRITTEN_BY
            made.edges[(node, via)] = {"kind": how, "hole": False, "hover": f"{name} is {how} {said}"}
            panel = f"panel:{use['panel']}"
            made.nodes.setdefault(panel, {
                "label": use["label"], "kind": PANEL, "hover": f"the {use['label']} panel",
                "rank": 0, "label_at": "right", "column": ANSWERER})
            made.edges[(via, panel)] = {"kind": SHOWN_IN, "hole": False,
                                        "hover": f"{said} is shown in the {use['label']} panel"}
    return made


def as_graph(made: Picture, source: str = ""):
    """The picture as a `networkx` graph this project's serializer accepts.

    Imported inside the function so that reading the harness does not require
    a graph library, the choice `topology_service.as_graph` makes. A route
    this window does not use is the palette's `unknown`, and the edge to it is
    dashed.
    """
    import networkx as nx

    from codecarto.services import palette_service

    graph = nx.MultiDiGraph(kind="coverage", source=source, dense=True)
    for node_id, node in made.nodes.items():
        graph.add_node(node_id, **node, **palette_service.vocabulary(KIND_TO_TYPE[node["kind"]]),
                       click=f"<p>{html.escape(str(node['hover']))}</p>")
    for (source_id, target_id), edge in made.edges.items():
        graph.add_edge(source_id, target_id, key=edge["kind"], label=edge["kind"],
                       kind=edge["kind"],
                       color=HOLE_COLOUR if edge["hole"] else COLOURS[edge["kind"]],
                       style=HOLE_STYLE if edge["hole"] else HELD_STYLE,
                       hover=edge["hover"], title=edge["hover"])
    return graph


def metadata(document: dict[str, Any], options: Any = None) -> dict[str, Any]:
    """Graph-level facts the canvas and any other client both read."""
    return {
        "kind": "coverage",
        "source": document.get("where", ""),
        "layout": getattr(options, "layout", LAYOUT),
        "type": getattr(options, "type", None),
        "palette_id": getattr(options, "palette_id", "0"),
        # Every node's name is what this graph is for: the canvas draws them
        # without the reader turning names on.
        "names": True,
        "counts": document.get("counts", {}),
        "caveat": document.get("caveat", ""),
    }


def as_gjgf(document: dict[str, Any], made: Picture, options: Any = None) -> dict[str, Any]:
    """The picture in this project's graph format, laid out by its layouts."""
    from codecarto.models.plot_data import PlotOptions
    from codecarto.services.graph_serializer import GraphSerializer

    chosen = options or PlotOptions(layout=LAYOUT)
    return GraphSerializer.serialize_to_gjgf(as_graph(made, str(document.get("where", ""))), chosen)
