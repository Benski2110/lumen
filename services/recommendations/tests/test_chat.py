"""The advisor conversation: grounded in the plan check and catalog text, honest when unsure."""

import pytest
from conftest import FakeAudit, FakeLLM
from fastapi.testclient import TestClient

from recommendations.api import app
from recommendations.chat import NO_MODEL, chat
from recommendations.embeddings import HashEmbedder
from recommendations.schemas import ChatRequest
from recommendations.store import MemoryStore

CHECK = {
    "valid": False,
    "total_credits": 48,
    "issues": [
        {"severity": "error", "code": "PREREQ_UNMET", "message": "CSC3351 requires CSC2302."},
        {"severity": "warning", "code": "REQUIREMENT_UNMET", "message": "Core: missing X."},
    ],
    "requirements": [
        {
            "name": "Computer Science Core",
            "required_credits": 44,
            "earned_credits": 20,
            "satisfied": False,
        },
        {
            "name": "First Year Experience",
            "required_credits": 2,
            "earned_credits": 2,
            "satisfied": True,
        },
    ],
}
PLAN = {
    "program": "BSCSC",
    "specialization": "CSYS",
    "completed": [{"course": "CSC1401", "grade": "B"}],
    "terms": [{"term": "spring", "year": 2027, "courses": ["CSC2302", "MTH2301"]}],
}
CODES = {"CSC1401", "CSC2302", "CSC3351", "MTH2301", "FYE1101"}


@pytest.fixture
def parts(corpus):
    store, embedder = MemoryStore(), HashEmbedder()
    store.sync(corpus, embedder)
    return store, embedder


def ask(parts, llm, audit, *messages, plan=PLAN):
    msgs = [{"role": r, "content": c} for r, c in messages]
    req = ChatRequest(plan=plan, messages=msgs)
    store, embedder = parts
    return chat(req, store, embedder, llm, audit, CODES)


def test_the_model_sees_the_plan_check_and_the_course_the_student_names(parts):
    llm = FakeLLM("If CSC2302 slips, CSC3351 moves too.")
    res = ask(parts, llm, FakeAudit([], check=CHECK), ("student", "I'm scared of failing CSC2302"))
    system, history = llm.chats[0]
    assert "Credits completed and planned: 48 of 46" in system
    assert "CSC3351 requires CSC2302." in system  # problems
    assert "Computer Science Core (24 SCH left)" in system  # unmet requirements
    assert "Planned Spring 2027: CSC2302, MTH2301" in system
    assert "CSC2302 Data Structures" in system  # the named course's catalog text
    assert history == [{"role": "user", "content": "I'm scared of failing CSC2302"}]
    assert res.llm_used and res.plan_checked
    assert "CSC2302" in {s.code for s in res.sources}


def test_follow_ups_keep_the_conversation_with_roles_mapped(parts):
    llm = FakeLLM("Yes.")
    ask(
        parts,
        llm,
        FakeAudit([]),
        ("student", "Can I finish early?"),
        ("advisor", "With summers, possibly."),
        ("student", "Which summer?"),
    )
    assert [m["role"] for m in llm.chats[0][1]] == ["user", "assistant", "user"]


def test_only_the_latest_messages_are_sent(parts):
    llm = FakeLLM("ok")
    turns = [("student" if i % 2 == 0 else "advisor", f"message {i}") for i in range(13)]
    ask(parts, llm, FakeAudit([]), *turns)
    sent = llm.chats[0][1]
    assert len(sent) == 8 and sent[-1]["content"] == "message 12"


def test_a_course_the_model_makes_up_gets_a_note(parts):
    llm = FakeLLM("Take CSC9999 next, then CSC3351.")
    res = ask(parts, llm, FakeAudit([]), ("student", "What next?"))
    assert "CSC9999 is not a course in Lumen's catalog" in res.reply
    assert "CSC3351 is not" not in res.reply


def test_without_the_model_the_reply_says_so(parts):
    res = ask(parts, FakeLLM(down=True), FakeAudit([], check=CHECK), ("student", "Help"))
    assert res.reply == NO_MODEL and not res.llm_used and res.plan_checked


def test_audit_down_still_answers_from_the_catalog(parts):
    llm = FakeLLM("Here is what I know.")
    res = ask(parts, llm, FakeAudit([], down=True), ("student", "What is CSC2302 about?"))
    assert res.llm_used and not res.plan_checked
    assert "Credits completed" not in llm.chats[0][0]


def test_no_plan_answers_from_the_catalog_only(parts):
    llm = FakeLLM("CSC2302 covers data structures.")
    res = ask(parts, llm, FakeAudit([]), ("student", "What is CSC2302?"), plan=None)
    assert "No plan was shared." in llm.chats[0][0] and not res.plan_checked


def test_the_api_requires_the_last_message_to_be_the_students(make_advisor):
    app.state.advisor = make_advisor(FakeAudit([]), FakeLLM("Sure."))
    app.state.catalog_codes = CODES
    body = {"plan": PLAN, "messages": [{"role": "student", "content": "Hi"}]}
    with TestClient(app) as c:
        assert c.post("/chat", json=body).json()["reply"] == "Sure."
        body["messages"].append({"role": "advisor", "content": "Hello"})
        assert c.post("/chat", json=body).status_code == 422


def dependent_check(plan):
    """CSC3351 (planned Fall 2027) needs CSC2302: removing CSC2302 breaks it."""
    planned = {c for t in plan.terms for c in t.courses}
    issues = []
    if "CSC2302" not in planned:
        issues.append(
            {
                "severity": "error",
                "code": "PREREQ_UNMET",
                "message": "CSC3351 requires CSC2302.",
                "course": "CSC3351",
                "term": "Fall 2027",
            }
        )
    return {"valid": not issues, "issues": issues, "total_credits": 30, "requirements": []}


PLAN_WITH_DEPENDENT = {
    **PLAN,
    "terms": [*PLAN["terms"], {"term": "fall", "year": 2027, "courses": ["CSC3351"]}],
}


def test_the_model_is_told_what_failing_a_named_course_would_break(parts):
    llm = FakeLLM("CSC3351 would move later.")
    audit = FakeAudit([], check=dependent_check)
    res = ask(parts, llm, audit, ("student", "What if I fail CSC2302?"), plan=PLAN_WITH_DEPENDENT)
    assert len(res.facts) == 1 and "CSC3351 (Fall 2027)" in res.facts[0]
    system = llm.chats[0][0]
    assert "KEY FACTS FOR THIS QUESTION\nIf CSC2302 were failed or dropped" in system
    assert "CSC3351 (Fall 2027)" in system


def test_a_follow_up_is_still_about_the_course_named_before(parts):
    llm = FakeLLM("Ask your mentor about retakes.")
    audit = FakeAudit([], check=dependent_check)
    res = ask(
        parts,
        llm,
        audit,
        ("student", "What if I fail CSC2302?"),
        ("advisor", "CSC3351 would move later."),
        ("student", "Can I retake it in the summer?"),
        plan=PLAN_WITH_DEPENDENT,
    )
    assert "If CSC2302 were failed or dropped" in llm.chats[0][0]
    assert [s.code for s in res.sources] == ["CSC2302"]


def test_a_course_outside_the_plan_has_no_impact_line(parts):
    llm = FakeLLM("ok")
    ask(parts, llm, FakeAudit([], check=dependent_check), ("student", "Is CSC3374 hard?"))
    assert "were failed or dropped" not in llm.chats[0][0]
