"""`/harness/queue` and `/harness/queue/gjgf`: the held questions, by project and by what became of each.

The harness is stood in for at `qmcp_client.fetch`, so every test of a route
here runs the real route and the real service. The stand-in keeps each path it
was asked for, which is how a test holds that a question still waiting is
never read one at a time: the harness's route for one question stores an
expiry on a waiting one.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from codecarto.services import qmcp_client, queue_service, reading_order
from codecarto.services.qmcp_client import Reach

BASE = "http://harness"
OPTIONS = ["accept", "reject", "later"]


def ask(ident: str, status: str = "pending", context: dict | None = None,
        prompt: str = "", options: list | None = None) -> dict:
    return {"id": ident, "status": status, "prompt": prompt or f"Is {ident} yours?",
            "options": OPTIONS if options is None else options, "context": context or {},
            "request_type": "approval", "created_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-02T00:00:00Z"}


def at(repo: str, number: int, owner: str = "org") -> dict:
    return {"address": f"https://host.invalid/{owner}/{repo}/pull/{number}"}


FIVE = [
    ask("a-1", context=at("alpha", 1),
        prompt="Waiting on you? alpha: pull request #1 is open: First. https://host.invalid/org/alpha/pull/1"),
    ask("a-2", "responded", at("alpha", 2)),
    ask("b-1", "responded", {"project": "beta"}),
    ask("b-2", "expired", {"project": "beta", **at("beta", 2)}),
    ask("n-1"),
]
ANSWERS = {"a-2": ("accept", "Pat Example"), "b-1": ("reject", "Pat Example")}


class Harness:
    """Answers the list of questions and one question at a time, and keeps what was asked."""

    def __init__(self, rows=FIVE, answers=ANSWERS, down=False, status=None, lapsed=(),
                 refuse_waiting=False):
        self.rows, self.answers, self.down, self.status = rows, answers, down, status
        self.lapsed, self.refuse_waiting = set(lapsed), refuse_waiting
        self.asked: list[str] = []

    def __call__(self, path, base=None, remedy_404=None):
        self.asked.append(path)
        where = BASE + path
        if self.down:
            return Reach(False, where, problem=f"nothing is answering at {BASE}",
                         remedy="start it with `uv run qm dashboard --start harness`")
        if self.status:
            return Reach(False, where, status=self.status, problem="the harness has no such route",
                         remedy=remedy_404 or "")
        if path.startswith("/v1/human/requests?status=pending"):
            if self.refuse_waiting:
                return Reach(False, where, status=500, problem="the harness answered 500")
            held = [row for row in self.rows
                    if row["status"] == "pending" and row["id"] not in self.lapsed]
            return Reach(True, where, {"requests": held, "count": len(held)}, status=200)
        if path.startswith("/v1/human/requests?"):
            return Reach(True, where, {"requests": self.rows, "count": len(self.rows)}, status=200)
        ident = path.rsplit("/", 1)[-1]
        found = next(row for row in self.rows if row["id"] == ident)
        response, by = self.answers[ident]
        return Reach(True, where, {"request": found, "response": {
            "request_id": ident, "response": response, "responded_by": by}}, status=200)


@pytest.fixture()
def harness(monkeypatch):
    def stand(**kwargs) -> Harness:
        made = Harness(**kwargs)
        monkeypatch.setattr(qmcp_client, "fetch", made)
        return made
    return stand


def _get(route: str, **params) -> dict:
    from codecarto.main import app

    answer = TestClient(app).get(route, params=params)
    assert answer.status_code == 200
    return answer.json()["results"]


def _graph(**params) -> tuple[dict, list, dict]:
    results = _get("/harness/queue/gjgf", **params)
    return results["graph"]["nodes"], results["graph"]["edges"], results["metadata"]


def _edge(edges: list, source: str, target: str) -> dict:
    return next(edge for edge in edges if edge["source"] == source and edge["target"] == target)


# --- the list, counted ----------------------------------------------------------------


def test_the_questions_are_counted_by_what_became_of_each_and_no_answer_is_read(harness):
    """Mutations: read the answers for the summary -- two more paths are
    asked; count a question with no project as a project -- three projects;
    read the whole list before the list of waiting ones -- the order asked."""
    made = harness()
    results = _get("/harness/queue")
    assert results["counts"] == {"questions": 5, "waiting": 2, "answered": 2, "expired": 1,
                                 "other": 0, "projects": 2, "unnamed": 1}
    assert results["where"] == BASE + "/v1/human/requests?limit=500"
    assert results["may_hold_more"] is False
    assert made.asked == ["/v1/human/requests?status=pending&oldest_first=true&limit=500",
                          "/v1/human/requests?limit=500"]


def test_the_mark_moves_when_a_question_is_added_answered_or_expires_and_not_otherwise(harness):
    """Mutations: mark the ids alone -- an answer leaves it; mark the list in
    the order given -- the same questions listed another way move it."""
    harness()
    first = _get("/harness/queue")["mark"]
    harness(rows=list(reversed(FIVE)))
    assert _get("/harness/queue")["mark"] == first
    harness(rows=[ask("a-1", "responded", at("alpha", 1)), *FIVE[1:]])
    answered = _get("/harness/queue")["mark"]
    harness(rows=[*FIVE, ask("n-2")])
    added = _get("/harness/queue")["mark"]
    harness(rows=[ask("a-1", "expired", at("alpha", 1)), *FIVE[1:]])
    expired = _get("/harness/queue")["mark"]
    assert len({first, answered, added, expired}) == 4


def test_a_question_still_waiting_is_never_read_one_at_a_time(harness):
    """Mutation: read an answer for every question -- the two waiting are asked for."""
    made = harness()
    _graph()
    singles = sorted(path for path in made.asked if not path.startswith("/v1/human/requests?"))
    assert singles == ["/v1/human/requests/a-2", "/v1/human/requests/b-1"]


# --- which project a question is under ------------------------------------------------


def test_a_question_is_under_the_project_named_then_its_address_then_none():
    """Mutations: read the address first -- a named project loses to it; take
    the owner as the repository; take a path of one part as a repository."""
    assert queue_service.project_of(ask("x", context={"project": "named", **at("other", 1)})) == "named"
    assert queue_service.project_of(ask("x", context=at("alpha", 1))) == "alpha"
    assert queue_service.project_of(ask("x", context={"address": "https://host.invalid/alone"})) == ""
    assert queue_service.project_of(ask("x", context={"address": "org/alpha"})) == ""
    assert queue_service.project_of(ask("x")) == ""
    assert queue_service.project_of({"id": "x", "context": "not a document"}) == ""


def test_a_project_carries_the_place_its_questions_are_in_and_only_when_they_agree(harness):
    """Mutations: leave the address off the node -- no box can be joined to a
    state; give the address of a question whose project is another's."""
    harness(rows=[ask("a", context=at("alpha", 1)), ask("b", context={"project": "beta"}),
                  ask("c", context={"project": "gamma", **at("elsewhere", 3)})])
    nodes, _, _ = _graph()
    assert nodes["project:alpha"]["metadata"]["address"] == "org/alpha"
    assert "address" not in nodes["project:beta"]["metadata"]
    assert "address" not in nodes["project:gamma"]["metadata"]


# --- the drawing ----------------------------------------------------------------------


def test_each_question_is_a_row_from_its_project_to_what_became_of_it(harness):
    """Mutations: send every question to the waiting node; drop the edge from
    the project; give two questions with one answer two nodes for it."""
    harness(rows=[*FIVE, ask("a-3", "responded", at("alpha", 3))],
            answers={**ANSWERS, "a-3": ("accept", "Lee Example")})
    nodes, edges, _ = _graph()
    assert _edge(edges, "project:alpha", "question:a-1")["label"] == "asks"
    assert _edge(edges, "question:a-1", "outcome:waiting")["label"] == "waiting"
    assert _edge(edges, "question:a-2", "outcome:answer:accept")["label"] == "accept"
    assert _edge(edges, "question:a-3", "outcome:answer:accept")["label"] == "accept"
    assert _edge(edges, "question:b-1", "outcome:answer:reject")["label"] == "reject"
    assert _edge(edges, "question:b-2", "outcome:expired")["label"] == "expired"
    assert _edge(edges, "project:", "question:n-1")
    assert nodes["project:"]["label"] == "○ no project named"
    assert nodes["outcome:waiting"]["label"] == "waiting on a person"
    assert sum(1 for name in nodes if name.startswith("outcome:")) == 4
    assert len(edges) == 12


def test_a_row_reads_left_to_right_and_one_projects_rows_are_neighbours(harness):
    """Mutations: put the outcome in the question's column; lay the graph out
    as not dense, so the middle column is not the dense one."""
    harness()
    nodes, _, metadata = _graph()
    where = {name: (node["metadata"]["x"], node["metadata"]["y"]) for name, node in nodes.items()}
    assert where["project:alpha"][0] < where["question:a-1"][0] < where["outcome:waiting"][0]
    assert where["question:a-1"][0] == where["question:b-2"][0]
    assert where["outcome:waiting"][0] == where["outcome:expired"][0]
    alpha = sorted(where[name][1] for name in ("question:a-1", "question:a-2"))
    beta = sorted(where[name][1] for name in ("question:b-1", "question:b-2"))
    assert alpha[1] < beta[0] or beta[1] < alpha[0]
    assert where["question:a-1"][0] - where["project:alpha"][0] == reading_order.DENSE_X[reading_order.QUESTION_COLUMN]
    assert metadata["layout"] == "Reading Order"


def test_an_answer_is_coloured_by_where_it_stands_among_the_questions_own_options(harness):
    """Mutations: colour by the answer's word -- a question whose first option
    is `reject` takes the second colour; colour every answer alike."""
    harness(rows=[ask("one", "responded"), ask("two", "responded"), ask("three", "responded"),
                  ask("turned", "responded", options=["reject", "accept"]),
                  ask("free", "responded", options=[])],
            answers={"one": ("accept", "P"), "two": ("reject", "P"), "three": ("later", "P"),
                     "turned": ("reject", "P"), "free": ("whatever was typed", "P")})
    _, edges, _ = _graph()
    colour = {edge["source"]: edge["metadata"]["color"] for edge in edges
              if edge["source"].startswith("question:")}
    first, second, another = (queue_service.COLOURS[name] for name in (
        queue_service.FIRST, queue_service.SECOND, queue_service.ANOTHER))
    assert colour["question:one"] == colour["question:turned"] == first
    assert colour["question:two"] == second
    assert colour["question:three"] == colour["question:free"] == another
    assert len({first, second, another, queue_service.COLOURS[queue_service.WAITING]}) == 4


def test_a_question_is_named_from_after_its_project_and_says_the_whole_of_itself_on_a_hover(harness):
    """Mutations: name a question by its whole prompt; leave who answered off
    the hover; write the link into the page unescaped."""
    harness(rows=[FIVE[0], ask("a-2", "responded", {"address": 'https://host.invalid/org/alpha/pull/2?a="b"'})])
    nodes, _, _ = _graph()
    waiting, answered = nodes["question:a-1"], nodes["question:a-2"]
    assert waiting["label"] == "pull request #1 is open: First"
    assert waiting["metadata"]["hover"].endswith("waiting on a person until 2026-01-02T00:00:00Z")
    assert answered["metadata"]["hover"] == "Is a-2 yours? — answered accept by Pat Example"
    assert '<a href="https://host.invalid/org/alpha/pull/1"' in waiting["metadata"]["click"]
    assert 'pull/2?a=&quot;b&quot;"' in answered["metadata"]["click"]
    long = queue_service.named(ask("x", prompt="word " * 30))
    assert len(long) == queue_service.LABEL and long.endswith("…")
    assert queue_service.named({"id": "only-an-id"}) == "only-an-id"


def test_an_answered_question_past_the_answers_read_is_drawn_as_not_read_and_counted(harness, monkeypatch):
    """Mutations: draw an unread answer as waiting; say nothing of it in the caveat."""
    monkeypatch.setattr(queue_service, "ANSWERS_READ", 1)
    made = harness()
    nodes, edges, metadata = _graph()
    assert metadata["answers"] == {"read": 1, "unread": 1, "limit": 1}
    assert _edge(edges, "question:b-1", "outcome:unread")["metadata"]["style"] == "dashed"
    assert nodes["outcome:unread"]["label"] == "answered, the answer not read"
    assert "Answered and drawn with the answer not read: 1." in metadata["caveat"]
    assert len([path for path in made.asked if not path.startswith("/v1/human/requests?")]) == 1


def test_a_status_this_window_does_not_name_is_drawn_under_the_harnesss_word_for_it(harness):
    """Mutation: draw an unknown status as waiting -- it reads as held for a person."""
    harness(rows=[ask("w", "withdrawn")])
    nodes, edges, metadata = _graph()
    assert _edge(edges, "question:w", "outcome:status:withdrawn")["label"] == "withdrawn"
    assert nodes["question:w"]["metadata"]["hover"].endswith("the harness calls it withdrawn")
    assert metadata["counts"]["other"] == 1 and metadata["counts"]["waiting"] == 0


def test_the_graph_says_what_it_is_and_carries_the_mark_of_the_list_it_was_drawn_from(harness):
    """Mutations: leave the mark off the metadata -- the window cannot tell a
    drawing from the list now; call the graph interactions."""
    harness()
    _, _, metadata = _graph()
    assert metadata["kind"] == "queue" and metadata["names"] is True
    assert metadata["mark"] == _get("/harness/queue")["mark"]
    assert metadata["counts"]["questions"] == 5
    assert metadata["source"] == BASE + "/v1/human/requests?limit=500"
    assert "does not follow it" in metadata["caveat"]
    assert "not read" not in metadata["caveat"]


# --- what is not a queue --------------------------------------------------------------


def test_a_harness_that_is_not_answering_is_a_problem_and_not_an_empty_queue(harness):
    """Mutation: answer an unreachable harness with no questions -- it reads as idle."""
    harness(down=True)
    for route in ("/harness/queue", "/harness/queue/gjgf"):
        results = _get(route)
        assert results["unreachable"] is True and "nothing is answering" in results["problem"]
        assert "counts" not in results and "graph" not in results


def test_a_harness_without_the_route_is_unreadable_with_what_the_route_would_need(harness):
    """Mutation: call every failure unreachable -- a running harness is told to be started."""
    harness(status=404)
    results = _get("/harness/queue/gjgf")
    assert results.get("unreadable") is True and "unreachable" not in results
    assert results["remedy"] == "this build of the harness does not list its queue"


def test_an_unknown_layout_is_a_sentence_naming_the_registered_ones(harness):
    """Mutation: let the `ValueError` through -- the route answers 500."""
    harness()
    results = _get("/harness/queue/gjgf", layout="Nonsense")
    assert results.get("unreadable") is True
    assert "kamada_kawai_layout" in results["remedy"]
    assert "graph" not in results


# --- waiting is what the harness lists as waiting -------------------------------------


def test_a_question_the_harness_no_longer_lists_as_waiting_is_drawn_as_expired(harness):
    """Mutations: read the stored status alone -- a question past its expiry
    is drawn as waiting on a person; give every row the list does not hold the
    lapsed status -- the answered ones are drawn as expired."""
    made = harness(lapsed={"a-1"})
    nodes, edges, metadata = _graph()
    assert _edge(edges, "question:a-1", "outcome:expired")["metadata"]["style"] == "dashed"
    assert nodes["question:a-1"]["metadata"]["hover"].endswith("expired with no answer")
    assert _edge(edges, "question:n-1", "outcome:waiting")["label"] == "waiting"
    assert _edge(edges, "question:a-2", "outcome:answer:accept")["label"] == "accept"
    assert metadata["counts"]["waiting"] == 1 and metadata["counts"]["expired"] == 2
    assert metadata["counts"]["answered"] == 2
    assert "/v1/human/requests/a-1" not in made.asked


def test_the_mark_moves_when_a_question_passes_its_expiry(harness):
    """Mutation: mark the stored statuses -- the list reads as unchanged and
    the drawing goes on showing the question as waiting."""
    harness()
    before = _get("/harness/queue")
    harness(lapsed={"a-1"})
    after = _get("/harness/queue")
    assert before["mark"] != after["mark"]
    assert (before["counts"]["waiting"], after["counts"]["waiting"]) == (2, 1)


def test_the_list_of_waiting_questions_not_read_is_the_problem_and_no_state_is_guessed(harness):
    """Mutation: go on with the stored statuses when the harness's list of
    waiting questions was not read -- a queue is drawn that may show dead
    questions as waiting."""
    harness(refuse_waiting=True)
    for route in ("/harness/queue", "/harness/queue/gjgf"):
        results = _get(route)
        assert results.get("unreadable") is True
        assert "counts" not in results and "graph" not in results


def test_rows_are_left_as_they_were_when_the_list_of_waiting_ones_was_not_read():
    """Mutation: treat an unread list as an empty one -- every waiting
    question becomes expired."""
    rows = [ask("a"), ask("b", "responded")]
    unread = Reach(False, BASE, status=500, problem="no")
    assert qmcp_client.as_listed(rows, unread) == rows
    listed = Reach(True, BASE, {"requests": [ask("a")]}, status=200)
    assert qmcp_client.as_listed(rows, listed) == rows
    none = Reach(True, BASE, {"requests": []}, status=200)
    assert [row["status"] for row in qmcp_client.as_listed(rows, none)] == ["expired", "responded"]
