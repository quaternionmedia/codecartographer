"""Settings a developer's shell may carry that no test here means to read.

`CODECARTO_CORPUS` points the window at a corpus other than the pin. A test that
places a corpus of its own -- every capability and show test does -- would read
the developer's instead and pass or fail for a reason it never names.

`QM_ORCHESTRATOR_EVENTS` names the orchestrator's log, and with it unset the
window reads the one in the developer's home. Every test reads a path that
holds none unless it places one.
"""

import pytest


@pytest.fixture(autouse=True)
def _no_corpus_override(monkeypatch):
    monkeypatch.delenv("CODECARTO_CORPUS", raising=False)


@pytest.fixture(autouse=True)
def _no_orchestrator_log(monkeypatch, tmp_path):
    monkeypatch.setenv("QM_ORCHESTRATOR_EVENTS", str(tmp_path / "no-orchestrator-events.jsonl"))
