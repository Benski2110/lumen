"""D and D+ earn credits but must be retaken, and a retake adds no credits (A24)."""

import pytest

from audit.planner import PlanOptions, solve_plan
from audit.requirements import earns_credit, meets_grade
from audit.schemas import Plan
from audit.validator import validate_plan

FALL_2026 = (2026, "fall")


def plan(completed=(), terms=(), **kw):
    return Plan(
        program="BSCS",
        specialization="THY",
        placements=["MATH_ADVANCED"],
        completed=[{"course": c, "grade": g} for c, g in completed],
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms],
        **kw,
    )


@pytest.mark.parametrize(("grade", "credit", "counts"), [
    ("F", False, False), ("W", False, False), ("NRP", False, False),
    ("D", True, False), ("D+", True, False),
    ("C-", True, True), ("B", True, True), ("P", True, True),
])  # fmt: skip
def test_which_grades_earn_credit_and_which_satisfy(grade, credit, counts):
    assert earns_credit(grade) is credit
    assert meets_grade(grade, "C-") is counts


def test_a_d_earns_credits_without_satisfying_the_requirement(catalog):
    result = validate_plan(catalog, plan([("MTH1311", "D")]))
    assert result.total_credits == 4
    core = next(r for r in result.requirements if r.id == "core")
    assert "MTH1311" in core.missing


def test_a_d_does_not_satisfy_a_prerequisite(catalog):
    p = plan([("MTH1304", "D+")], [("fall", 2026, ["CSC1401", "CSC1401L"])])
    # MTH1304 has no minimum grade of its own; CSC2302 needs it at the same time or before.
    p.terms[0].courses.append("CSC2302")
    result = validate_plan(catalog, p)
    assert ("PREREQ_UNMET", "CSC2302") in {(i.code, i.course) for i in result.issues}


def test_a_retake_does_not_count_its_credits_twice(catalog):
    once = validate_plan(catalog, plan([("MTH1311", "D")]))
    retaken = validate_plan(catalog, plan([("MTH1311", "D")], [("fall", 2026, ["MTH1311"])]))
    assert retaken.total_credits == once.total_credits == 4
    core = next(r for r in retaken.requirements if r.id == "core")
    assert "MTH1311" not in core.missing
    assert "DUPLICATE_COURSE" not in {i.code for i in retaken.issues}


def test_a_failed_course_earns_nothing_and_its_retake_does(catalog):
    failed = validate_plan(catalog, plan([("MTH1311", "F")]))
    assert failed.total_credits == 0
    retaken = validate_plan(catalog, plan([("MTH1311", "F")], [("fall", 2026, ["MTH1311"])]))
    assert retaken.total_credits == 4


def test_the_better_attempt_counts_whatever_the_order(catalog):
    for attempts in ([("MTH1311", "D"), ("MTH1311", "B")], [("MTH1311", "B"), ("MTH1311", "D")]):
        result = validate_plan(catalog, plan(attempts))
        assert result.total_credits == 4
        core = next(r for r in result.requirements if r.id == "core")
        assert "MTH1311" not in core.missing


def test_the_planner_schedules_the_retake_of_a_d(catalog):
    result = solve_plan(catalog, plan([("MTH1311", "D")]), PlanOptions(start=FALL_2026))
    assert result.status in ("optimal", "feasible")
    assert any("MTH1311" in t.courses for t in result.plan.terms)
    assert result.validation.valid
    # The retake is not counted again in the degree total.
    assert result.validation.total_credits >= 30
    assert result.validation.total_credits == sum(
        catalog.courses[c].credits
        for c in {c for t in result.plan.terms for c in t.courses} | {"MTH1311"}
        if catalog.courses[c].degree_credit
    )


@pytest.mark.parametrize("grade", ["W", "WF", "WP"])
def test_withdrawals_earn_nothing_and_leave_the_course_needed(catalog, grade):
    result = validate_plan(catalog, plan([("MTH1311", grade)]))
    assert result.total_credits == 0
    core = next(r for r in result.requirements if r.id == "core")
    assert "MTH1311" in core.missing
    assert "INVALID_GRADE" not in {i.code for i in result.issues}


def test_earned_credits_leave_out_planned_semesters(catalog):
    result = validate_plan(catalog, plan([("MTH1311", "B")], [("fall", 2026, ["CSC1401"])]))
    assert (result.earned_credits, result.total_credits) == (4, 8)
