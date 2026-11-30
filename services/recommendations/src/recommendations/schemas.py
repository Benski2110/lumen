"""Pydantic API models. `Plan` mirrors the audit service's plan; keep them in sync."""

from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator

from recommendations.guard import clean_text

Term = Literal["spring", "summer", "fall", "winter", "summer_start", "summer_end"]
# Intersessions (winter, both ends of the summer) have their own names and sit in time between
# the semesters; kept in step with the audit service's terms.
TERM_ORDER = ("winter", "spring", "summer_start", "summer", "summer_end", "fall")
TERM_NAMES = {
    "spring": "Spring",
    "summer": "Summer",
    "fall": "Fall",
    "winter": "Winter",
    "summer_start": "Early summer",
    "summer_end": "Late summer",
}


def term_label(term: str, year: int) -> str:
    return f"{TERM_NAMES[term]} {year}"


# Everything of the plan that reaches the model's prompt is a short code, never free text, so a
# field cannot carry an instruction (A67): a course code, a grade, a program or specialization
# code, an edition. The audit service checks them against the catalog afterwards.
Code = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2,6}\d{1,4}$")]
Grade = Annotated[str, StringConstraints(pattern=r"^[A-Za-z][A-Za-z+-]{0,3}$")]
Token = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.-]{1,40}$")]
Edition = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{4}$")]


class PlannedTerm(BaseModel):
    term: Term
    year: int = Field(ge=1990, le=2100)
    courses: list[Code] = Field(default=[], max_length=30)


class CompletedCourse(BaseModel):
    course: Code
    grade: Grade


class Plan(BaseModel):
    program: Token
    catalog_year: Edition | None = None  # catalog edition; the audit service resolves it
    specialization: Token | None = None
    placements: list[Token] = Field(default=[], max_length=20)
    internship: Literal["separate", "combined"] = "separate"  # internship with the capstone or not
    completed: list[CompletedCourse] = Field(default=[], max_length=300)
    terms: list[PlannedTerm] = Field(default=[], max_length=30)


class TermRef(BaseModel):
    term: Term
    year: int


class AdviseRequest(BaseModel):
    plan: Plan
    term: TermRef  # the semester the mentor is filling
    question: str = Field(default="", max_length=500)  # interests, in the mentor's words
    limit: int = Field(default=4, ge=1, le=8)

    _clean = field_validator("question")(lambda v: clean_text(v))


class Source(BaseModel):
    catalog: str
    page: int  # catalog page the description comes from
    excerpt: str


class Recommendation(BaseModel):
    code: str
    title: str
    credits: int
    area: str  # the requirement group it would count toward
    reason: str
    take_with: list[str]  # corequisites to add in the same semester
    score: float  # similarity to the question, 0-1
    source: Source


class Dropped(BaseModel):
    code: str
    reason: str


class AdviseResponse(BaseModel):
    term: str
    summary: str | None
    recommendations: list[Recommendation]
    dropped: list[Dropped]  # picks the audit check rejected
    llm_used: bool  # False: ranked by similarity with templated reasons
    audit_checked: bool
    message: str | None = None


class Status(BaseModel):
    chunks: int
    embed_model: str
    llm_model: str
    llm_available: bool


class ChatMessage(BaseModel):
    role: Literal["student", "advisor"]
    content: str = Field(min_length=1, max_length=2000)

    # Invisible and control characters can hide an instruction from a reader (A67).
    _clean = field_validator("content")(lambda v: clean_text(v))


class ChatRequest(BaseModel):
    """A conversation about the student's plan; the last message is the student's."""

    plan: Plan | None = None  # without a plan the advisor answers from the catalog only
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    today: date | None = None  # for tests and the accuracy set; the server's date otherwise


class ChatSource(BaseModel):
    code: str  # course or program code; empty for a regulation or the calendar
    title: str
    page: int | None  # catalog page, when the passage has one
    document: str  # e.g. "AUI Academic Catalog 2026", "AUI Academic Calendar 2026-2027 (V9)"


class ChatResponse(BaseModel):
    reply: str
    # What Lumen checked itself for the courses in question (e.g. what failing one would
    # push back), shown with the reply whatever the model wrote.
    facts: list[str] = []
    sources: list[ChatSource]
    llm_used: bool  # False: the model is unavailable and the reply says so
    plan_checked: bool  # the plan's facts came from the audit service
