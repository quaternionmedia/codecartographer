"""What each other surface of the estate calls of the harness, against what this window shows.

`SURFACES` names each surface beside this window and the harness's routes its
sources call. `read` asks `coverage_service.read` for the harness's routes
with what this window uses of each, and sorts every route a surface calls by
whether this window reads or writes it too. `picture` turns that into nodes
and edges for the serializer every other graph here goes through.

    surface   --reads-->       route       a route of the harness the surface reads
    surface   --writes-->      route       a route of the harness the surface writes
    route     --read by-->     window      a route of this window that reads it
    route     --written by-->  window      a route of this window that writes it
    window    --shown in-->    panel       the panel that shows or sends it

A row reads left to right: the surface, the route it calls, this window's
route that uses the same route, the panel. A route a surface calls and this
window does not is a row that stops at the route, its name opening with
`coverage_service.HOLE`. A route stands once for each surface that calls it,
so each surface's rows are its own. A surface that calls none of the
harness's routes stands alone under the rows, its name opening the same way.

What this cannot do: follow the surfaces. `SURFACES` is a declaration read
from each repository's sources at the commit it names, and nothing here holds
it against them; a surface that publishes what it calls of the harness would
replace its row. It says that this window uses a route a surface calls, not
that it shows what the surface shows of the answer, and what a surface shows
that is not the harness's is not here.
"""

from __future__ import annotations

import html
from dataclasses import dataclass
from typing import Any

from codecarto.services import coverage_service
from codecarto.services.coverage_service import (HOLE, HOLES, HOLE_COLOUR, HOLE_STYLE,
                                                 HELD_STYLE, READ_BY, READS, SHOWN_IN,
                                                 WRITTEN_BY, Picture, short, template)
from codecarto.services.reading_order import (ANSWERER, INSTRUCTION_COLUMN, QUESTION_COLUMN,
                                              WHO)

LAYOUT = coverage_service.LAYOUT


@dataclass(frozen=True)
class Surface:
    """One surface of the estate beside this window."""

    name: str
    """What `qm dashboard` calls it."""

    repository: str
    role: str

    read_at: str
    """The commit of its repository whose sources `calls` was read from."""

    calls: tuple[tuple[str, str], ...] = ()
    """Each route of the harness its sources call: a method, and a path with a
    parameter as `{}`."""


SURFACES: tuple[Surface, ...] = (
    Surface("terminal", "dossier", "the front end in a terminal", "414be1c", (
        ("GET", "/v1/human/requests"),
        ("POST", "/v1/human/responses"),
        ("GET", "/v1/invocations"),
        ("GET", "/v1/threads"),
        ("GET", "/v1/threads/{}/{}"),
        ("GET", "/v1/threads/{}/{}/deltas"),
        ("POST", "/v1/threads/import"),
        ("POST", "/v1/threads/reindex"),
        ("GET", "/v1/tools"),
        ("POST", "/v1/tools/{}"),
        ("GET", "/v1/topology"),
        ("GET", "/v1/topology/relations/{}"),
        ("GET", "/v1/topology/shape/{}"),
    )),
    Surface("prose", "looksatwords", "reads the archive's conversations as topics", "01da481", (
        ("GET", "/v1/threads"),
        ("GET", "/v1/threads/{}/{}"),
        ("GET", "/v1/threads/{}/{}/deltas"),
    )),
    Surface("speech", "joe", "the speech engine, and a page that asks and answers aloud",
            "188a2cb", (
        ("GET", "/v1/human/requests"),
        ("POST", "/v1/human/requests/{}/voice"),
        ("GET", "/v1/human/voice"),
        ("GET", "/v1/instructions"),
        ("GET", "/v1/instructions/voice"),
        ("POST", "/v1/instructions/voice"),
    )),
    Surface("parts", "apothecary", "parts and the bench that makes them", "538daf7"),
    Surface("editor", "alfred", "a video editor in the browser", "7fff7ae"),
)

READS_IT, WRITES_IT = "reads", "writes"
COLOURS = {READS_IT: "#6db2ff", WRITES_IT: "#e0c069", **coverage_service.COLOURS}

SURFACE, APART, UNLISTED = "surface", "apart", "unlisted"
KIND_TO_TYPE = {**coverage_service.KIND_TO_TYPE, SURFACE: "Input", APART: "Unknown",
                UNLISTED: "Output"}

SAYS = {**coverage_service.SAYS,
        UNLISTED: "the surface calls it and this harness does not list it"}

CAVEAT = ("Read left to right: a surface of the estate, a route of the harness "
          "it calls, this window's route that uses the same route, the panel. A "
          "row that stops at a route, its name opening with a circle, is a route "
          "the surface calls and this window does not. A surface under the rows "
          "calls none of the harness's routes. What each surface calls is a "
          "table in this backend, read from that repository's sources at the "
          "commit the surface's hover names and not held against them. A row "
          "that runs on says this window uses the route, not that it shows what "
          "the surface shows of the answer")


def read(base: str | None = None,
         surfaces: tuple[Surface, ...] | None = None) -> dict[str, Any]:
    """Each surface with the harness's routes it calls sorted, or the one problem."""
    surfaces = SURFACES if surfaces is None else surfaces
    coverage = coverage_service.read(base)
    if "routes" not in coverage:
        return coverage
    listed = {(route["method"], template(route["path"])): route for route in coverage["routes"]}
    rows = []
    left: dict[tuple[str, str], dict[str, Any]] = {}
    for surface in surfaces:
        routes = []
        for method, path in surface.calls:
            route = listed.get((method, path))
            if route is None:
                routes.append({"method": method, "path": path, "summary": "",
                               "kind": UNLISTED, "uses": []})
                continue
            routes.append({key: route[key] for key in ("method", "path", "summary", "kind", "uses")})
            if route["kind"] in HOLES:
                left.setdefault((method, path), {
                    "method": method, "path": route["path"], "summary": route["summary"],
                    "kind": route["kind"], "surfaces": []})["surfaces"].append(surface.name)
        rows.append({
            "name": surface.name, "repository": surface.repository, "role": surface.role,
            "read_at": surface.read_at, "routes": routes,
            "counts": {"calls": len(routes),
                       "shown": sum(1 for route in routes if route["uses"]),
                       "left": sum(1 for route in routes if route["kind"] in HOLES),
                       UNLISTED: sum(1 for route in routes if route["kind"] == UNLISTED)},
        })
    counts = {
        "surfaces": len(rows),
        "calling": sum(1 for row in rows if row["routes"]),
        "left": len(left),
        UNLISTED: len({(route["method"], route["path"]) for row in rows
                       for route in row["routes"] if route["kind"] == UNLISTED}),
    }
    return {
        "where": coverage["where"],
        "title": coverage["title"],
        "version": coverage["version"],
        "surfaces": rows,
        "left": list(left.values()),
        "counts": counts,
        "caveat": caveat(counts),
    }


def caveat(counts: dict[str, int]) -> str:
    """The sentence a reader needs before believing the shape."""
    parts = [CAVEAT]
    if counts.get("left"):
        parts.append(f"Called by another surface and not used by this window: "
                     f"{counts['left']} route(s)")
    if counts.get(UNLISTED):
        parts.append(f"Called by a surface and not listed by this harness: {counts[UNLISTED]}")
    return ". ".join(parts) + "."


def picture(document: dict[str, Any]) -> Picture:
    """What `read` returned as nodes and edges. Reads nothing and lays out nothing."""
    made = Picture()
    for surface in document.get("surfaces", ()):
        owner = f"surface:{surface['name']}"
        said = (f"{surface['name']} — {surface['repository']}, {surface['role']}; "
                f"read at {surface['repository']} {surface['read_at']}")
        if not surface["routes"]:
            made.nodes[owner] = {
                "label": HOLE + surface["name"], "kind": APART,
                "hover": f"{said} — it calls none of the harness's routes",
                "rank": 0, "label_at": "left", "column": WHO}
            continue
        made.nodes[owner] = {
            "label": surface["name"], "kind": SURFACE,
            "hover": f"{said} — it calls {len(surface['routes'])} of the harness's routes",
            "rank": 0, "label_at": "left", "column": WHO}
        for route in surface["routes"]:
            kind = route["kind"]
            hole = kind in HOLES
            name = f"{route['method']} {route['path']}"
            node = f"route:{surface['name']}:{route['method']} {template(route['path'])}"
            called = f" · {route['summary']}" if route.get("summary") else ""
            made.nodes[node] = {
                "label": (HOLE if hole else "") + short(route["method"], route["path"]),
                "kind": kind, "hover": f"{name}{called} — {SAYS[kind]}", "rank": 0,
                "label_at": "above", "column": INSTRUCTION_COLUMN}
            how = READS_IT if route["method"] in READS else WRITES_IT
            made.edges[(owner, node)] = {
                "kind": how, "hole": hole or kind == UNLISTED,
                "hover": f"{surface['name']} {how} {name}"}
            for use in route.get("uses", ()):
                via = f"window:{use['method']} {use['route']}"
                shown = f"{use['method']} {use['route']}"
                made.nodes.setdefault(via, {
                    "label": shown, "kind": coverage_service.WINDOW,
                    "hover": f"{shown} — a route of this window",
                    "rank": 0, "label_at": "above", "column": QUESTION_COLUMN})
                by = READ_BY if route["method"] in READS else WRITTEN_BY
                made.edges[(node, via)] = {"kind": by, "hole": False,
                                           "hover": f"{name} is {by} {shown}"}
                panel = f"panel:{use['panel']}"
                made.nodes.setdefault(panel, {
                    "label": use["label"], "kind": coverage_service.PANEL,
                    "hover": f"the {use['label']} panel",
                    "rank": 0, "label_at": "right", "column": ANSWERER})
                made.edges[(via, panel)] = {
                    "kind": SHOWN_IN, "hole": False,
                    "hover": f"{shown} is shown in the {use['label']} panel"}
    return made


def as_graph(made: Picture, source: str = ""):
    """The picture as a `networkx` graph this project's serializer accepts.

    Imported inside the function, as `coverage_service.as_graph` does. A route
    this window does not use and a surface that calls no route are the
    palette's `unknown`, and the edge to such a route is dashed.
    """
    import networkx as nx

    from codecarto.services import palette_service

    graph = nx.MultiDiGraph(kind="surfaces", source=source, dense=True)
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
        "kind": "surfaces",
        "source": document.get("where", ""),
        "layout": getattr(options, "layout", LAYOUT),
        "type": getattr(options, "type", None),
        "palette_id": getattr(options, "palette_id", "0"),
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
