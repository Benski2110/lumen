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


class PlanChange(BaseModel):
    course: str
    kind: Literal["added", "removed", "moved"]
    before: str | None = None  # term label in the original plan
    after: str | None = None  # term label in the new plan


class PlanResult(BaseModel):
    # optimal: best plan found and proven; feasible: valid plan, time limit hit before
    # proof; infeasible: no plan meets the rules; unknown: time limit hit, no plan.
    status: Literal["optimal", "feasible", "infeasible", "unknown"]
    plan: Plan | None = None
    validation: ValidationResult | None = None
    changes: list[PlanChange] = Field(default_factory=list)
    message: str | None = None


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
