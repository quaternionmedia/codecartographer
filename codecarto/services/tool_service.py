"""The tools the harness offers, read for a panel.

`read` is the harness's own list: each tool's name, what it says it does, and
what it takes, which is each property of its input schema with its type,
whether the schema requires it, and what the schema says of it. The list is
in the harness's order, cut to the rows a panel shows, with the rest counted.

This module reads. It runs no tool, posts nothing to the harness and stores
nothing; `tests/test_boundaries.py` holds it to that.

What it cannot do: say that a tool listed would run, since a tool that needs
another service is listed whether or not that service answers; or show a
schema's nesting, of which the first level of properties is read.
"""

from __future__ import annotations

from typing import Any

from codecarto.services import qmcp_client, thread_service

LIST = "/v1/tools"

SHOWN = 60
"""Tools listed for a panel; the rest are counted."""

SAID = 400
"""Characters of a description a panel is handed."""

NO_ROUTE = "this build of the harness serves no list of tools; update the harness"


def _kind(schema: dict[str, Any]) -> str:
    """A property's type as its schema states it: one word, several joined, or none."""
    stated = schema.get("type")
    if isinstance(stated, list):
        return " or ".join(str(word) for word in stated)
    return str(stated or "")


def _one_line(value: Any, limit: int) -> tuple[str, bool]:
    text = " ".join(str(value or "").split())
    return (text, False) if len(text) <= limit else (text[: limit - 1].rstrip() + "…", True)


def _takes(schema: Any) -> list[dict[str, Any]]:
    """Each property of a tool's input schema, in the schema's order."""
    if not isinstance(schema, dict) or not isinstance(schema.get("properties"), dict):
        return []
    required = schema.get("required") if isinstance(schema.get("required"), list) else []
    rows = []
    for name, stated in schema["properties"].items():
        held = stated if isinstance(stated, dict) else {}
        says, _ = _one_line(held.get("description"), SAID)
        rows.append({"name": str(name), "type": _kind(held), "required": name in required, "says": says})
    return rows


def read(base: str | None = None) -> dict[str, Any]:
    """The tools the harness lists, in its order, or the one problem."""
    reach = qmcp_client.fetch(LIST, base, remedy_404=NO_ROUTE)
    if not reach.ok:
        return thread_service.absent(reach)
    document = reach.document
    if not isinstance(document, dict) or not isinstance(document.get("tools"), list):
        return {"unreadable": True, "problem": "the harness's answer carries no list of `tools`",
                "remedy": "", "where": reach.where}
    listed = [row for row in document["tools"] if isinstance(row, dict)]
    rows = []
    for tool in listed[:SHOWN]:
        says, cut = _one_line(tool.get("description"), SAID)
        rows.append({"name": str(tool.get("name") or ""), "says": says, "cut": cut,
                     "takes": _takes(tool.get("input_schema"))})
    return {"where": reach.where, "tools": rows, "count": len(listed),
            "more": max(len(listed) - SHOWN, 0)}
