"""The advisor conversation: grounded in the plan check and catalog text, honest when unsure."""

import datetime as dt

import pytest
from conftest import FakeAudit, FakeLLM
from fastapi.testclient import TestClient

from recommendations.api import app
from recommendations.chat import NO_MODEL, chat, course_facts, retrieve, today_facts
from recommendations.corpus import Chunk
from recommendations.embeddings import HashEmbedder
from recommendations.schemas import ChatRequest, Plan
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
COURSES = {
    "CSC2302": {"title": "Data Structures", "credits": 3, "prereq": "CSC1401", "coreqs": []},
    "CSC3351": {"title": "Operating Systems", "credits": 3, "prereq": "CSC2305", "coreqs": []},
    "CSC3374": {"title": "Advanced Programming", "credits": 3, "prereq": None, "coreqs": []},
}
TODAY = dt.date(2026, 10, 22)


@pytest.fixture
def parts(indexed, library):
    store, embedder = indexed
    return store, embedder, library


def ask(parts, llm, audit, *messages, plan=PLAN):
    msgs = [{"role": r, "content": c} for r, c in messages]
    req = ChatRequest(plan=plan, messages=msgs, today=TODAY)
    store, embedder, library = parts
    audit.courses = audit.courses or COURSES
    return chat(req, store, embedder, llm, audit, library)


def test_the_model_sees_the_plan_check_and_the_course_the_student_names(parts):
    llm = FakeLLM("If CSC2302 slips, CSC3351 moves too.")
    res = ask(parts, llm, FakeAudit([], check=CHECK), ("student", "I'm scared of failing CSC2302"))
    system, history = llm.chats[0]
    assert "Credits in the plan, completed and planned together: 48; the degree needs 134" in system
    assert "Bachelor of Science in Computer Science (BSCSC), 2023-2025 catalog edition" in system
    assert "CSC2302 Data Structures (3 SCH, 2023-2025 catalog): prerequisites: CSC1401." in system
    assert "Today is Thursday, October 22, 2026. Fall 2026 is the current semester" in system
    assert "CSC3351 requires CSC2302." in system  # problems
    assert "Computer Science Core (24 SCH left)" in system  # unmet requirements
    assert "Planned Spring 2027 (6 SCH): CSC2302, MTH2301" in system  # Lumen adds the credits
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
    assert "Credits in the plan" not in llm.chats[0][0]


def test_no_plan_answers_from_the_catalog_only(parts):
    llm = FakeLLM("CSC2302 covers data structures.")
    res = ask(parts, llm, FakeAudit([]), ("student", "What is CSC2302?"), plan=None)
    assert "No plan was shared." in llm.chats[0][0] and not res.plan_checked


def test_the_api_requires_the_last_message_to_be_the_students(make_advisor):
    app.state.advisor = make_advisor(FakeAudit([], courses=COURSES), FakeLLM("Sure."))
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
    assert "CSC3351 (Fall 2027)" in res.facts[-1]
    system = llm.chats[0][0]
    assert "KEY FACTS FOR THIS QUESTION (checked by Lumen)\nCSC2302 Data Structures" in system
    assert "If CSC2302 were failed or dropped" in system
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


def timing_check(plan):
    """CSC3351 needs CSC2305 (planned Spring 2027): it fails in Fall 2026, passes later."""
    issues = []
    for t in plan.terms:
        if "CSC3351" in t.courses and (t.term, t.year) == ("fall", 2026):
            issues.append(
                {
                    "severity": "error",
                    "code": "PREREQ_UNMET",
                    "message": "CSC3351 requires CSC2305.",
                    "course": "CSC3351",
                }
            )
    return {"valid": not issues, "issues": issues, "total_credits": 30, "requirements": []}


TIMING_PLAN = Plan(
    program="BSCSC",
    catalog_year="2025-2026",
    completed=[{"course": "CSC2302", "grade": "B+"}],
    terms=[
        {"term": "fall", "year": 2026, "courses": ["MTH2301"]},
        {"term": "spring", "year": 2027, "courses": ["CSC2305"]},
        {"term": "fall", "year": 2027, "courses": ["CSC3351"]},
    ],
)


def test_course_facts_give_the_prerequisites_and_the_earliest_semester():
    audit = FakeAudit([], check=timing_check, courses=COURSES)
    facts = course_facts("CSC3351", TIMING_PLAN, audit, "2025-2026")
    assert facts == [
        "CSC3351 Operating Systems (3 SCH, 2025-2026 catalog): prerequisites: CSC2305.",
        "CSC3351 is planned in Fall 2027.",
        "In Fall 2026 it would not be allowed: CSC3351 requires CSC2305.",
        "The earliest planned semester where its prerequisites are met is Spring 2027.",
    ]


def test_course_facts_for_a_completed_course_and_an_unknown_one():
    audit = FakeAudit([], check=timing_check, courses=COURSES)
    done = course_facts("CSC2302", TIMING_PLAN, audit, "2025-2026")
    assert done[-1] == "The student completed CSC2302 with grade B+."
    assert course_facts("CSC4999", TIMING_PLAN, audit, "2025-2026") == [
        "CSC4999 is not a course in the 2025-2026 catalog."
    ]
    assert len(course_facts("CSC3374", None, audit, "2025-2026")) == 1  # no plan: catalog only


def test_today_names_the_current_or_next_semester(library):
    now = today_facts(library, dt.date(2026, 10, 22))
    assert "Fall 2026 is the current semester; then Spring 2027." in now
    assert "Coming up in the next 30 days (academic calendar): October 22, 2026: Common" in now
    assert "November 2-17, 2026: Mandatory pre-registration for Spring 2027" in now
    coming, later = now.split("Later deadlines")  # December 4 is more than 30 days ahead
    assert "December 4" not in coming
    assert "December 4, 2026: Last day to withdraw from the University" in later
    assert "Last day to drop a course with a W" not in later  # already behind, or within 30 days
    between = today_facts(library, dt.date(2026, 12, 30))
    assert "Spring 2027 is the next semester; then Summer 2027." in between
    assert "does not cover today" in today_facts(library, dt.date(2031, 1, 1))


def test_each_kind_is_searched_in_its_own_place(parts):
    store, embedder, library = parts
    vector = embedder.embed_query("repeat a course retake grade policy computer science core")
    hits = retrieve(store, vector, ["CSC2302"], "2023-2025", library, "BSCSC", TODAY)
    assert hits[0].chunk.code == "CSC2302" and hits[0].chunk.edition == "2023-2025"
    for h in hits:
        c = h.chunk
        if c.kind in ("course", "program"):
            assert c.edition == "2023-2025"
        if c.kind == "program":
            assert c.code == "BSCSC"
        if c.kind == "rule":
            assert c.edition == "2025-2026"  # the catalog in force, for everyone (A64)


def test_a_calendar_question_gets_the_current_and_next_semesters(library):
    store, embedder = MemoryStore(), HashEmbedder()
    chunks = [
        Chunk(
            "",
            f"Academic calendar, {n}",
            0,
            None,
            f"Last day to withdraw {n}",
            "calendar",
            n,
            "AUI Academic Calendar",
            f"calendar:{n}",
        )
        for n in ("Fall 2026", "Spring 2027", "Summer 2027")
    ]
    chunks.append(
        Chunk("", "Grading", 0, 99, "Grades and points", "rule", "2025-2026", "Cat", "rule:x")
    )
    store.sync(chunks, embedder)
    vector = embedder.embed_query("Last day to withdraw Summer 2027")
    hits = retrieve(store, vector, [], "2025-2026", library, None, TODAY)
    assert {h.chunk.edition for h in hits if h.chunk.kind == "calendar"} == {
        "Fall 2026",
        "Spring 2027",
    }


def test_sources_list_the_regulation_pages_the_reply_cites(parts):
    llm = FakeLLM("You may repeat a course only once (catalog p. 105).")
    res = ask(parts, llm, FakeAudit([]), ("student", "Can I repeat a course I passed with a C?"))
    rules = [s for s in res.sources if not s.code]
    assert rules and all(s.page == 105 for s in rules)
    assert rules[0].document == "AUI Academic Catalog 2026"


def test_a_course_named_by_its_title_gets_key_facts(parts, library):
    assert library.courses_named("Can I move Database Systems later?", "2023-2025") == ["CSC3326"]
    assert library.courses_named("I need an internship", "2023-2025") == []  # too generic
    llm = FakeLLM("ok")
    audit = FakeAudit([], courses={"CSC2302": COURSES["CSC2302"]})
    ask(parts, llm, audit, ("student", "Is Data Structures hard?"))
    assert "CSC2302 Data Structures (3 SCH, 2023-2025 catalog)" in llm.chats[0][0]


def test_the_program_overview_comes_with_its_rules(parts):
    store, embedder, library = parts
    vector = embedder.embed_query("Which thematic areas could I have picked?")
    hits = retrieve(store, vector, [], "2023-2025", library, "BSEMS", TODAY)
    assert "program:2023-2025:BSEMS:overview" in {h.chunk.id for h in hits}
    vector = embedder.embed_query("Advanced Computer Science specialization courses")
    hits = retrieve(store, vector, [], "2025-2026", library, None, TODAY)
    programs = {h.chunk.code for h in hits if h.chunk.kind == "program"}
    overviews = {h.chunk.code for h in hits if h.chunk.id.endswith(":overview")}
    assert programs and programs == overviews


def test_the_handbook_is_searched_whatever_the_edition_and_cited_by_its_own_pages(parts):
    store, embedder, library = parts
    question = "how many absences before I am withdrawn from a class"
    hits = retrieve(store, embedder.embed_query(question), [], "2023-2025", library, None, TODAY)
    handbook = [h.chunk for h in hits if h.chunk.kind == "handbook"]
    assert handbook and {c.edition for c in handbook} == {"2026-2027"}

    page = handbook[0].page
    llm = FakeLLM(f"Here is what applies (student handbook p. {page}).")
    res = ask(parts, llm, FakeAudit([]), ("student", question))
    system, _ = llm.chats[0]
    assert "AUI STUDENT HANDBOOK" in system and "AUI Student Handbook 2026-2027, p. " in system
    cited = [s for s in res.sources if s.document == "AUI Student Handbook 2026-2027"]
    assert cited and all(s.page == page for s in cited)
    # A page the reply gives as the handbook's is not also cited as the catalog's.
    assert not [s for s in res.sources if s.document == "AUI Academic Catalog 2026"]


def test_a_provisional_edition_is_not_read_but_its_plans_are_answered_from_the_newest(library):
    # 2026-2027 is built from a chart, not a catalog (A75): no passages, but its codes are known and
    # a plan on it is answered from the newest published edition, never the oldest.
    assert "2026-2027" not in library.editions
    assert library.provisional == ["2026-2027"]
    assert "FLA1301" in library.codes
    assert library.edition_of("2026-2027") == library.newest
    assert library.edition_of("2023-2025") == "2023-2025"
    assert library.edition_of(None) == library.editions[0]


def test_a_plan_with_intersessions_is_read_and_named_plainly(parts):
    plan = {
        **PLAN,
        "terms": [
            {"term": "winter", "year": 2027, "courses": ["CSC3351"]},
            {"term": "summer_start", "year": 2027, "courses": ["CSC3374"]},
            {"term": "summer_end", "year": 2027, "courses": []},
            *PLAN["terms"],
        ],
    }
    llm = FakeLLM("ok")
    res = ask(
        parts, llm, FakeAudit([], check=CHECK), ("student", "Tell me about CSC3351"), plan=plan
    )
    system, _ = llm.chats[0]
    assert res.plan_checked
    assert "Planned Winter 2027 (3 SCH): CSC3351" in system
    assert "Planned Early summer 2027 (3 SCH): CSC3374" in system
    # The order is the calendar's: winter and early summer are read before the spring that follows.
    assert system.index("Planned Winter 2027") < system.index("Planned Spring 2027")
    assert system.index("Planned Spring 2027") < system.index("Planned Early summer 2027")
