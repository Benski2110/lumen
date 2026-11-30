"""Intersessions (catalog p. 96): ten-day sessions in January and at both ends of the summer, one
course each. They sit in time between the regular semesters (winter 2027 after fall 2026,
the early-summer one before the summer, the late-summer one after it) and are never planned by the
solver, but the courses a student puts there count like any others."""

from audit.needed import needed_courses
from audit.planner import PlanOptions, solve_plan
from audit.schemas import Plan, TermRef
from audit.validator import validate_plan


def codes(result, severity=None):
    return {(i.code, i.course) for i in result.issues if severity in (None, i.severity)}


def plan(terms, **kw):
    kw.setdefault("placements", ["MATH_ADVANCED"])
    return Plan(program="BSCS", terms=terms, **kw)


FALL = {"term": "fall", "year": 2026, "courses": ["MTH1311", "CSC1401", "CSC1401L"]}


def test_one_course_in_a_winter_intersession_is_fine(catalog):
    winter = {"term": "winter", "year": 2027, "courses": ["MTH2301"]}
    result = validate_plan(catalog, plan([FALL, winter]))
    assert result.valid, result.issues
    # No semester rules apply to it: MTH2301 is a fall/spring course, and 4 credits is no underload.
    assert [i for i in result.issues if i.term == "Winter 2027"] == []


def test_two_courses_in_an_intersession_are_an_error(catalog):
    winter = {"term": "winter", "year": 2027, "courses": ["MTH2301", "CSC2302"]}
    result = validate_plan(catalog, plan([FALL, winter]))
    assert not result.valid
    assert ("INTERSESSION_ONE_COURSE", None) in codes(result, "error")
    message = next(i.message for i in result.issues if i.code == "INTERSESSION_ONE_COURSE")
    assert "Winter 2027" in message and "one course" in message


def test_each_of_the_three_intersessions_takes_one_course(catalog):
    for kind in ("winter", "summer_start", "summer_end"):
        two = [{"term": kind, "year": 2027, "courses": ["MTH1303", "MTH1304"]}]
        assert ("INTERSESSION_ONE_COURSE", None) in codes(
            validate_plan(catalog, plan(two)), "error"
        ), kind


def test_the_intersession_comes_between_the_semesters_in_time(catalog):
    # MTH2301 needs MTH1311 (fall 2026): taken in the winter after it, it is fine; in the winter
    # of the year before, it is not.
    after = validate_plan(
        catalog, plan([FALL, {"term": "winter", "year": 2027, "courses": ["MTH2301"]}])
    )
    assert ("PREREQ_UNMET", "MTH2301") not in codes(after)
    before = validate_plan(
        catalog, plan([FALL, {"term": "winter", "year": 2026, "courses": ["MTH2301"]}])
    )
    assert ("PREREQ_UNMET", "MTH2301") in codes(before, "error")


def test_a_winter_course_counts_for_the_spring_after_it(catalog):
    # CSC2302 needs CSC1401 (fall 2026) and MTH1304 before or with it: here the winter provides it.
    winter = {"term": "winter", "year": 2027, "courses": ["MTH1304"]}
    spring = {"term": "spring", "year": 2027, "courses": ["CSC2302"]}
    assert ("PREREQ_UNMET", "CSC2302") not in codes(
        validate_plan(catalog, plan([FALL, winter, spring]))
    )
    assert ("PREREQ_UNMET", "CSC2302") in codes(
        validate_plan(catalog, plan([FALL, spring])), "error"
    )


def test_summer_intersessions_sit_on_either_side_of_the_summer(catalog):
    summer = {"term": "summer", "year": 2027, "courses": ["MTH1303"]}
    # MTH1304 needs MTH1303 (or the placement): with no placement it only works after the summer.
    kw = {"placements": []}
    late = {"term": "summer_end", "year": 2027, "courses": ["MTH1304"]}
    early = {"term": "summer_start", "year": 2027, "courses": ["MTH1304"]}
    assert ("PREREQ_UNMET", "MTH1304") not in codes(
        validate_plan(catalog, plan([summer, late], **kw))
    )
    assert ("PREREQ_UNMET", "MTH1304") in codes(
        validate_plan(catalog, plan([summer, early], **kw)), "error"
    )


def test_the_same_intersession_twice_is_a_duplicate_term(catalog):
    twice = [
        {"term": "winter", "year": 2027, "courses": ["MTH1303"]},
        {"term": "winter", "year": 2027, "courses": ["MTH1304"]},
    ]
    assert ("DUPLICATE_TERM", None) in codes(validate_plan(catalog, plan(twice)), "error")


def test_intersession_labels_read_plainly(catalog):
    p = plan(
        [{"term": t, "year": 2027, "courses": []} for t in ("winter", "summer_start", "summer_end")]
    )
    assert [t.label for t in p.terms] == ["Winter 2027", "Early summer 2027", "Late summer 2027"]


def test_the_solver_keeps_an_intersession_course_and_does_not_plan_it_again(catalog):
    start = {"term": "fall", "year": 2026, "courses": ["CSC1401"]}
    winter = {"term": "winter", "year": 2027, "courses": ["MTH1311"]}
    result = solve_plan(
        catalog, plan([start, winter], specialization="THY"), PlanOptions(start=(2026, "fall"))
    )
    assert result.status in ("optimal", "feasible")
    where = {c: t.label for t in result.plan.terms for c in t.courses}
    assert where["MTH1311"] == "Winter 2027"
    assert sum(c == "MTH1311" for t in result.plan.terms for c in t.courses) == 1
    assert result.validation.valid, result.validation.issues
    # No stand-in entries leak into the student's record.
    assert result.plan.completed == []
    # Later courses that need it are placed after the winter.
    order = [t.label for t in result.plan.terms]
    assert order.index(where["MTH2301"]) > order.index("Winter 2027")


def test_the_solver_plans_no_intersession_of_its_own(catalog):
    result = solve_plan(catalog, plan([], specialization="THY"), PlanOptions(start=(2026, "fall")))
    assert {t.term for t in result.plan.terms} <= {"fall", "spring", "summer"}


def test_still_needed_marks_an_intersession_that_already_has_a_course(catalog):
    winter = {"term": "winter", "year": 2027, "courses": ["MTH1303"]}
    full = needed_courses(catalog, plan([FALL, winter]), TermRef(term="winter", year=2027))
    options = [c for g in full.groups for c in g.courses if c.code != "MTH1303"]
    assert options and all(not c.ready for c in options)
    assert any("one course" in b for c in options for b in c.blockers)
    empty = needed_courses(catalog, plan([FALL]), TermRef(term="winter", year=2027))
    assert any(c.ready for g in empty.groups for c in g.courses)
    assert not any("not offered" in b for g in empty.groups for c in g.courses for b in c.blockers)


def test_the_next_semester_skips_intersessions(catalog):
    from audit.needed import _after

    assert _after(TermRef(term="winter", year=2027)) == TermRef(term="spring", year=2027)
    assert _after(TermRef(term="summer_start", year=2027)) == TermRef(term="summer", year=2027)
    assert _after(TermRef(term="summer_end", year=2027)) == TermRef(term="fall", year=2027)
    assert _after(TermRef(term="fall", year=2026)) == TermRef(term="spring", year=2027)
