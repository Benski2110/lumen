"""Request and response models for the Audit API."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field

Term = Literal["spring", "summer", "fall", "winter", "summer_start", "summer_end"]
# How a term reads in a label ("Fall 2026", "Early summer 2027"); the last three are intersessions.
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


Severity = Literal["error", "warning", "info"]


class ExchangeOrigin(BaseModel):
    """The partner-university course an exchange (or transfer) entry stands for. Recorded for the
    student's profile and their mentor's approval; the audit ignores it."""

    code: str
    title: str = ""
    school: str = ""
    credits: float = 0


class CompletedCourse(BaseModel):
    course: str
    grade: str
    # Where the course was taken, when known (a transcript import records it). The audit ignores
    # these; they are kept so the planner can show history by semester.
    term: Term | None = None
    year: int | None = None
    title: str | None = None
    # Taken on exchange: `course` is the AUI course or slot it counts as (A56).
    exchange: ExchangeOrigin | None = None


class EarlierAttempt(BaseModel):
    """An attempt a later repeat replaced (a failed or withdrawn course taken again). Shown in
    the planner's history; the audit ignores it."""

    course: str
    grade: str
    term: Term | None = None
    year: int | None = None
    # Printed on the transcript without the "*" repeat mark: AUI still counts this grade in the
    # cumulative GPA (the frontend's GPA only, A62).
    in_gpa: bool = False


class PlannedTerm(BaseModel):
    term: Term
    year: int
    courses: list[str] = Field(default_factory=list, max_length=30)

    @property
    def label(self) -> str:
        return term_label(self.term, self.year)


class Plan(BaseModel):
    program: str
    # Catalog edition whose rules apply (the one in force when the student entered); none
    # means the oldest edition, for plans saved before editions existed.
    catalog_year: str | None = None
    specialization: str | None = None
    # The minor the student takes, by name (one of the program's minors). Recorded for the
    # plan and its export; its course rules are not checked yet.
    minor: str | None = None
    placements: list[str] = Field(default_factory=list, max_length=20)
    # Internship and capstone taken apart (internship in a summer, its course registered
    # in the fall after) or combined in one semester, 7 SCH with approval (A44).
    internship: Literal["separate", "combined"] = "separate"
    # Bounds a real plan never reaches (a four-year plan has about 45 courses in 8 to 12 semesters);
    # they keep one request from costing the solver or the service unbounded work.
    completed: list[CompletedCourse] = Field(default_factory=list, max_length=300)
    earlier_attempts: list[EarlierAttempt] = Field(default_factory=list, max_length=300)
    terms: list[PlannedTerm] = Field(default_factory=list, max_length=30)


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
    total_credits: int  # completed and planned degree credits, each course counted once
    earned_credits: int = 0  # from completed courses only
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


class TermRef(BaseModel):
    term: Term
    year: int


class PlanOptionsIn(BaseModel):
    start: TermRef | None = None  # required when the plan has no terms
    max_terms: int = Field(15, ge=1, le=30)
    allow_summer: bool = True
    overload: bool = False  # allow loads up to the overload ceiling (CGPA >= 3.00)
    time_limit: float = Field(10, gt=0, le=30)
    complete: bool = True  # repair: false fixes errors only, without filling requirements
    freeze: list[TermRef] = []  # terms under way: kept as they are, nothing is added to them


class PlanRequest(BaseModel):
    plan: Plan
    options: PlanOptionsIn = Field(default_factory=PlanOptionsIn)


class SwitchSpecialization(BaseModel):
    type: Literal["switch_specialization"]
    specialization: str


class FailCourse(BaseModel):
    """The course is failed in the term it is planned; it must be retaken later."""

    type: Literal["fail_course"]
    course: str


class DropCourse(BaseModel):
    """The student will not take this course."""

    type: Literal["drop_course"]
    course: str


class AddCourse(BaseModel):
    """The student wants this course, in a given term or wherever it fits."""

    type: Literal["add_course"]
    course: str
    term: TermRef | None = None


WhatIfChange = Annotated[
    SwitchSpecialization | FailCourse | DropCourse | AddCourse, Field(discriminator="type")
]


class WhatIfRequest(PlanRequest):
    changes: list[WhatIfChange] = Field(min_length=1, max_length=10)


class WhatIfResult(BaseModel):
    baseline: ValidationResult  # the plan as it stands
    scenario: PlanResult  # the plan repaired under the changes; diff is against baseline


class CourseOut(BaseModel):
    code: str
    title: str
    credits: int
    offered: list[Term]
    prereq: str | None
    coreqs: list[str]
    degree_credit: bool = True  # False for non-degree credit (FAS 0210)


class SpecializationOut(BaseModel):
    code: str
    title: str
    required: list[str] = Field(default_factory=list)  # courses every student of it must take


class DegreeOut(BaseModel):
    code: str
    title: str
    min_credits: int
    specializations: list[SpecializationOut]
    specialization_label: str = "Specialization"
    internship: str | None = None  # internship course, e.g. EGR4300 (A44)
    capstone: str | None = None  # the capstone it may be combined with, e.g. EGR4402
    minors: list[str] = Field(default_factory=list)  # minors open to the program, by name
    minor_required: bool = True  # false: setup does not wait for a minor to be chosen


class CatalogOut(BaseModel):
    year: str
    entry_years: list[int]  # first-year entry years (fall of) whose students follow this edition
    provisional: bool = (
        False  # built from a chart, not a published catalog (A75): chosen by hand only
    )
    degrees: list[DegreeOut]


class NeededRequest(BaseModel):
    plan: Plan
    term: TermRef | None = None  # semester to check readiness for; default: after the last


class NeededCourse(BaseModel):
    code: str
    title: str
    credits: int
    ready: bool  # prerequisites met by the target semester
    blockers: list[str]  # what is still missing, in words; empty when ready
    take_with: list[str]  # corequisites not yet taken: add them in the same semester


class NeededGroup(BaseModel):
    id: str
    name: str
    area: str
    kind: Literal["all", "choose", "open"]
    remaining_credits: int
    courses: list[NeededCourse]  # every course still required, or the options to choose from


class NeededResult(BaseModel):
    term: str  # label of the semester readiness was checked for
    groups: list[NeededGroup]  # unsatisfied requirements only
