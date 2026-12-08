"""What the harness is running and asking, for the Harness panel.

- `/harness/data` -- the tool runs, the questions held for a person and the
  instructions, each cut to the rows a panel shows with the number held back,
  and a run state for each project those rows name.
- `/harness/interactions` -- the same rows and the answers to the questions,
  as one list ordered by time: what was done, the way in and the name each
  row carries, and which harness answered.
- `/harness/gjgf` -- those interactions as `GraphData`, the graph format
  every other plot here produces, so the page draws them on the one canvas
  with the same layouts, palettes and menu.
- `/harness/machines` -- the machines the orchestrator's log names, where
  each stands by its newest line, and the lines newest first.
- `/harness/threads` -- the conversations the harness's archive lists, in its
  order, narrowed by a source and a text when given and cut to the rows a
  panel shows, with what the archive says of itself.
- `/harness/thread` -- one conversation's counts and its newest turns.
- `/harness/thread/gjgf` -- that conversation's turns as `GraphData`.
- `/harness/coverage` -- each route the harness's own document lists, with
  this window's route and panel that reads or writes it, or neither.
- `/harness/coverage/gjgf` -- those routes as `GraphData`, a route this
  window does not use drawn as a row that stops at it.
- `/harness/surfaces` -- each other surface of the estate with the harness's
  routes it calls, and whether this window uses each.
- `/harness/surfaces/gjgf` -- those surfaces and routes as `GraphData`, a
  route a surface calls and this window does not drawn as a row that stops.

- `/harness/queue` -- the questions the harness holds for a person, counted
  by what became of each, with a mark that changes when the list does.
- `/harness/queue/gjgf` -- those questions as `GraphData`: a row for each,
  from its project to what became of it.

- `/harness/change` -- what the pull request a question's address names is
  and changes, read from GitHub: its title and description, where it stands,
  and each file it changes with the symbols its patch names.

- `GET /harness/instructions` -- whether this window relays an instruction
  for the request asking, and where one is given when it does not.
- `POST /harness/instructions` -- one instruction a person typed, relayed to
  the harness, which records it and runs nothing.
- `GET /harness/answers` -- whether this window relays an answer to a held
  question for the request asking.
- `POST /harness/answers` -- one answer a person gave to a question the
  harness holds, relayed to the harness with the name it was given under.

Each answers in `generate_return`'s envelope with status 200. A harness that
is not answering is a `results` carrying `unreachable`, a `problem`, a
`remedy` and a `where`, as every estate route reports an absent seam. An
instruction that was not recorded is a `results` carrying `refused` with the
same three.

An answer that was not taken is a `results` carrying `refused` likewise.

The two `POST` routes each send one document and keep none. Every other route
reads.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from codecarto.models.plot_data import PlotOptions
from codecarto.services import (answer_service, change_service, coverage_service, estate_service,
                                harness_service,
                                surface_service,
                                instruct_service, interaction_graph, interaction_service,
                                presence_service,
                                queue_service, thread_service, tool_service)
from codecarto.util.utilities import generate_return

HarnessRouter = APIRouter()


class Instruction(BaseModel):
    """What a person typed: the instruction, and the project when stated."""

    text: str
    project: str | None = None


class Answer(BaseModel):
    """A person's answer: the question's id, the answer, and who gave it."""

    request_id: str
    response: str
    answered_by: str = ""


def _standing(request: Request) -> str:
    """Why this request's write is not relayed, or "" when it is."""
    server = request.scope.get("server") or (None, None)
    client = request.client.host if request.client else None
    return instruct_service.standing(server[0], client, request.headers)


@HarnessRouter.get("/instructions")
def instruct_standing(request: Request) -> dict[str, Any]:
    """Whether an instruction typed here is relayed, for the panel's form."""
    return generate_return(
        results=instruct_service.availability(_standing(request)))


@HarnessRouter.post("/instructions")
def instruct(body: Instruction, request: Request) -> dict[str, Any]:
    """Relay one instruction to the harness, which records it and runs nothing.

    A plain `def`, so the post to the harness runs in the threadpool. The
    harness's row is returned as it gave it, and its refusal in its own words.
    """
    return generate_return(results=instruct_service.record(
        body.text, body.project, _standing(request)))


@HarnessRouter.get("/answers")
def answer_standing(request: Request) -> dict[str, Any]:
    """Whether an answer given here is relayed, for the panel's controls."""
    return generate_return(
        results=answer_service.availability(_standing(request)))


@HarnessRouter.post("/answers")
def answer(body: Answer, request: Request) -> dict[str, Any]:
    """Relay one answer to a held question to the harness, once.

    A plain `def`, so the post to the harness runs in the threadpool. The
    harness's row is returned as it gave it, and its refusal in its own words.
    """
    return generate_return(results=answer_service.give(
        body.request_id, body.response, body.answered_by, _standing(request)))


@HarnessRouter.get("/data")
async def harness_data() -> dict[str, Any]:
    """The harness's runs, queue and instructions, and the states they give.

    Read in the threadpool: the client blocks on HTTP for up to its timeout on
    each of three reads, and the event loop keeps serving meanwhile.
    """
    return generate_return(results=await run_in_threadpool(harness_service.read))


@HarnessRouter.get("/tools")
def harness_tools() -> dict[str, Any]:
    """The tools the harness offers and what each takes. Runs none of them.

    A plain `def`, so the read of the harness runs in the threadpool.
    """
    return generate_return(results=tool_service.read())


@HarnessRouter.get("/interactions")
async def harness_interactions() -> dict[str, Any]:
    """Who did what at the harness, through which way in, newest first.

    Read in the threadpool, as `/harness/data` is: the answers are one read
    of the harness each.
    """
    return generate_return(results=await run_in_threadpool(interaction_service.read))


@HarnessRouter.get("/gjgf")
def harness_gjgf(
    layout: str = Query(interaction_graph.LAYOUT),
    palette_id: str = Query("0"),
    detail: str = Query(interaction_graph.ALL, pattern="^(all|rows)$"),
) -> dict[str, Any]:
    """The harness's interactions as `GraphData`, in this project's envelope.

    `detail=rows` draws the reading alone, with each instruction's way in in
    its name and the rest on hovers, set closer and wrapped into blocks.

    A plain `def`, so the reads of the harness and the layout run in the
    threadpool. A layout nobody registered is `unreadable` with the
    registered ones named, as on every estate route.
    """
    rows = interaction_service.gather()
    if not rows.answering:
        return generate_return(results=rows.unreachable())
    options = PlotOptions(layout=layout, palette_id=palette_id, type="d3")
    made = interaction_graph.picture(rows, detail=detail, presence=presence_service.gather())
    try:
        graph = interaction_graph.as_gjgf(made, options, rows.health.where)
    except ValueError as error:
        return generate_return(results=estate_service.unknown_layout(
            error, f"/harness/gjgf?layout={layout}"))
    return generate_return(results={
        "graph": graph,
        "metadata": interaction_graph.metadata(rows, made, options),
    })


@HarnessRouter.get("/machines")
def harness_machines() -> dict[str, Any]:
    """The machines the orchestrator's log names, and its lines newest first.

    Reads a file on this machine and no server, so it answers when the
    harness does not. A plain `def`, so the read runs in the threadpool.
    """
    return generate_return(results=presence_service.read())


@HarnessRouter.get("/threads")
def harness_threads(source: str = Query(""), titled: str = Query("")) -> dict[str, Any]:
    """The conversations the harness's archive lists, in the archive's order.

    A plain `def`, so the read of the harness runs in the threadpool.
    """
    return generate_return(results=thread_service.read_list(source, titled))


@HarnessRouter.get("/thread")
def harness_thread(source: str = Query(""), id: str = Query("")) -> dict[str, Any]:
    """One conversation's counts and its newest turns, or why it was not read."""
    document = thread_service.read(source, id)
    if "turns" not in document:
        return generate_return(results=document)
    return generate_return(results=thread_service.summary(document))


@HarnessRouter.get("/thread/deltas")
def harness_thread_deltas(source: str = Query(""), id: str = Query("")) -> dict[str, Any]:
    """What the harness says one conversation settled, or why it was not read."""
    return generate_return(results=thread_service.read_settled(source, id))


@HarnessRouter.get("/thread/gjgf")
def harness_thread_gjgf(
    source: str = Query(""),
    id: str = Query(""),
    layout: str = Query(thread_service.LAYOUT),
    palette_id: str = Query("0"),
) -> dict[str, Any]:
    """One conversation's newest turns as `GraphData`, in this project's envelope.

    A layout nobody registered is `unreadable` with the registered ones
    named, as on every estate route.
    """
    document = thread_service.read(source, id)
    if "turns" not in document:
        return generate_return(results=document)
    options = PlotOptions(layout=layout, palette_id=palette_id, type="d3")
    made = thread_service.picture(document)
    try:
        graph = thread_service.as_gjgf(document, made, options)
    except ValueError as error:
        return generate_return(results=estate_service.unknown_layout(
            error, f"/harness/thread/gjgf?layout={layout}"))
    return generate_return(results={
        "graph": graph,
        "metadata": thread_service.metadata(document, made, options),
    })


@HarnessRouter.get("/coverage")
def harness_coverage() -> dict[str, Any]:
    """The harness's routes, each with what this window uses of it.

    A plain `def`, so the read of the harness runs in the threadpool.
    """
    return generate_return(results=coverage_service.read())


@HarnessRouter.get("/coverage/gjgf")
def harness_coverage_gjgf(
    layout: str = Query(coverage_service.LAYOUT),
    palette_id: str = Query("0"),
) -> dict[str, Any]:
    """The harness's routes against this window's as `GraphData`.

    A layout nobody registered is `unreadable` with the registered ones
    named, as on every estate route.
    """
    document = coverage_service.read()
    if "routes" not in document:
        return generate_return(results=document)
    options = PlotOptions(layout=layout, palette_id=palette_id, type="d3")
    made = coverage_service.picture(document)
    try:
        graph = coverage_service.as_gjgf(document, made, options)
    except ValueError as error:
        return generate_return(results=estate_service.unknown_layout(
            error, f"/harness/coverage/gjgf?layout={layout}"))
    return generate_return(results={
        "graph": graph,
        "metadata": coverage_service.metadata(document, options),
    })


@HarnessRouter.get("/surfaces")
def harness_surfaces() -> dict[str, Any]:
    """Each other surface with the harness's routes it calls, sorted.

    A plain `def`, so the read of the harness runs in the threadpool.
    """
    return generate_return(results=surface_service.read())


@HarnessRouter.get("/surfaces/gjgf")
def harness_surfaces_gjgf(
    layout: str = Query(surface_service.LAYOUT),
    palette_id: str = Query("0"),
) -> dict[str, Any]:
    """Each surface's calls of the harness against this window's as `GraphData`.

    A layout nobody registered is `unreadable` with the registered ones
    named, as on every estate route.
    """
    document = surface_service.read()
    if "surfaces" not in document:
        return generate_return(results=document)
    options = PlotOptions(layout=layout, palette_id=palette_id, type="d3")
    made = surface_service.picture(document)
    try:
        graph = surface_service.as_gjgf(document, made, options)
    except ValueError as error:
        return generate_return(results=estate_service.unknown_layout(
            error, f"/harness/surfaces/gjgf?layout={layout}"))
    return generate_return(results={
        "graph": graph,
        "metadata": surface_service.metadata(document, options),
    })


@HarnessRouter.get("/queue")
def harness_queue() -> dict[str, Any]:
    """The questions the harness holds, counted, with a mark of the list.

    A plain `def`, so the one read of the harness runs in the threadpool. No
    answer is read for it.
    """
    rows = queue_service.gather(answers=False)
    if not rows.reach.ok:
        return generate_return(results=rows.problem())
    return generate_return(results=queue_service.summary(rows))


@HarnessRouter.get("/queue/gjgf")
def harness_queue_gjgf(
    layout: str = Query(queue_service.LAYOUT),
    palette_id: str = Query("0"),
) -> dict[str, Any]:
    """Those questions as `GraphData`: a project, a question, what became of it.

    A layout nobody registered is `unreadable` with the registered ones
    named, as on every estate route.
    """
    rows = queue_service.gather()
    if not rows.reach.ok:
        return generate_return(results=rows.problem())
    options = PlotOptions(layout=layout, palette_id=palette_id, type="d3")
    made = queue_service.picture(rows)
    try:
        graph = queue_service.as_gjgf(rows, made, options)
    except ValueError as error:
        return generate_return(results=estate_service.unknown_layout(
            error, f"/harness/queue/gjgf?layout={layout}"))
    return generate_return(results={
        "graph": graph,
        "metadata": queue_service.metadata(rows, options),
    })


@HarnessRouter.get("/change")
def harness_change(address: str = Query("")) -> dict[str, Any]:
    """What the pull request a question's address names is and changes.

    A plain `def`, so the two reads of GitHub run in the threadpool. An address
    that is not a pull request, and a pull request GitHub would not give, are
    each `unreadable` with the reason.
    """
    return generate_return(results=change_service.read(address))
