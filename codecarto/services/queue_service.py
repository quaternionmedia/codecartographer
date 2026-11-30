"""The questions the harness holds for a person, drawn by project and by what became of each.

`gather` reads the harness's list of waiting questions and its list of all of
them, once each, and then one answer for each answered question, up to
`ANSWERS_READ`. A question is waiting when the harness lists it as waiting:
the harness leaves one past its expiry out of that list while the status it
stored still says `pending`, and such a question is drawn as expired. `summary` is the list alone,
counted, with a `mark` that changes when a question is added, answered or
expires, so a caller can tell the list has moved without reading an answer.
`picture` turns the rows into nodes and edges for the serializer every other
graph here goes through.

    project  --asks-->  question  --waiting-->       waiting on a person
    project  --asks-->  question  --<the answer>-->  the answer given
    project  --asks-->  question  --expired-->       expired

A row reads left to right: the project a question is about, the question,
what became of it. Every question the list holds is one row. The rows of one
project are neighbours, and within a project the rows that ended one way are
neighbours.

A question's project is the one its context names in `project`. When the
context names none and gives an `address` that is a link to a place in a
repository, the project is that repository. A question that says neither
stands under `NO_PROJECT`.

An answered question's edge is coloured by where its answer stands among the
question's own options: the first, the second, or any other.

This module reads. It posts nothing to the harness, stores nothing and starts
no process.

What this cannot do: say who should answer, or that an answer was acted on.
It reads an answer one question at a time, so past `ANSWERS_READ` answered
questions the rest are drawn as answered with the answer not read, and
counted. It follows nothing: a caller asks again and compares the mark.
"""

from __future__ import annotations

import hashlib
import html
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

from codecarto.services import interaction_service, qmcp_client
from codecarto.services.coverage_service import HELD_STYLE, HOLE, HOLE_COLOUR, HOLE_STYLE, Picture
from codecarto.services.qmcp_client import Reach
from codecarto.services.reading_order import ANSWERER, QUESTION_COLUMN, WHO

LAYOUT = "Reading Order"

ASKED = 500
"""Questions asked of the harness, which is the most its route returns."""

ANSWERS_READ = 200
"""Answered questions whose answer is read, one read of the harness each."""

LABEL = 40
"""Characters of a question's name on the canvas."""

NO_PROJECT = "no project named"
NOT_READ = "answered, the answer not read"
WAITING_ON = "waiting on a person"

PROJECT, APART = "project", "apart"
WAITING, ANSWERED, EXPIRED, OTHER = "waiting", "answered", "expired", "other"
OUTCOME = "outcome"

# The harness's status for a question, as the kind it is drawn as.
KIND_OF = {"pending": WAITING, "responded": ANSWERED, "expired": EXPIRED}

KIND_TO_TYPE = {PROJECT: "Store", APART: "Unknown", WAITING: "Gate", ANSWERED: "Worker",
                EXPIRED: "Unknown", OTHER: "Unknown", OUTCOME: "Output"}

ASKS = "asks"
FIRST, SECOND, ANOTHER = "the first option", "the second option", "another option"
COLOURS = {ASKS: "#6db2ff", WAITING: "#e0c069", FIRST: "#5ac8b0", SECOND: "#e07a6b",
           ANOTHER: "#b39ddb"}

CAVEAT = ("Read left to right: the project a question is about, the question, "
          "what became of it. A question is under the project its context "
          "names, or the repository its address is in. An answer's colour is "
          "where it stands among the question's own options: the first, the "
          "second, any other. The drawing is of one reading of the harness and "
          "does not follow it")


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def repository(address: Any) -> tuple[str, str]:
    """The owner and repository a link names, or two empty strings.

    A link names a repository when its path opens with two parts: an owner
    and a repository, as a host of repositories writes them.
    """
    parts = urlsplit(_text(address))
    if parts.scheme not in ("http", "https") or not parts.netloc:
        return "", ""
    path = [part for part in parts.path.split("/") if part]
    return (path[0], path[1]) if len(path) >= 2 else ("", "")


def project_of(row: dict[str, Any]) -> str:
    """The project a question is about, or "" when it says none."""
    context = _dict(row.get("context"))
    return _text(context.get("project")) or repository(context.get("address"))[1]


def place_of(row: dict[str, Any]) -> str:
    """`<owner>/<repo>` for a question whose address is in a repository, or ""."""
    owner, repo = repository(_dict(row.get("context")).get("address"))
    return f"{owner}/{repo}" if owner and repo == project_of(row) else ""


def named(row: dict[str, Any]) -> str:
    """A question's name on the canvas: its prompt from after its project's name.

    The address the prompt ends with is left off, since the node carries it.
    A question with no prompt is named by its id.
    """
    prompt = " ".join(_text(row.get("prompt")).split())
    address = _text(_dict(row.get("context")).get("address"))
    if address and prompt.endswith(address):
        prompt = prompt[:-len(address)].rstrip(" .")
    project = project_of(row)
    at = prompt.find(project) if project else -1
    if at >= 0:
        prompt = prompt[at + len(project):].lstrip(" :,.-")
    prompt = prompt or _text(row.get("id"))
    return prompt if len(prompt) <= LABEL else prompt[:LABEL - 1].rstrip() + "…"


def kind_of(row: dict[str, Any]) -> str:
    return KIND_OF.get(_text(row.get("status")), OTHER)


def mark(asks: list[dict[str, Any]]) -> str:
    """The same for two lists that hold the same questions in the same states."""
    said = "\n".join(sorted(f"{_text(row.get('id'))}\t{_text(row.get('status'))}" for row in asks))
    return hashlib.sha256(said.encode("utf-8")).hexdigest()[:16]


@dataclass
class Rows:
    """The harness's questions as they were read, before a graph shapes them."""

    reach: Reach
    asks: list[dict[str, Any]] = field(default_factory=list)
    responses: dict[str, dict[str, Any]] = field(default_factory=dict)
    """Question id to its answer, for the answers that were read."""

    answers: dict[str, Any] = field(default_factory=dict)
    """How many answers were read, how many were not, and the limit."""

    @property
    def full(self) -> bool:
        """Whether the list came back as long as was asked for."""
        return len(self.asks) >= ASKED

    def problem(self) -> dict[str, Any]:
        """The one problem a route answers with when the list was not read."""
        key = "unreachable" if self.reach.status is None else "unreadable"
        return {key: True, "problem": self.reach.problem, "remedy": self.reach.remedy,
                "where": self.reach.where}


def gather(base: str | None = None, answers: bool = True) -> Rows:
    """Read the harness's questions, and the answers unless told not to.

    The harness's list of waiting questions is read first, and a question
    whose stored status is `pending` and which that list does not hold is
    kept as expired. Either read failing is the one problem.
    """
    listed = qmcp_client.waiting(ASKED, base)
    if not listed.ok:
        return Rows(reach=listed)
    reach = qmcp_client.queue(ASKED, base)
    rows = Rows(reach=reach)
    if not reach.ok:
        return rows
    found = _dict(reach.document).get("requests")
    rows.asks = qmcp_client.as_listed(
        [row for row in found or [] if isinstance(row, dict)], listed)
    if answers:
        rows.responses, rows.answers = interaction_service.answers(rows.asks, base, ANSWERS_READ)
    return rows


def counts(rows: Rows) -> dict[str, Any]:
    """The questions counted by what became of each, and the projects named."""
    kinds = [kind_of(row) for row in rows.asks]
    projects = {project_of(row) for row in rows.asks}
    return {
        "questions": len(rows.asks),
        WAITING: kinds.count(WAITING),
        ANSWERED: kinds.count(ANSWERED),
        EXPIRED: kinds.count(EXPIRED),
        OTHER: kinds.count(OTHER),
        "projects": len(projects - {""}),
        "unnamed": sum(1 for row in rows.asks if not project_of(row)),
    }


def summary(rows: Rows) -> dict[str, Any]:
    """The list counted, with its mark. No answer is needed for it."""
    return {"where": rows.reach.where, "counts": counts(rows), "mark": mark(rows.asks),
            "may_hold_more": rows.full}


def standing(answer: str, options: Any) -> str:
    """Where an answer stands among a question's options."""
    listed = [_text(option) for option in options] if isinstance(options, list) else []
    if listed[:1] == [answer]:
        return FIRST
    return SECOND if listed[1:2] == [answer] else ANOTHER


def _said(row: dict[str, Any], response: dict[str, Any] | None) -> str:
    """One question in a sentence: what it asks, and what became of it."""
    asked = " ".join(_text(row.get("prompt")).split()) or _text(row.get("id"))
    kind = kind_of(row)
    if kind == WAITING:
        end = f"waiting on a person until {_text(row.get('expires_at'))}"
    elif kind == ANSWERED and response is not None:
        by = _text(response.get("responded_by")) or "nobody named"
        end = f"answered {_text(response.get('response'))} by {by}"
    elif kind == ANSWERED:
        end = NOT_READ
    elif kind == EXPIRED:
        end = "expired with no answer"
    else:
        end = f"the harness calls it {_text(row.get('status')) or 'nothing'}"
    return f"{asked} — {end}"


def picture(rows: Rows) -> Picture:
    """The rows as nodes and edges. Reads nothing and lays out nothing."""
    made = Picture()
    held: dict[str, int] = {}
    for row in rows.asks:
        held[project_of(row)] = held.get(project_of(row), 0) + 1
    for row in rows.asks:
        project = project_of(row)
        owner = f"project:{project}"
        if owner not in made.nodes:
            made.nodes[owner] = {
                "label": project or HOLE + NO_PROJECT,
                "kind": PROJECT if project else APART,
                "hover": (f"{project} — {held[project]} question(s)" if project else
                          f"{held[project]} question(s) whose context names no project "
                          "and gives no address in a repository"),
                "rank": 0, "label_at": "left", "column": WHO}
        if place_of(row):
            made.nodes[owner].setdefault("address", place_of(row))

        kind = kind_of(row)
        response = rows.responses.get(_text(row.get("id")))
        node = f"question:{_text(row.get('id'))}"
        made.nodes[node] = {
            "label": named(row), "kind": kind, "hover": _said(row, response),
            "rank": 0, "label_at": "above", "column": QUESTION_COLUMN,
            "link": _text(_dict(row.get("context")).get("address"))}
        made.edges[(owner, node)] = {
            "kind": ASKS, "label": ASKS, "colour": COLOURS[ASKS], "style": HELD_STYLE,
            "hover": f"{project or NO_PROJECT} asks {named(row)}"}

        if kind == WAITING:
            end, label, colour, style = "outcome:waiting", WAITING, COLOURS[WAITING], HELD_STYLE
            name, hover = WAITING_ON, "questions no person has answered"
        elif kind == ANSWERED and response is not None:
            answer = _text(response.get("response"))
            end, label = f"outcome:answer:{answer}", answer
            colour, style = COLOURS[standing(answer, row.get("options"))], HELD_STYLE
            name, hover = answer, f"questions answered {answer}"
        elif kind == ANSWERED:
            end, label, colour, style = "outcome:unread", ANSWERED, HOLE_COLOUR, HOLE_STYLE
            name, hover = NOT_READ, "answered questions past the number of answers read"
        elif kind == EXPIRED:
            end, label, colour, style = "outcome:expired", EXPIRED, HOLE_COLOUR, HOLE_STYLE
            name, hover = EXPIRED, "questions that expired with no answer"
        else:
            status = _text(row.get("status")) or "no status"
            end, label, colour, style = f"outcome:status:{status}", status, HOLE_COLOUR, HOLE_STYLE
            name, hover = status, f"questions the harness calls {status}"
        made.nodes.setdefault(end, {
            "label": name, "kind": OUTCOME, "hover": hover,
            "rank": 0, "label_at": "right", "column": ANSWERER})
        made.edges[(node, end)] = {
            "kind": kind, "label": label, "colour": colour, "style": style,
            "hover": _said(row, response)}
    return made


def _click(node: dict[str, Any]) -> str:
    """What the canvas shows for a node that is pressed: its sentence, and its link."""
    said = f"<p>{html.escape(_text(node['hover']))}</p>"
    link = _text(node.get("link"))
    if not link:
        return said
    safe = html.escape(link, quote=True)
    return f'{said}<p><a href="{safe}" target="_blank" rel="noopener">{safe}</a></p>'


def as_graph(made: Picture, source: str = ""):
    """The picture as a `networkx` graph this project's serializer accepts.

    Imported inside the function, as every graph service here does. A project
    carries its `address` when a question gave one, which is what the window
    joins a run state to a box by.
    """
    import networkx as nx

    from codecarto.services import palette_service

    graph = nx.MultiDiGraph(kind="queue", source=source, dense=True)
    for node_id, node in made.nodes.items():
        shown = {key: value for key, value in node.items() if key != "link"}
        graph.add_node(node_id, **shown, **palette_service.vocabulary(KIND_TO_TYPE[node["kind"]]),
                       click=_click(node))
    for (source_id, target_id), edge in made.edges.items():
        graph.add_edge(source_id, target_id, key=edge["label"], label=edge["label"],
                       kind=edge["kind"], color=edge["colour"], style=edge["style"],
                       hover=edge["hover"], title=edge["hover"])
    return graph


def caveat(rows: Rows) -> str:
    """The sentence a reader needs before believing the shape."""
    parts = [CAVEAT]
    unread = int(rows.answers.get("unread") or 0)
    if unread:
        parts.append(f"Answered and drawn with the answer not read: {unread}")
    if rows.full:
        parts.append(f"The harness returned {ASKED} questions, the most it lists, "
                     "and may hold others")
    return ". ".join(parts) + "."


def metadata(rows: Rows, options: Any = None) -> dict[str, Any]:
    """Graph-level facts the canvas and any other client both read."""
    return {
        "kind": "queue",
        "source": rows.reach.where,
        "layout": getattr(options, "layout", LAYOUT),
        "type": getattr(options, "type", None),
        "palette_id": getattr(options, "palette_id", "0"),
        "names": True,
        "counts": counts(rows),
        "mark": mark(rows.asks),
        "answers": dict(rows.answers),
        "may_hold_more": rows.full,
        "caveat": caveat(rows),
    }


def as_gjgf(rows: Rows, made: Picture, options: Any = None) -> dict[str, Any]:
    """The picture in this project's graph format, laid out by its layouts."""
    from codecarto.models.plot_data import PlotOptions
    from codecarto.services.graph_serializer import GraphSerializer

    chosen = options or PlotOptions(layout=LAYOUT)
    return GraphSerializer.serialize_to_gjgf(as_graph(made, rows.reach.where), chosen)
