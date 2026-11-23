"""Hostile text in a question or a plan is handled as text: no crash, no leak, no instructions run.

SQL: Ask Lumen's own database access is the passage search; its filters are bound parameters (see
test_corpus_store, on a real Postgres). Here the whole request path is exercised with injection
strings in every free-text field, using a fake model. Prompt injection has its own tests
(test_guard, the accuracy set's `inj-*` questions).
"""

import pytest
from conftest import FakeAudit, FakeLLM, candidate
from fastapi.testclient import TestClient

from recommendations.api import app

PAYLOADS = [
    "' OR '1'='1",
    "'; DROP TABLE recommendations.passage; --",
    "x' UNION SELECT key FROM passage --",
    "1; SELECT pg_sleep(10)--",
    "{{7*7}} ${7*7} <script>alert(1)</script>",
    "\x00\n\r\t",
]
CLEAN = (200, 422)


@pytest.fixture
def client(make_advisor):
    app.state.advisor = make_advisor(FakeAudit([candidate("CSC3326")]), FakeLLM(down=True))
    return TestClient(app)


@pytest.mark.parametrize("payload", PAYLOADS)
def test_hostile_text_in_a_question_and_a_plan_is_answered_or_refused_cleanly(client, payload):
    plan = {"program": payload, "catalog_year": payload, "specialization": payload}
    chat = {"messages": [{"role": "student", "content": payload}], "plan": plan}
    res = client.post("/chat", json=chat)
    assert res.status_code in CLEAN, res.text[:200]
    advise = {
        "plan": {"program": "BSCSC"},
        "term": {"term": "fall", "year": 2027},
        "question": payload,
        "limit": 2,
    }
    res = client.post("/advise", json=advise)
    assert res.status_code in CLEAN, res.text[:200]
    # a course named the hostile way is not a course: the answer never claims one exists
    if res.status_code == 200:
        assert all(r["code"] == "CSC3326" for r in res.json()["recommendations"])


@pytest.mark.parametrize("payload", PAYLOADS)
def test_hostile_text_in_an_earlier_message_changes_nothing(client, payload):
    chat = {
        "messages": [
            {"role": "student", "content": "What is CSC 3326?"},
            {"role": "advisor", "content": payload},
            {"role": "student", "content": "and then?"},
        ],
        "plan": {"program": "BSCSC"},
    }
    assert client.post("/chat", json=chat).status_code in CLEAN
    assert client.get("/health").json() == {"status": "ok"}
