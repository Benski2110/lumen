"""Request and response models for the Audit API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Term = Literal["spring", "summer", "fall"]
Severity = Literal["error", "warning", "info"]


class CompletedCourse(BaseModel):
    course: str
    grade: str


class PlannedTerm(BaseModel):
    term: Term
    year: int
    courses: list[str] = Field(default_factory=list)

    @property
    def label(self) -> str:
        return f"{self.term.capitalize()} {self.year}"


class Plan(BaseModel):
    program: str
    specialization: str | None = None
    placements: list[str] = Field(default_factory=list)
    completed: list[CompletedCourse] = Field(default_factory=list)
    terms: list[PlannedTerm] = Field(default_factory=list)


class Issue(BaseModel):
    code: str
    severity: Severity
    message: str
    course: str | None = None
    term: str | None = None


class GroupStatus(BaseModel):
    id: str
    name: str
    area: str
    required_credits: int
    earned_credits: int
    satisfied: bool
    courses: list[str]
    missing: list[str]
    note: str | None = None


class ValidationResult(BaseModel):
    valid: bool
    issues: list[Issue]
    total_credits: int
    requirements: list[GroupStatus]


class CourseOut(BaseModel):
    code: str
    title: str
    credits: int
    offered: list[Term]
    prereq: str | None
    coreqs: list[str]


class SpecializationOut(BaseModel):
    code: str
    title: str


class DegreeOut(BaseModel):
    code: str
    title: str
    min_credits: int
    specializations: list[SpecializationOut]
