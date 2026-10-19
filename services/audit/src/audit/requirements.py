"""AND/OR requirement expression trees attached to each course."""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field

# AUI letter grades, lowest to highest. A+ appears on AUI transcripts though the catalog
# page is not cited yet (A23).
GRADE_SCALE = ["F", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+"]
# D and D+ earn their credits (CREDIT_GRADE) but do not satisfy a requirement or a
# prerequisite until the course is retaken; C- and above do (PASSING_GRADE). A retake adds
# no credits a second time (A24).
CREDIT_GRADE = "D"
PASSING_GRADE = "C-"
# Non-letter grades. P (pass/fail courses such as FYE) passes but meets no letter-grade
# minimum; NRP fails; W, WF and WP (withdrawals, A23) earn nothing, so the course is still needed.
# TR (transfer credit, from exchange) is only granted for C- or better, so it passes like P (A55).
PASS_FAIL = {"P": True, "TR": True, "NRP": False, "W": False, "WF": False, "WP": False}

# Student classification by semester credit hours earned (catalog 2024-2025, p. 115).
CLASSIFICATIONS = {"sophomore": 30, "junior": 60, "senior": 90}


def grade_rank(grade: str) -> int:
    try:
        return GRADE_SCALE.index(grade.strip().upper())
    except ValueError:
        raise ValueError(f"unknown grade {grade!r}") from None


def meets_grade(grade: str | None, minimum: str) -> bool:
    """A `None` grade means the course is planned, not yet taken; we assume it passes."""
    if grade is None:
        return True
    grade = grade.strip().upper()
    if grade in PASS_FAIL:
        return PASS_FAIL[grade] and minimum in (CREDIT_GRADE, PASSING_GRADE)
    return grade_rank(grade) >= grade_rank(minimum)


def earns_credit(grade: str | None) -> bool:
    """Whether the grade gives the course's credits (D and D+ do, though they must be retaken)."""
    return meets_grade(grade, CREDIT_GRADE)


@dataclass(frozen=True)
class CourseReq:
    code: str
    min_grade: str | None = None
    concurrent: bool = False


@dataclass(frozen=True)
class PlacementReq:
    key: str


@dataclass(frozen=True)
class MinCreditsReq:
    credits: int
    label: str | None = None


@dataclass(frozen=True)
class AllOf:
    items: tuple[Requirement, ...]


@dataclass(frozen=True)
class AnyOf:
    items: tuple[Requirement, ...]


Requirement = CourseReq | PlacementReq | MinCreditsReq | AllOf | AnyOf


@dataclass
class StudentContext:
    """What a student has at the start of a given term.

    `history` maps course code to grade for terms before this one (None = planned).
    `current` holds the courses being taken in this term.
    `credits_earned` counts degree credits from earlier terms (planned ones included).
    """

    history: Mapping[str, str | None] = field(default_factory=dict)
    current: frozenset[str] = frozenset()
    placements: frozenset[str] = frozenset()
    credits_earned: int = 0


_KINDS = {"course", "placement", "classification", "min_credits", "all", "any"}


def parse(raw: object) -> Requirement:
    if not isinstance(raw, dict) or len(raw.keys() & _KINDS) != 1:
        raise ValueError(f"invalid requirement expression: {raw!r}")
    if "classification" in raw:
        label = str(raw["classification"]).lower()
        if label not in CLASSIFICATIONS:
            raise ValueError(f"unknown classification {label!r}")
        return MinCreditsReq(CLASSIFICATIONS[label], label)
    if "min_credits" in raw:
        return MinCreditsReq(int(raw["min_credits"]))
    if "all" in raw:
        return AllOf(tuple(parse(item) for item in raw["all"]))
    if "any" in raw:
        return AnyOf(tuple(parse(item) for item in raw["any"]))
    if "placement" in raw:
        return PlacementReq(str(raw["placement"]))
    min_grade = raw.get("min_grade")
    if min_grade is not None:
        grade_rank(min_grade)
    return CourseReq(str(raw["course"]), min_grade, bool(raw.get("concurrent", False)))


def describe(req: Requirement) -> str:
    match req:
        case CourseReq(code, min_grade, concurrent):
            text = code
            if min_grade:
                text += f" (min {min_grade})"
            if concurrent:
                text += " (may be concurrent)"
            return text
        case PlacementReq(key):
            return f"placement {key}"
        case MinCreditsReq(credits, label):
            if label:
                return f"{label.capitalize()} classification ({credits}+ credits)"
            return f"{credits}+ credits earned"
        case AllOf(items):
            return "(" + " and ".join(describe(i) for i in items) + ")"
        case AnyOf(items):
            return "(" + " or ".join(describe(i) for i in items) + ")"


def unmet(req: Requirement, ctx: StudentContext) -> list[str]:
    """Return human-readable descriptions of what is missing; empty means satisfied."""
    match req:
        case CourseReq(code, min_grade, concurrent):
            if code in ctx.history and meets_grade(ctx.history[code], min_grade or PASSING_GRADE):
                return []
            if concurrent and code in ctx.current:
                return []
            return [describe(req)]
        case PlacementReq(key):
            return [] if key in ctx.placements else [describe(req)]
        case MinCreditsReq(credits):
            return [] if ctx.credits_earned >= credits else [describe(req)]
        case AllOf(items):
            return [msg for item in items for msg in unmet(item, ctx)]
        case AnyOf(items):
            if any(not unmet(item, ctx) for item in items):
                return []
            return ["one of " + describe(req)]


def course_refs(req: Requirement) -> Iterator[CourseReq]:
    match req:
        case CourseReq():
            yield req
        case AllOf(items) | AnyOf(items):
            for item in items:
                yield from course_refs(item)
        case PlacementReq() | MinCreditsReq():
            return
