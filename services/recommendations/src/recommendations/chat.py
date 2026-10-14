"""The advisor conversation: a student talks about their plan and their worries.

Each answer is grounded in two things the service can vouch for, given to the model as
context: the student's plan as the audit service checks it (credits, problems, unmet
requirements, expected graduation) and the catalog descriptions closest to the latest
message (with any course the student names). The model is told to answer only from them
and to say when a question needs a rule Lumen does not have (retakes, probation, fees),
pointing the student to their mentor instead of guessing.

The reply is plain text and untrusted: a course code it names that is not in the catalog
gets a visible note. Without the model, the reply says so and offers the plan facts.
"""

from __future__ import annotations

import logging
import re

from recommendations.audit_client import Audit, AuditUnavailable
from recommendations.embeddings import Embedder
from recommendations.llm import LLM, LLMUnavailable
from recommendations.schemas import ChatRequest, ChatResponse, ChatSource, Plan
from recommendations.store import Hit, VectorStore

log = logging.getLogger("recommendations.chat")

COURSE_CODE = re.compile(r"\b([A-Z]{3})\s?(\d{4})\b")
HISTORY = 8  # most recent messages sent to the model; older ones are dropped
SOURCES = 4  # catalog descriptions given as context
EXCERPT_CHARS = 400
TERMS = ("spring", "summer", "fall")

SYSTEM = (
    "You are Lumen's academic advisor for Al Akhawayn University students, working alongside "
    "their peer mentor. Be warm, calm and brief: at most about 120 words, plain sentences, no "
    "headings. Answer ONLY from the student's plan facts and the catalog excerpts below. "
    "Name courses by their code. Never invent a course, a rule, a grade policy, a date or a "
    "fee. If the question needs a rule that is not below (for example retakes, probation, "
    "GPA, withdrawal, fees or deadlines), say that Lumen does not have that rule and suggest "
    "asking their peer mentor or an official AUI advisor. If the student sounds worried, "
    "acknowledge it in one short sentence first. When a KEY FACT below says what failing or "
    "dropping a course would change, tell the student exactly those courses. You may suggest "
    "the planner's What-If tab to see how a failed or dropped course changes the plan."
)

NO_MODEL = (
    "The AI advisor isn't available right now, so I can't answer in my own words. "
    "You can still share this conversation with your mentor."
)


def _codes(text: str) -> list[str]:
    return list(dict.fromkeys(a + b for a, b in COURSE_CODE.findall(text.upper())))


def _sort_key(t) -> tuple[int, int]:
    return (t.year, TERMS.index(t.term))


def plan_facts(plan: Plan, check: dict | None) -> str:
    """The plan in a few lines, as the audit service sees it."""
    lines = [f"Program: {plan.program}"]
    lines.append(f"Specialization: {plan.specialization or 'not chosen yet'}")
    if plan.catalog_year:
        lines.append(f"Catalog edition: {plan.catalog_year}")
    done = [c.course for c in plan.completed]
    if done:
        lines.append(f"Completed courses: {', '.join(done)}")
    terms = sorted((t for t in plan.terms if t.courses), key=_sort_key)
    for t in terms:
        lines.append(f"Planned {t.term.capitalize()} {t.year}: {', '.join(t.courses)}")
    if terms:
        last = terms[-1]
        lines.append(f"Last planned semester: {last.term.capitalize()} {last.year}")
    else:
        lines.append("No semesters planned yet.")
    if plan.internship == "combined":
        lines.append("Internship and capstone: combined in one semester")
    if check is None:
        return "\n".join(lines)
    required = sum(r["required_credits"] for r in check.get("requirements", []))
    lines.append(f"Credits completed and planned: {check['total_credits']} of {required}")
    errors = [i["message"] for i in check["issues"] if i["severity"] == "error"]
    lines.append("Problems in the plan: " + ("; ".join(errors[:6]) if errors else "none"))
    unmet = [
        f"{r['name']} ({r['required_credits'] - r['earned_credits']} SCH left)"
        for r in check.get("requirements", [])
        if not r["satisfied"]
    ]
    if unmet:
        lines.append("Requirements not yet covered by the plan: " + "; ".join(unmet[:12]))
    return "\n".join(lines)


def _without(plan: Plan, code: str) -> Plan:
    out = plan.model_copy(deep=True)
    out.completed = [c for c in out.completed if c.course != code]
    for t in out.terms:
        t.courses = [c for c in t.courses if c != code]
    return out


def impact(plan: Plan, code: str, audit: Audit) -> str | None:
    """What failing or dropping `code` would break: the plan's courses that would lose a
    prerequisite or corequisite, found by checking the plan without it."""
    in_plan = {c.course for c in plan.completed} | {c for t in plan.terms for c in t.courses}
    if code not in in_plan:
        return None
    check = audit.check(_without(plan, code))
    hit = [
        f"{i['course']} ({i['term']})" if i.get("term") else i["course"]
        for i in check["issues"]
        if i["severity"] == "error"
        and i["code"] in ("PREREQ_UNMET", "COREQ_UNMET")
        and i.get("course")
        and code in i["message"]
    ]
    hit = list(dict.fromkeys(hit))
    if not hit:
        return f"If {code} were failed or dropped, no other course in the plan depends on it."
    return (
        f"If {code} were failed or dropped, these planned courses would lose a prerequisite "
        f"and would have to move later until it is passed: {', '.join(hit)}."
    )


def _excerpt(hit: Hit) -> str:
    c = hit.chunk
    body = c.text.removeprefix(f"{c.title}.").strip()
    if len(body) > EXCERPT_CHARS:
        body = body[:EXCERPT_CHARS].rsplit(" ", 1)[0] + "…"
    return f"{c.code} {c.title} ({c.credits} SCH, catalog p. {c.page}): {body}"


def _context(facts: str | None, key: list[str], hits: list[Hit]) -> str:
    parts = []
    if key:
        parts.append("KEY FACTS FOR THIS QUESTION\n" + "\n".join(key))
    parts.append("STUDENT'S PLAN\n" + facts if facts else "No plan was shared.")
    if hits:
        parts.append("CATALOG EXCERPTS\n" + "\n".join(_excerpt(h) for h in hits))
    return "\n\n".join(parts)


def chat(
    req: ChatRequest,
    store: VectorStore,
    embedder: Embedder,
    llm: LLM,
    audit: Audit,
    catalog_codes: set[str],
) -> ChatResponse:
    """Answer the student's latest message; `catalog_codes` are every course in the catalog."""
    question = req.messages[-1].content.strip()
    # Courses named in the student's recent messages, latest first: a follow-up such as
    # "can I retake it?" is still about the course named before.
    recent = [m.content for m in req.messages[-HISTORY:] if m.role == "student"]
    named = list(dict.fromkeys(code for text in reversed(recent) for code in _codes(text)))[:3]

    check = None
    facts = None
    key: list[str] = []  # what Lumen checked for the courses in question, shown with the reply
    if req.plan is not None:
        try:
            check = audit.check(req.plan)
            facts = plan_facts(req.plan, check)
            key = [e for e in (impact(req.plan, code, audit) for code in named) if e]
        except AuditUnavailable as e:
            log.warning("Audit unavailable; answering without the plan check: %s", e)
            facts = plan_facts(req.plan, None)

    # Courses the student names come first, then the descriptions nearest the question.
    vector = embedder.embed_query(question)
    hits = store.search(vector, set(named), len(named)) if named else []
    for h in store.search(vector, None, SOURCES):
        if len(hits) >= SOURCES + len(named):
            break
        if h.chunk.code not in {x.chunk.code for x in hits}:
            hits.append(h)
    sources = [ChatSource(code=h.chunk.code, title=h.chunk.title, page=h.chunk.page) for h in hits]

    history = [
        {"role": "user" if m.role == "student" else "assistant", "content": m.content}
        for m in req.messages[-HISTORY:]
    ]
    try:
        reply = llm.chat(f"{SYSTEM}\n\n{_context(facts, key, hits)}", history).strip()
    except LLMUnavailable as e:
        log.warning("Model unavailable for chat: %s", e)
        return ChatResponse(
            reply=NO_MODEL,
            facts=key,
            sources=sources,
            llm_used=False,
            plan_checked=check is not None,
        )

    # A code the model names that is not in the catalog may be made up: say so.
    unknown = [c for c in _codes(reply) if c not in catalog_codes]
    if unknown:
        reply += (
            f"\n\n(Note: {', '.join(unknown)} is not a course in Lumen's catalog; please check "
            "with your mentor.)"
        )
    # Only the catalog pages the conversation is about: courses named by either side.
    about = set(_codes(reply)) | set(named)
    return ChatResponse(
        reply=reply,
        facts=key,
        sources=[s for s in sources if s.code in about],
        llm_used=True,
        plan_checked=check is not None,
    )
