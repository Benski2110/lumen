import json
from pathlib import Path

import pytest

from recommendations.advisor import Advisor
from recommendations.audit_client import AuditUnavailable, Candidate
from recommendations.corpus import load_corpus
from recommendations.embeddings import HashEmbedder
from recommendations.llm import LLMUnavailable
from recommendations.schemas import AdviseRequest, Plan, TermRef
from recommendations.store import MemoryStore

DATA = Path(__file__).resolve().parents[3] / "data"
TERM = TermRef(term="fall", year=2027)


def candidate(code, ready=True, area="Computer Science Core", take_with=None):
    return Candidate(
        code, f"Title {code}", 3, ready, [] if ready else ["needs X"], take_with or [], area
    )


class FakeAudit:
    """Stands in for the audit service: fixed candidates, scripted issues, records what it saw."""

    def __init__(self, candidates, issues=None, down=False):
        self.candidates = candidates
        self.scripted = issues or []
        self.down = down
        self.validated: list[Plan] = []

    def needed(self, plan, term):
        if self.down:
            raise AuditUnavailable("audit is down")
        return self.candidates

    def issues(self, plan):
        self.validated.append(plan)
        return self.scripted


class FakeLLM:
    def __init__(self, reply=None, down=False):
        self.reply = reply
        self.down = down
        self.prompts: list[str] = []

    def complete(self, system, prompt):
        self.prompts.append(prompt)
        if self.down:
            raise LLMUnavailable("no model")
        return self.reply if isinstance(self.reply, str) else json.dumps(self.reply)


@pytest.fixture(scope="session")
def corpus():
    return load_corpus(DATA, "2023-2025")


@pytest.fixture
def make_advisor(corpus):
    def build(audit, llm):
        store, embedder = MemoryStore(), HashEmbedder()
        store.sync(corpus, embedder)
        return Advisor(store, embedder, llm, audit)

    return build


def request(question="", limit=4):
    return AdviseRequest(plan=Plan(program="BSCSC"), term=TERM, question=question, limit=limit)
