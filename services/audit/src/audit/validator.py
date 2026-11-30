"""Stage 1 of the audit engine: rule validation of a student's plan.

Errors make a plan invalid (unmet prerequisites, unknown courses, overloads).
Warnings flag things a mentor should look at but that do not block a partial
plan (unmet degree requirements, light terms, terms needing load approval).
Info notes are preferences only (fewer than three core courses in a semester).
"""

from __future__ import annotations

from audit.catalog import INTERSESSIONS, TERM_ORDER, Catalog, Degree, Group, degree_groups
from audit.requirements import (
    PASSING_GRADE,
    StudentContext,
    earns_credit,
    grade_rank,
    meets_grade,
    unmet,
)
from audit.schemas import GroupStatus, Issue, Plan, PlannedTerm, ValidationResult

# Areas that are not the major: everything else counts as a core course (A42).
NON_CORE_AREAS = frozenset({"General Education", "Minor", "Free Electives"})
PASS_FAIL_ELECTIVES = 1  # free electives a student may take pass/fail (A49)


def core_courses(catalog: Catalog, groups: list[Group]) -> frozenset[str]:
    """Courses of the major (core, mathematics and sciences, specialization) for `groups`.

    Specialization slots (SPEC*) always count, also before a specialization is chosen.
    """
    codes = {c for c, k in catalog.courses.items() if k.placeholder and c.startswith("SPEC")}
    for group in groups:
        if group.area in NON_CORE_AREAS:
            continue
        codes.update(group.courses)
        if group.pattern:
            codes.update(c for c in catalog.courses if group.pattern.match(c))
    return frozenset(codes)


def _term_key(t: PlannedTerm) -> tuple[int, int]:
    return (t.year, TERM_ORDER.index(t.term))


def _better(new: str | None, old: str | None) -> bool:
    """Whether `new` is a higher grade than `old` (a planned course, grade None, is highest)."""
    if old is None:
        return False
    if new is None:
        return True
    try:
        return grade_rank(new) > grade_rank(old)
    except ValueError:  # P, NRP, W: the later entry stands
        return True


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

    earned = 0

    def result(total_credits=0, requirements=()) -> ValidationResult:
        return ValidationResult(
            valid=not any(i.severity == "error" for i in issues),
            issues=issues,
            total_credits=total_credits,
            earned_credits=earned,
            requirements=list(requirements),
        )

    degree = catalog.degrees.get(plan.program)
    if degree is None:
        flag("UNKNOWN_PROGRAM", "error", f"Program {plan.program} is not in the catalog.")
        return result()

    groups = degree_groups(catalog, degree, plan.minor)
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
    if plan.minor is not None and plan.minor not in degree.minors:
        flag(
            "UNKNOWN_MINOR",
            "warning",
            f"{plan.minor} is not a minor open to {degree.code}.",
        )

    history: dict[str, str | None] = {}
    # Courses whose credits are already counted. A D or D+ earns them, so a retake of that
    # course adds none (A24).
    credited: set[str] = set()
    credits_earned = 0
    for done in plan.completed:
        course = catalog.courses.get(done.course)
        if course is None:
            flag("UNKNOWN_COURSE", "error", f"{done.course} is not in the catalog.", done.course)
            continue
        try:
            earned = earns_credit(done.grade)
        except ValueError as e:
            flag("INVALID_GRADE", "error", f"{done.course}: {e}.", done.course)
            continue
        if done.course not in history or _better(done.grade, history[done.course]):
            history[done.course] = done.grade
        if earned and course.degree_credit and done.course not in credited:
            credited.add(done.course)
            credits_earned += course.credits

    earned = credits_earned
    placements = frozenset(plan.placements)
    core = core_courses(catalog, groups)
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
        counted_now: set[str] = set()

        for code in term.courses:
            course = catalog.courses.get(code)
            if course is None:
                flag("UNKNOWN_COURSE", "error", f"{code} is not in the catalog.", code, term.label)
                continue
            term_load += course.credits
            if course.degree_credit and code not in credited:
                term_degree_credits += course.credits
                counted_now.add(code)

            if code in history and _passes(history[code]):
                flag(
                    "DUPLICATE_COURSE",
                    "warning",
                    f"{code} is already completed or planned in an earlier semester.",
                    code,
                    term.label,
                )
            if term.term not in course.offered and term.term not in INTERSESSIONS:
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

        if term.term in INTERSESSIONS and len(term.courses) > 1:
            flag(
                "INTERSESSION_ONE_COURSE",
                "error",
                f"{term.label} is an intersession: only one course can be taken in it "
                "(catalog p. 96).",
                term=term.label,
            )

        core_here = sum(1 for c in term.courses if c in core)
        wanted = degree.core_per_term
        if term.term not in ("summer", *INTERSESSIONS) and term.courses and core_here < wanted:
            flag(
                "FEW_CORE_COURSES",
                "info",
                f"{core_here} core course{'' if core_here == 1 else 's'} this semester; "
                f"{wanted} is preferred.",
                term=term.label,
            )

        credits_earned += term_degree_credits
        credited |= counted_now
        for code in term.courses:
            if code in catalog.courses:
                history[code] = None

    _check_capstone(degree, plan, flag)
    _check_internship(degree, plan, flag)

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
    _check_pass_fail(groups, statuses, history, flag)

    if credits_earned < degree.min_credits:
        flag(
            "CREDITS_SHORT",
            "warning",
            f"Plan totals {credits_earned} degree credits; {degree.code} requires "
            f"{degree.min_credits}.",
        )

    return result(credits_earned, statuses)


def _check_capstone(degree: Degree, plan: Plan, flag) -> None:
    """The capstone is only taken in a fall or spring semester, never in a summer (A14)."""
    if not degree.capstone:
        return
    for term in plan.terms:
        if term.term not in ("fall", "spring") and degree.capstone in term.courses:
            flag(
                "CAPSTONE_IN_SUMMER",
                "error",
                f"{degree.capstone} is only taken in a fall or spring semester, not in a summer "
                "or an intersession.",
                degree.capstone,
                term.label,
            )


def _check_pass_fail(groups: list[Group], statuses: list[GroupStatus], history, flag) -> None:
    """Only one free elective may be taken pass/fail (Mentor Admins, 2026-10-18; A49).
    Free-elective groups are the open groups that are not the minor, as in `allocate`."""
    free = {g.id for g in groups if g.kind == "open" and "minor" not in g.id}
    graded_p = [c for s in statuses if s.id in free for c in s.courses if history.get(c) == "P"]
    if len(graded_p) > PASS_FAIL_ELECTIVES:
        flag(
            "PASS_FAIL_ELECTIVES",
            "warning",
            f"Only one free elective can be taken pass/fail; {', '.join(graded_p)} all have a P.",
        )


def _check_internship(degree: Degree, plan: Plan, flag) -> None:
    """Where the internship course sits (A44): never in a summer, preferably in fall when
    taken apart, in the capstone's semester when combined."""
    intern, cap = degree.internship, degree.capstone
    where = {}
    for term in plan.terms:
        for code in term.courses:
            where.setdefault(code, term)
    if not intern or intern not in where:
        return
    term = where[intern]
    if plan.internship == "combined":
        if cap in where and where[cap] is not term:
            flag(
                "INTERNSHIP_NOT_COMBINED",
                "warning",
                f"Combined internship and capstone: take {intern} in the same semester as "
                f"{cap} (7 SCH, with approval).",
                intern,
                term.label,
            )
        elif term.term == "summer":
            flag(
                "INTERNSHIP_IN_SUMMER",
                "warning",
                f"A combined {intern} is taken with {cap} in a fall or spring semester.",
                intern,
                term.label,
            )
    elif term.term == "summer":
        flag(
            "INTERNSHIP_IN_SUMMER",
            "warning",
            f"{intern} is registered in the semester after the summer internship, not in the "
            "summer itself.",
            intern,
            term.label,
        )
    elif term.term == "spring":
        flag(
            "INTERNSHIP_NOT_FALL",
            "info",
            f"{intern} usually follows a summer internship, so it is taken in fall.",
            intern,
            term.label,
        )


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
                # Each open group takes its own placeholder slots first (MINOR* for the minor,
                # FREE* for free electives, as in needed.py), then any other passed course, and
                # the other group's slots last, so leftovers do not crowd its slots out.
                own = "MINOR" if "minor" in group.id else "FREE"
                candidates = sorted(
                    (c for c in passed if catalog.courses[c].degree_credit),
                    key=lambda c, own=own: (
                        0 if c.startswith(own) else 2 if catalog.courses[c].placeholder else 1
                    ),
                )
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


def degree_total(
    degree: Degree,
    specialization: str | None,
    catalog: Catalog | None = None,
    minor: str | None = None,
) -> int:
    groups = degree_groups(catalog, degree, minor) if catalog else list(degree.groups)
    if specialization and specialization in degree.specializations:
        groups += degree.specializations[specialization].groups
    return sum(g.credits for g in groups)
