"""Stage 1 of the audit engine: rule validation of a student's plan.

Errors make a plan invalid (unmet prerequisites, unknown courses, overloads).
Warnings flag things a mentor should look at but that do not block a partial
plan (unmet degree requirements, light terms, terms needing load approval).
"""

from __future__ import annotations

from audit.catalog import TERMS, Catalog, Degree, Group
from audit.requirements import PASSING_GRADE, StudentContext, meets_grade, unmet
from audit.schemas import GroupStatus, Issue, Plan, PlannedTerm, ValidationResult


def _term_key(t: PlannedTerm) -> tuple[int, int]:
    return (t.year, TERMS.index(t.term))


def _passes(grade: str | None) -> bool:
    try:
        return meets_grade(grade, PASSING_GRADE)
    except ValueError:
        return False


def validate_plan(catalog: Catalog, plan: Plan) -> ValidationResult:
    issues: list[Issue] = []

    def flag(code, severity, message, course=None, term=None) -> None:
        issues.append(
            Issue(code=code, severity=severity, message=message, course=course, term=term)
        )

    def result(total_credits=0, requirements=()) -> ValidationResult:
        return ValidationResult(
            valid=not any(i.severity == "error" for i in issues),
            issues=issues,
            total_credits=total_credits,
            requirements=list(requirements),
        )

    degree = catalog.degrees.get(plan.program)
    if degree is None:
        flag("UNKNOWN_PROGRAM", "error", f"Program {plan.program} is not in the catalog.")
        return result()

    groups = list(degree.groups)
    if plan.specialization:
        spec = degree.specializations.get(plan.specialization)
        if spec is None:
            flag(
                "UNKNOWN_SPECIALIZATION",
                "error",
                f"{plan.specialization} is not a specialization of {degree.code}.",
            )
            return result()
        groups += spec.groups
    elif degree.specializations:
        flag(
            "NO_SPECIALIZATION",
            "warning",
            f"No specialization chosen; options: {', '.join(degree.specializations)}.",
        )

    history: dict[str, str | None] = {}
    credits_earned = 0
    for done in plan.completed:
        course = catalog.courses.get(done.course)
        if course is None:
            flag("UNKNOWN_COURSE", "error", f"{done.course} is not in the catalog.", done.course)
            continue
        try:
            passed = meets_grade(done.grade, PASSING_GRADE)
        except ValueError as e:
            flag("INVALID_GRADE", "error", f"{done.course}: {e}.", done.course)
            continue
        history[done.course] = done.grade
        if passed and course.degree_credit:
            credits_earned += course.credits

    placements = frozenset(plan.placements)
    seen_terms: set[tuple[int, int]] = set()

    for term in sorted(plan.terms, key=_term_key):
        if _term_key(term) in seen_terms:
            flag(
                "DUPLICATE_TERM", "error", f"{term.label} appears more than once.", term=term.label
            )
            continue
        seen_terms.add(_term_key(term))

        current = frozenset(term.courses)
        ctx = StudentContext(
            history=dict(history),
            current=current,
            placements=placements,
            credits_earned=credits_earned,
        )
        term_load = 0
        term_degree_credits = 0

        for code in term.courses:
            course = catalog.courses.get(code)
            if course is None:
                flag("UNKNOWN_COURSE", "error", f"{code} is not in the catalog.", code, term.label)
                continue
            term_load += course.credits
            if course.degree_credit:
                term_degree_credits += course.credits

            if code in history and _passes(history[code]):
                flag(
                    "DUPLICATE_COURSE",
                    "warning",
                    f"{code} is already completed or planned in an earlier semester.",
                    code,
                    term.label,
                )
            if term.term not in course.offered:
                flag(
                    "NOT_OFFERED",
                    "warning",
                    f"{code} is not normally offered in {term.term}.",
                    code,
                    term.label,
                )
            if course.prereq and (missing := unmet(course.prereq, ctx)):
                flag(
                    "PREREQ_UNMET",
                    "error",
                    f"{code} requires {'; '.join(missing)}.",
                    code,
                    term.label,
                )
            for coreq in course.coreqs:
                if coreq not in current and coreq not in history:
                    flag(
                        "COREQ_UNMET",
                        "error",
                        f"{code} must be taken with {coreq}.",
                        code,
                        term.label,
                    )

        bounds = degree.term_credits.get(term.term)
        if bounds and term_load > bounds.overload_max:
            flag(
                "CREDIT_OVERLOAD",
                "error",
                f"{term_load} credits exceeds the {bounds.overload_max}-credit maximum.",
                term=term.label,
            )
        elif bounds and term_load > bounds.max:
            flag(
                "CREDIT_OVERLOAD_APPROVAL",
                "warning",
                f"{term_load} credits is above the normal {bounds.max}-credit load and needs "
                "a CGPA of 3.00 or approval.",
                term=term.label,
            )
        elif bounds and term.courses and term_load < bounds.min:
            flag(
                "CREDIT_UNDERLOAD",
                "warning",
                f"{term_load} credits is below the {bounds.min}-credit minimum.",
                term=term.label,
            )

        credits_earned += term_degree_credits
        for code in term.courses:
            if code in catalog.courses:
                history[code] = None

    passed_codes = [c for c, grade in history.items() if _passes(grade)]
    statuses = allocate(catalog, groups, passed_codes, placements)
    for status in statuses:
        if status.satisfied:
            continue
        if status.missing:
            message = f"{status.name}: missing {', '.join(status.missing)}."
        else:
            message = (
                f"{status.name}: {status.earned_credits} of {status.required_credits} "
                "credits planned."
            )
        flag("REQUIREMENT_UNMET", "warning", message)

    if credits_earned < degree.min_credits:
        flag(
            "CREDITS_SHORT",
            "warning",
            f"Plan totals {credits_earned} degree credits; {degree.code} requires "
            f"{degree.min_credits}.",
        )

    return result(credits_earned, statuses)


def allocate(
    catalog: Catalog, groups: list[Group], passed: list[str], placements: frozenset[str]
) -> list[GroupStatus]:
    """Assign each passed course to at most one requirement group.

    A course may not count towards two requirements (catalog p. 195). Groups are
    filled most-specific first: fixed lists, then choice lists, then pattern-based
    electives, then open credit (minor, free electives). The greedy order matches
    how an advisor reads a transcript but is not guaranteed optimal when choice
    lists overlap.
    """
    passed_set = set(passed)
    used: set[str] = set()
    statuses: dict[str, GroupStatus] = {}

    def credits(code: str) -> int:
        course = catalog.courses[code]
        return course.credits if course.degree_credit else 0

    def order(g: Group) -> int:
        if g.kind == "all":
            return 0
        if g.kind == "choose" and not g.pattern:
            return 1
        return 2 if g.kind == "choose" else 3

    for group in sorted(groups, key=order):
        waived = group.waived_by is not None and group.waived_by in placements
        if group.kind == "all":
            taken = [c for c in group.courses if c in passed_set and c not in used]
            missing = [c for c in group.courses if c not in passed_set]
            earned = sum(credits(c) for c in taken)
            satisfied = waived or not missing
        else:
            candidates = [c for c in group.courses if c in passed_set]
            if group.pattern:
                candidates += [c for c in passed if group.pattern.match(c)]
            if group.kind == "open":
                candidates = [c for c in passed if catalog.courses[c].degree_credit]
            taken, earned = [], 0
            for code in dict.fromkeys(candidates):
                if earned >= group.credits:
                    break
                if code in used or credits(code) == 0:
                    continue
                taken.append(code)
                earned += credits(code)
            missing = []
            satisfied = waived or earned >= group.credits
        used.update(taken)
        statuses[group.id] = GroupStatus(
            id=group.id,
            name=group.name,
            area=group.area,
            required_credits=group.credits,
            earned_credits=earned,
            satisfied=satisfied,
            courses=taken,
            missing=[] if waived else missing,
            note=group.note,
        )

    return [statuses[g.id] for g in groups]


def degree_total(degree: Degree, specialization: str | None) -> int:
    groups = list(degree.groups)
    if specialization and specialization in degree.specializations:
        groups += degree.specializations[specialization].groups
    return sum(g.credits for g in groups)
