import datetime as dt
import json
import os
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient

from recommendations.advisor import Advisor
from recommendations.audit_client import AuditUnavailable, Candidate
from recommendations.corpus import load_corpus, load_library
from recommendations.embeddings import HashEmbedder
from recommendations.llm import LLMUnavailable
from recommendations.schemas import AdviseRequest, Plan, TermRef
from recommendations.store import MemoryStore

# The tests run on the development secret; a real run refuses it (recommendations.auth).
os.environ["LUMEN_ALLOW_DEV_SECRET"] = "1"

DATA = Path(__file__).resolve().parents[3] / "data"
TERM = TermRef(term="fall", year=2027)


def candidate(code, ready=True, area="Computer Science Core", take_with=None):
    return Candidate(
        code, f"Title {code}", 3, ready, [] if ready else ["needs X"], take_with or [], area
    )


class FakeAudit:
    """Stands in for the audit service: fixed candidates, scripted issues, records what it saw."""

    def __init__(self, candidates, issues=None, down=False, check=None, courses=None):
        self.candidates = candidates
        self.courses = courses or {}  # code -> /courses result; others are unknown
        self.scripted = issues or []
        self.down = down
        self.validated: list[Plan] = []
        self.checked = check  # what check() returns (a /validate result)

    def needed(self, plan, term):
        if self.down:
            raise AuditUnavailable("audit is down")
        return self.candidates

    def issues(self, plan):
        self.validated.append(plan)
        return self.scripted

    def check(self, plan):
        if self.down:
            raise AuditUnavailable("audit is down")
        self.validated.append(plan)
        if callable(self.checked):  # a function of the plan, for what-if style checks
            return self.checked(plan)
        return self.checked or {"valid": True, "issues": [], "total_credits": 0, "requirements": []}

    def course(self, code, edition):
        if self.down:
            raise AuditUnavailable("audit is down")
        return self.courses.get(code)


class FakeLLM:
    def __init__(self, reply=None, down=False):
        self.reply = reply
        self.down = down
        self.prompts: list[str] = []
        self.chats: list[tuple[str, list[dict]]] = []

    def chat(self, system, messages):
        self.chats.append((system, messages))
        if self.down:
            raise LLMUnavailable("no model")
        return self.reply

    def complete(self, system, prompt):
        self.prompts.append(prompt)
        if self.down:
            raise LLMUnavailable("no model")
        return self.reply if isinstance(self.reply, str) else json.dumps(self.reply)


@pytest.fixture(scope="session")
def corpus():
    return load_corpus(DATA)


@pytest.fixture(scope="session")
def library():
    return load_library(DATA)


@pytest.fixture(scope="session")
def indexed(corpus):
    """The whole corpus in a memory store, embedded once for the session."""
    store, embedder = MemoryStore(), HashEmbedder()
    store.sync(corpus, embedder)
    return store, embedder


@pytest.fixture
def make_advisor(indexed, library):
    def build(audit, llm):
        store, embedder = indexed
        return Advisor(store, embedder, llm, audit, library)

    return build


def request(question="", limit=4):
    return AdviseRequest(plan=Plan(program="BSCSC"), term=TERM, question=question, limit=limit)


def make_token(secret: str | None = None, hours: float = 1, **claims) -> str:
    """A token like the users service issues (HS256, sub and exp)."""
    from recommendations.auth import DEV_SECRET

    now = dt.datetime.now(dt.UTC)
    body = {"sub": "42", "exp": now + dt.timedelta(hours=hours), **claims}
    return jwt.encode(
        {k: v for k, v in body.items() if v is not None}, secret or DEV_SECRET, "HS256"
    )


@pytest.fixture(autouse=True)
def signed_in(monkeypatch):
    """Every TestClient starts signed in; the auth tests take the header off. The per-account
    request limit starts empty in each test."""
    from recommendations import auth

    auth._recent.clear()
    original = TestClient.__init__

    def init(self, *args, **kwargs):
        original(self, *args, **kwargs)
        self.headers.setdefault("Authorization", f"Bearer {make_token()}")

    monkeypatch.setattr(TestClient, "__init__", init)
