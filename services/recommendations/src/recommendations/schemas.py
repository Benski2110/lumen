"""Pydantic API models. `Plan` mirrors the audit service's plan; keep them in sync."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Term = Literal["spring", "summer", "fall"]


class PlannedTerm(BaseModel):
    term: Term
    year: int
    courses: list[str] = []


class CompletedCourse(BaseModel):
    course: str
    grade: str


class Plan(BaseModel):
    program: str
    catalog_year: str | None = None  # catalog edition; the audit service resolves it
    specialization: str | None = None
    placements: list[str] = []
    internship: Literal["separate", "combined"] = "separate"  # internship with the capstone or not
    completed: list[CompletedCourse] = []
    terms: list[PlannedTerm] = []


class TermRef(BaseModel):
    term: Term
    year: int


class AdviseRequest(BaseModel):
    plan: Plan
    term: TermRef  # the semester the mentor is filling
    question: str = Field(default="", max_length=500)  # interests, in the mentor's words
    limit: int = Field(default=4, ge=1, le=8)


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
