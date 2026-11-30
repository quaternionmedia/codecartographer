"""What a pull request changes, read from its host for the question that names it.

A question the harness holds may give an `address` in its context. When that
address is a pull request on GitHub, `read` asks GitHub what the pull request
is and which files it changes, and returns a document a panel can say and a
canvas can join to a drawn repository:

- what it is: its title, what its description says before its first heading,
  who opened it, the branch it is from and the branch it is against;
- where it stands: open or not, a draft or not, and GitHub's own word for
  whether it can be merged;
- what it changes: each file with its status, the lines added and removed,
  and the symbols its patch names.

Two reads of GitHub's API are made for one pull request, with the token the
window already holds for reading repositories, and nothing is kept.

What this cannot do: read a pull request anywhere but github.com. It lists the
first page of the files, at most `FILES`, and says how many more there are. A
file with no patch, as a binary one has none, names no symbol. A symbol is named
by the patch and not found by parsing: a change inside one whose opening line
the patch does not show names nothing. It does not read the checks.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from codecarto.services import github_service

API = "https://api.github.com"
TIMEOUT = 10.0

FILES = 100
"""Files asked for, which is the most GitHub returns in one page."""

SUMMARY = 600
"""Characters of the description's opening a panel is handed."""

PULL = re.compile(r"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)/pull/(\d+)(?:[/?#].*)?$")
HEAD = re.compile(r"^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@ ?(.*)$")
NAMED = re.compile(
    r"^\s*(?:(?:export|default|pub(?:\([a-z]+\))?|async|static|public|private|protected|abstract)\s+)*"
    r"(?:def|class|fn|function|func|struct|enum|trait|impl|interface|type)\s+([A-Za-z_][A-Za-z0-9_]*)")
COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)

NOT_A_PULL = "the address is not a pull request on github.com"

CAVEAT = ("Read from GitHub for this press and not kept. The canvas draws the "
          "repository's default branch: a file the pull request changes is "
          "marked on its own node when the drawing holds one, and on the "
          "nearest folder drawn when it does not, as a file it adds never "
          "does. A symbol is marked when the patch names it, in the heading of "
          "a hunk or on a changed line that opens one, and a change the patch "
          "names no symbol for marks its file alone")


@dataclass(frozen=True)
class Got:
    """One answer from GitHub's API, or why there is none."""

    ok: bool
    where: str
    document: Any = None
    status: int | None = None
    problem: str = ""
    remedy: str = ""


def pull_of(address: Any) -> tuple[str, str, int] | None:
    """The owner, repository and number an address names, or None."""
    found = PULL.match(address.strip()) if isinstance(address, str) else None
    return (found.group(1), found.group(2), int(found.group(3))) if found else None


def fetch(path: str) -> Got:
    """One document from GitHub's API. Never raises."""
    where = API + path
    headers = {**github_service.create_headers(where), "Accept": "application/vnd.github+json"}
    request = urllib.request.Request(where, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as answer:
            return Got(True, where, json.loads(answer.read()), status=answer.status)
    except urllib.error.HTTPError as error:
        try:
            said = str(json.loads(error.read()).get("message") or "")
        except Exception:  # noqa: BLE001 -- a body that is not a document says nothing
            said = ""
        problem = f"GitHub answered {error.code}" + (f": {said}" if said else "")
        if error.code == 404:
            remedy = ("there is no such pull request, or the token this window holds cannot "
                      "read that repository; `gh auth status` says which account it is")
        elif error.code in (401, 403):
            remedy = "sign in again with `gh auth login`, or wait for the allowance to reset"
        else:
            remedy = ""
        return Got(False, where, status=error.code, problem=problem, remedy=remedy)
    except Exception as error:  # noqa: BLE001 -- nothing answering is the ordinary failure
        return Got(False, where, problem=f"nothing answered at {API}: {error}",
                   remedy="check the connection and ask again")


def summary(body: Any) -> str:
    """What a description says before its first heading, on one line, cut to `SUMMARY`."""
    text = COMMENT.sub("", body if isinstance(body, str) else "")
    opening: list[str] = []
    for line in text.splitlines():
        if line.lstrip().startswith("#"):
            break
        opening.append(line)
    said = " ".join(" ".join(opening).split())
    return said if len(said) <= SUMMARY else said[:SUMMARY - 1].rstrip() + "…"


def names_of(patch: Any) -> list[str]:
    """The symbols a patch names, in the order it names them, each once.

    A hunk's heading is the line a diff prints after its ranges, which is the
    line that opens whatever the hunk is inside; and a changed line may itself
    open a symbol. Each is read for a word that opens one and the name after.
    """
    found: list[str] = []
    for line in (patch if isinstance(patch, str) else "").splitlines():
        head = HEAD.match(line)
        if head:
            said = head.group(1)
        elif line[:1] in ("+", "-") and not line.startswith(("+++", "---")):
            said = line[1:]
        else:
            continue
        named = NAMED.match(said)
        if named and named.group(1) not in found:
            found.append(named.group(1))
    return found


def _file(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "path": str(row.get("filename") or ""),
        "status": str(row.get("status") or ""),
        "additions": int(row.get("additions") or 0),
        "deletions": int(row.get("deletions") or 0),
        "previous": str(row.get("previous_filename") or ""),
        "symbols": names_of(row.get("patch")),
    }


def shape(address: str, pull: dict[str, Any], files: list[Any]) -> dict[str, Any]:
    """The document a panel and a canvas read, from GitHub's two answers."""
    owner, repo, number = pull_of(address) or ("", "", 0)
    base, head = pull.get("base") or {}, pull.get("head") or {}
    default = str(((base.get("repo") or {}).get("default_branch")) or "")
    listed = [_file(row) for row in files if isinstance(row, dict) and row.get("filename")]
    changed = int(pull.get("changed_files") or len(listed))
    return {
        "address": address,
        "repository": f"{owner}/{repo}",
        "url": f"https://github.com/{owner}/{repo}",
        "number": number,
        "title": str(pull.get("title") or ""),
        "summary": summary(pull.get("body")),
        "author": str((pull.get("user") or {}).get("login") or ""),
        "base": str(base.get("ref") or ""),
        "head": str(head.get("ref") or ""),
        "default_branch": default,
        "against_default": bool(default) and base.get("ref") == default,
        "state": {
            "open": pull.get("state") == "open",
            "draft": bool(pull.get("draft")),
            "merged": bool(pull.get("merged")),
            "mergeable": str(pull.get("mergeable_state") or "unknown"),
        },
        "opened": str(pull.get("created_at") or ""),
        "updated": str(pull.get("updated_at") or ""),
        "commits": int(pull.get("commits") or 0),
        "additions": int(pull.get("additions") or 0),
        "deletions": int(pull.get("deletions") or 0),
        "changed": changed,
        "files": listed,
        "files_more": max(0, changed - len(listed)),
        "caveat": CAVEAT + ".",
    }


def _problem(got: Got) -> dict[str, Any]:
    key = "unreachable" if got.status is None else "unreadable"
    return {key: True, "problem": got.problem, "remedy": got.remedy, "where": got.where}


def read(address: Any) -> dict[str, Any]:
    """What the pull request at `address` is and changes, or the one problem."""
    named = pull_of(address)
    if named is None:
        return {"unreadable": True, "problem": NOT_A_PULL,
                "remedy": "a question opens a change when its context gives a pull request's address",
                "where": str(address or "")}
    owner, repo, number = named
    pull = fetch(f"/repos/{owner}/{repo}/pulls/{number}")
    if not pull.ok or not isinstance(pull.document, dict):
        return _problem(pull)
    files = fetch(f"/repos/{owner}/{repo}/pulls/{number}/files?per_page={FILES}")
    if not files.ok or not isinstance(files.document, list):
        return _problem(files)
    return {**shape(str(address).strip(), pull.document, files.document), "where": pull.where}
