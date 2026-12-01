"""`/harness/change`: what the pull request a question's address names is and changes.

GitHub is stood in for at `change_service.fetch`, so every test of the route
runs the real route and the real service and none reaches a host. The stand-in
keeps each path it was asked for.

Mutations each test was seen to fail under are named in its docstring.
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from codecarto.services import change_service, harness_service, qmcp_client
from codecarto.services.change_service import Got
from codecarto.services.qmcp_client import Reach

ADDRESS = "https://github.com/org/alpha/pull/7"

BODY = """<!-- a note for the form -->
The reader took the newest row for the first.

It now asks for the oldest.

## What changes

- one thing
"""

PATCH = """@@ -10,6 +10,7 @@ def request_for(entry, attempt):
     context = {}
+    context["project"] = "alpha"
     return context
@@ -40,3 +41,9 @@ class Gate:
+    async def listed(self):
+        return []
-export function oldOne() {
"""

PULL = {
    "title": "The reader asks for the oldest", "body": BODY, "state": "open", "draft": False,
    "merged": False, "mergeable_state": "clean", "user": {"login": "pat"},
    "base": {"ref": "main", "repo": {"default_branch": "main"}}, "head": {"ref": "fix/oldest"},
    "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-02T00:00:00Z",
    "commits": 2, "additions": 12, "deletions": 3, "changed_files": 4,
}
FILES = [
    {"filename": "src/gate.py", "status": "modified", "additions": 9, "deletions": 1, "patch": PATCH},
    {"filename": "notes/new.txt", "status": "added", "additions": 3, "deletions": 0, "patch": "@@ -0,0 +1,3 @@\n+# New\n"},
    {"filename": "old.db", "status": "removed", "additions": 0, "deletions": 2},
    {"status": "modified"},
]


class Host:
    """Answers the two reads of one pull request as told."""

    def __init__(self, pull=PULL, files=FILES, refuse=None):
        self.pull, self.files, self.refuse = pull, files, refuse or {}
        self.asked: list[str] = []

    def __call__(self, path):
        self.asked.append(path)
        where = change_service.API + path
        what = "files" if "/files" in path else "pull"
        if what in self.refuse:
            status = self.refuse[what]
            return Got(False, where, status=status, problem=f"GitHub answered {status}" if status else "nothing answered",
                       remedy="a remedy")
        return Got(True, where, self.files if what == "files" else self.pull, status=200)


def _get(monkeypatch, host, address=ADDRESS) -> dict:
    monkeypatch.setattr(change_service, "fetch", host)
    from codecarto.main import app

    answer = TestClient(app).get("/harness/change", params={"address": address})
    assert answer.status_code == 200
    return answer.json()["results"]


# --- which address is a pull request --------------------------------------------------


def test_an_address_is_a_pull_request_on_github_and_nothing_else():
    """Mutations: take any host -- a look-alike host is read; take a path
    with more parts -- an owner holding a slash names another repository."""
    assert change_service.pull_of(ADDRESS) == ("org", "alpha", 7)
    assert change_service.pull_of(ADDRESS + "/files") == ("org", "alpha", 7)
    assert change_service.pull_of(" " + ADDRESS + "#discussion ") == ("org", "alpha", 7)
    for other in ("https://github.com.evil.example/org/alpha/pull/7", "http://github.com/org/alpha/pull/7",
                  "https://github.com/org/alpha/issues/7", "https://github.com/org/alpha/pull/seven",
                  "https://github.com/org/al/pha/pull/7", "https://github.com/org/alpha/pull/7x", "", None, 7):
        assert change_service.pull_of(other) is None, other


def test_an_address_that_is_not_a_pull_request_is_said_and_nothing_is_asked(monkeypatch):
    """Mutation: ask the host whatever the address -- a path is asked for."""
    host = Host()
    results = _get(monkeypatch, host, address="https://example.com/org/alpha/pull/7")
    assert results["unreadable"] is True
    assert results["problem"] == change_service.NOT_A_PULL
    assert host.asked == []


# --- what it is and where it stands ---------------------------------------------------


def test_the_pull_request_is_said_as_its_host_gives_it(monkeypatch):
    """Mutations: read the head's branch for the base; call a pull request
    against another branch one against the default; drop the description's
    second paragraph; keep the form's comment in the summary."""
    host = Host()
    results = _get(monkeypatch, host)
    assert host.asked == ["/repos/org/alpha/pulls/7", "/repos/org/alpha/pulls/7/files?per_page=100"]
    assert (results["repository"], results["number"], results["url"]) == ("org/alpha", 7, "https://github.com/org/alpha")
    assert results["title"] == "The reader asks for the oldest"
    assert results["summary"] == "The reader took the newest row for the first. It now asks for the oldest."
    assert (results["base"], results["head"], results["author"]) == ("main", "fix/oldest", "pat")
    assert results["against_default"] is True
    assert results["state"] == {"open": True, "draft": False, "merged": False, "mergeable": "clean"}
    assert (results["additions"], results["deletions"], results["changed"], results["commits"]) == (12, 3, 4, 2)
    assert results["where"] == "https://api.github.com/repos/org/alpha/pulls/7"
    assert "default branch" in results["caveat"]

    stacked = _get(monkeypatch, Host(pull={**PULL, "base": {"ref": "feat/under", "repo": {"default_branch": "main"}}}))
    assert stacked["against_default"] is False and stacked["base"] == "feat/under"


def test_a_long_opening_is_cut_and_one_with_nothing_before_a_heading_is_empty():
    """Mutation: hand the description whole -- a panel is given every line of it."""
    long = change_service.summary("word " * 400)
    assert len(long) == change_service.SUMMARY and long.endswith("…")
    assert change_service.summary("## Only a heading\n\ntext") == ""
    assert change_service.summary(None) == ""


# --- what it changes ------------------------------------------------------------------


def test_each_file_is_listed_with_its_status_and_the_symbols_its_patch_names(monkeypatch):
    """Mutations: read hunk headings alone -- `listed` is not named; read
    changed lines alone -- `request_for` and `Gate` are not named; name a
    symbol from a line the patch only shows around a change; list a row that
    names no file."""
    results = _get(monkeypatch, Host())
    assert results["files"] == [
        {"path": "src/gate.py", "status": "modified", "additions": 9, "deletions": 1, "previous": "",
         "symbols": ["request_for", "Gate", "listed", "oldOne"]},
        {"path": "notes/new.txt", "status": "added", "additions": 3, "deletions": 0, "previous": "", "symbols": []},
        {"path": "old.db", "status": "removed", "additions": 0, "deletions": 2, "previous": "", "symbols": []},
    ]
    assert results["files_more"] == 1
    around = "@@ -1,3 +1,4 @@\n def untouched():\n+    pass\n"
    assert change_service.names_of(around) == []
    assert change_service.names_of("--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@ class Kept:\n") == ["Kept"]
    assert change_service.names_of(None) == []


def test_a_symbol_is_named_once_and_through_the_words_that_come_before_it():
    """Mutations: name a symbol each time the patch shows it; read `def`
    alone -- an exported function and a public struct are not named."""
    patch = ("@@ -1 +1 @@ export async function load(\n+pub struct Reading {\n+  pub(crate) fn again() {\n"
             "-export async function load(\n+interface Shape {\n")
    assert change_service.names_of(patch) == ["load", "Reading", "again", "Shape"]


# --- what is not a change -------------------------------------------------------------


def test_a_pull_request_the_host_does_not_give_is_the_hosts_words_and_no_change(monkeypatch):
    """Mutations: read the files after the pull request was refused -- two
    paths are asked; call a refusal unreachable -- a reader is told to check a
    connection that is up."""
    host = Host(refuse={"pull": 404})
    results = _get(monkeypatch, host)
    assert results.get("unreadable") is True and "unreachable" not in results
    assert results["problem"] == "GitHub answered 404" and "files" not in results
    assert host.asked == ["/repos/org/alpha/pulls/7"]

    down = _get(monkeypatch, Host(refuse={"pull": None}))
    assert down.get("unreachable") is True

    half = _get(monkeypatch, Host(refuse={"files": 403}))
    assert half.get("unreadable") is True and "title" not in half


def test_the_read_sends_the_hosts_token_and_only_reads(monkeypatch):
    """Mutations: post to the host; ask another host than GitHub's API."""
    import json
    import urllib.request

    seen: list[tuple[str, bytes | None, str]] = []

    class Answer:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self):
            return json.dumps(FILES if "/files" in seen[-1][2] else PULL).encode()

    def record(request, timeout=None):
        seen.append((request.get_method(), request.data, request.full_url))
        return Answer()

    monkeypatch.setattr(urllib.request, "urlopen", record)
    monkeypatch.setattr(change_service.github_service, "create_headers", lambda url: {"Authorization": "token t"})
    results = change_service.read(ADDRESS)
    assert results["title"] == PULL["title"]
    assert [(method, data) for method, data, _ in seen] == [("GET", None), ("GET", None)]
    assert all(url.startswith("https://api.github.com/repos/org/alpha/pulls/7") for _, _, url in seen)


# --- what a question's row says of itself ---------------------------------------------


def test_a_question_s_row_carries_what_its_context_says_of_itself_in_words(monkeypatch):
    """Mutations: hand a panel the context whole -- `fingerprint` appears;
    hand it a value that is not words -- a list is shown as a sentence; hand
    it words uncut."""
    context = {"address": ADDRESS, "summary": "What it is.", "changes": "+1 −0 in 1 file",
               "standing": "ready", "options_mean": "accept: yours.", "fingerprint": "abc",
               "last": "After review, which ended done: nothing stands in the way.",
               "project": "alpha"}
    rows = [{"id": "q-1", "prompt": "Yours?", "status": "pending", "context": context},
            {"id": "q-2", "prompt": "Yours?", "status": "pending",
             "context": {"summary": ["not", "words"], "changes": "x" * 2000, "address": ""}}]

    def fetch(path, base=None, remedy_404=None):
        key = "requests" if "human/requests" in path else "invocations" if "invocations" in path else "instructions"
        return Reach(True, "http://harness" + path, {key: rows if key == "requests" else []}, status=200)

    monkeypatch.setattr(qmcp_client, "fetch", fetch)
    from codecarto.main import app

    found = TestClient(app).get("/harness/data").json()["results"]["queue"]["rows"]
    first, second = found
    assert {name: first[name] for name in harness_service.SAID} == {
        "address": ADDRESS, "summary": "What it is.", "changes": "+1 −0 in 1 file",
        "standing": "ready", "last": "After review, which ended done: nothing stands in the way.",
        "options_mean": "accept: yours."}
    assert "fingerprint" not in first and "context" not in first
    assert second["summary"] is None and second["address"] is None
    assert len(second["changes"]) == harness_service.SAID_LENGTH
    assert second["last"] is None and first["starts"] == [] and second["starts"] == []


def test_a_question_s_row_lists_what_each_option_starts(monkeypatch):
    """Mutations: hand a panel the instructions whole -- `project` appears;
    list an option whose words are blank or are not words; hand the words
    uncut; list every option however many."""
    named = {"merge": {"text": "  Merge it where the rules allow.  ", "project": "alpha"},
             "review": {"text": "x" * 2000},
             "blank": {"text": "   "}, "listed": {"text": ["not", "words"]}, "bare": "not a table"}
    many = {f"option-{n}": {"text": f"Do thing {n}."} for n in range(harness_service.STARTS + 3)}
    rows = [{"id": "q-1", "prompt": "What is done?", "status": "pending", "context": {"instructions": named}},
            {"id": "q-2", "prompt": "What is done?", "status": "pending", "context": {"instructions": many}},
            {"id": "q-3", "prompt": "What is done?", "status": "pending", "context": {"instructions": ["merge"]}}]

    def fetch(path, base=None, remedy_404=None):
        key = "requests" if "human/requests" in path else "invocations" if "invocations" in path else "instructions"
        return Reach(True, "http://harness" + path, {key: rows if key == "requests" else []}, status=200)

    monkeypatch.setattr(qmcp_client, "fetch", fetch)
    from codecarto.main import app

    first, second, third = TestClient(app).get("/harness/data").json()["results"]["queue"]["rows"]
    assert first["starts"] == [{"option": "merge", "text": "Merge it where the rules allow."},
                               {"option": "review", "text": "x" * harness_service.SAID_LENGTH}]
    assert [start["option"] for start in second["starts"]] == [f"option-{n}" for n in range(harness_service.STARTS)]
    assert third["starts"] == []
