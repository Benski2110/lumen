"""What a plan still needs, and which of those courses a student could take next.

Feeds the planner's "Still needed" list: for every unsatisfied requirement, the courses
that would satisfy it, each marked ready or not for a chosen semester.
"""

from __future__ import annotations

from audit.catalog import INTERSESSIONS, TERM_ORDER, TERMS, Catalog, Course, Group, degree_groups
from audit.requirements import PASSING_GRADE, StudentContext, earns_credit, meets_grade, unmet
from audit.schemas import NeededCourse, NeededGroup, NeededResult, Plan, TermRef, term_label
from audit.validator import validate_plan


def _key(term: TermRef) -> tuple[int, int]:
    return term.year, TERM_ORDER.index(term.term)


def _after(term: TermRef) -> TermRef:
    """The next regular semester: an intersession is skipped."""
    year, i = term.year, TERM_ORDER.index(term.term)
    while True:
        i += 1
        if i == len(TERM_ORDER):
            i, year = 0, year + 1
        if TERM_ORDER[i] in TERMS:
            return TermRef(term=TERM_ORDER[i], year=year)


def _passes(grade: str | None) -> bool:
    try:
        return meets_grade(grade, PASSING_GRADE)
    except ValueError:
        return False


def needed_courses(catalog: Catalog, plan: Plan, term: TermRef | None = None) -> NeededResult:
    degree = catalog.degrees.get(plan.program)
    if degree is None:
        raise ValueError(f"Program {plan.program} is not in the catalog.")
    groups: dict[str, Group] = {g.id: g for g in degree_groups(catalog, degree, plan.minor)}
    spec = degree.specializations.get(plan.specialization or "")
    if spec:
        groups.update({g.id: g for g in spec.groups})

    terms = sorted(plan.terms, key=lambda t: (t.year, TERM_ORDER.index(t.term)))
    if term is None:
        term = _after(TermRef(term=terms[-1].term, year=terms[-1].year)) if terms else None
    if term is None:
        raise ValueError("Give a semester when the plan has no semesters yet.")

    # The student's state at the start of `term`: completed courses plus everything
    # planned in earlier semesters (assumed passed), as the validator assumes.
    history: dict[str, str | None] = {}
    credited: set[str] = set()  # a D or D+ earned its credits; a retake adds none (A24)
    credits = 0
    for done in plan.completed:
        course = catalog.courses.get(done.course)
        if course is None:
            continue
        if _passes(done.grade):
            history[done.course] = done.grade
        try:
            earned = earns_credit(done.grade)
        except ValueError:
            continue
        if earned and course.degree_credit and done.course not in credited:
            credited.add(done.course)
            credits += course.credits
    current: frozenset[str] = frozenset()
    for t in terms:
        if (t.year, TERM_ORDER.index(t.term)) >= _key(term):
            if (t.year, t.term) == (term.year, term.term):
                current = frozenset(t.courses)
            continue
        for code in t.courses:
            if (course := catalog.courses.get(code)) is not None:
                history[code] = None
                if course.degree_credit and code not in credited:
                    credited.add(code)
                    credits += course.credits
    ctx = StudentContext(
        history=history,
        current=current,
        placements=frozenset(plan.placements),
        credits_earned=credits,
    )

    # A failed completed course is still needed (a retake), so it stays in the list.
    passed = {c.course for c in plan.completed if _passes(c.grade)}
    in_plan = passed | {c for t in plan.terms for c in t.courses}
    # Courses another group requires by name never count as electives (A15).
    fixed = {c for g in groups.values() if g.kind == "all" for c in g.courses}

    def option(course: Course) -> NeededCourse:
        blockers = unmet(course.prereq, ctx) if course.prereq else []
        if term.term in INTERSESSIONS:
            if current - {course.code}:
                blockers.append("an intersession takes only one course")
        elif term.term not in course.offered:
            blockers.append(f"not offered in {term.term}")
        return NeededCourse(
            code=course.code,
            title=course.title,
            credits=course.credits,
            ready=not blockers,
            blockers=blockers,
            take_with=[c for c in course.coreqs if c not in history],
        )

    result = []
    for status in validate_plan(catalog, plan).requirements:
        group = groups.get(status.id)
        if group is None or status.satisfied:
            continue
        if group.kind == "all":
            codes = [c for c in status.missing if c not in in_plan]
        elif group.kind == "choose":
            codes = list(group.courses)
            if group.pattern:
                codes += sorted(
                    c for c in catalog.courses if group.pattern.match(c) and c not in fixed
                )
            codes = [
                c
                for c in dict.fromkeys(codes)
                if c not in in_plan and not catalog.courses[c].record_only
            ]
        else:
            # Open groups are filled with placeholder slots. Which slots belong to which
            # group is by name: MINOR* for the minor, FREE* for free electives.
            prefix = "MINOR" if "minor" in group.id else "FREE"
            codes = [
                c
                for c, course in catalog.courses.items()
                if course.placeholder and c.startswith(prefix) and c not in in_plan
            ]
        result.append(
            NeededGroup(
                id=group.id,
                name=group.name,
                area=group.area,
                kind=group.kind,
                remaining_credits=max(0, status.required_credits - status.earned_credits),
                courses=[option(catalog.courses[c]) for c in codes if c in catalog.courses],
            )
        )

    label = term_label(term.term, term.year)
    return NeededResult(term=label, groups=result)
