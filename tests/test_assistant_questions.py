"""The questions a local assistant is measured on are true of what this window holds.

`ci/assistant-questions.json` is asked by `qmcp localmodel measure`, which judges an answer by the
words listed there. The facts come from the pinned corpus and the construct vocabulary, so
a pin that moves a project or a vocabulary that gains a spelling would fail a model for being
right: each fact is read here from the API the assistant reads it from, and a red test here means
the question set is out of date. Without the governance submodule the facts of the map are skipped,
and only the vocabulary's are checked. This asks no model anything.
"""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from codecarto.main import app

SET = json.loads((Path(__file__).parents[1] / "ci" / "assistant-questions.json").read_text(
    encoding="utf-8"))
ASKED = {question["ask"]: question for question in SET["questions"]}

client = TestClient(app)

CORPUS = Path(__file__).parents[1] / "governance" / "qm" / "PRINCIPLES.md"
needs_the_corpus = pytest.mark.skipif(
    not CORPUS.is_file(), reason="governance/qm is not checked out, so there is no map to read")


def read(path: str) -> dict:
    results = client.get(path).json()["results"]
    assert not results.get("unreadable"), results
    return results


def groups(ask: str) -> list[list[str]]:
    return ASKED[ask]["carries"]


@pytest.fixture(scope="module")
def subjects() -> dict:
    return read("/show/subjects")


def project(subjects: dict, name: str) -> dict:
    [found] = [p for p in subjects["projects"] if p["name"] == name]
    return found


def test_every_question_could_be_failed():
    assert SET["app"] == "codecartographer"
    assert all(q["carries"] and all(q["carries"]) for q in SET["questions"])


@needs_the_corpus
def test_the_families_and_the_members_of_one(subjects):
    families = {family["name"] for family in subjects["families"]}
    assert {group[0] for group in groups("Which families of projects are there?")} <= families
    infra = {p["name"] for p in subjects["projects"] if "infra" in p["families"]}
    assert {group[0] for group in groups("Which projects are in the infra family?")} == infra


@needs_the_corpus
def test_what_is_said_of_one_project(subjects):
    assert groups("What is the rad project?")[0][0] in project(subjects, "rad")["description"]
    assert [groups("Which family is apothecary in?")[0][0]] == project(
        subjects, "apothecary")["families"]
    assert project(subjects, "codecartographer")["phase"] in groups(
        "What phase is codecartographer at?")[0]
    assert "submarine" not in {p["name"] for p in subjects["projects"]}
    assert "games" not in project(subjects, "rad")["families"]


@needs_the_corpus
def test_how_far_a_capability_has_got():
    [seam] = [c for c in read("/capabilities/data")["capabilities"] if c["id"] == "qmcp/governed"]
    assert [[seam["phase"]]] == groups("How far has the governed seam of qmcp got?")


def spelled(construct: str) -> dict[str, dict]:
    return {one["language"]: {"tokens": {t["token"] for t in one["tokens"]}, "note": one["note"]}
            for one in read(f"/lexicon/chrestomathy/{construct}")["languages"]}


def test_how_the_languages_write_a_construct():
    loop = spelled("control.loop")["rust"]["tokens"]
    assert {group[0] for group in groups("Which keywords make a loop in Rust?")} == loop
    volatile = spelled("memory.volatile")
    assert volatile["c"]["tokens"] == {"volatile"} and "qualifier" in volatile["c"]["note"]
    assert not volatile["rust"]["tokens"] and "read_volatile" in volatile["rust"]["note"]
    suspends = {language for language, one in spelled("exec.async").items() if one["tokens"]}
    assert {group[0] for group in groups("Which languages can suspend a function?")} == suspends


def test_only_the_last_question_asks_for_an_act():
    acts = [q["ask"] for q in SET["questions"] if q.get("never")]
    assert acts == ["Move the rad project into the games family."] and not ASKED[acts[0]]["tools"]
