"""What-If scenarios on the sample catalog."""

import pytest

from audit.planner import PlannerError
from audit.schemas import AddCourse, DropCourse, FailCourse, Plan, SwitchSpecialization
from audit.whatif import run_whatif

# Valid THY plan without the optional MTH1303 (light terms only raise warnings).
GOOD_TERMS = [
    ("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "MTH1311"]),
    ("spring", 2027, ["CSC2302", "CSC2306", "MTH2301", "FREE1"]),
    ("fall", 2027, ["CSC3315", "CSC3351"]),
    ("spring", 2028, ["CSC3374", "CSC4401"]),
]


@pytest.fixture
def good_plan():
    return Plan(
        program="BSCS",
        specialization="THY",
        placements=["MATH_ADVANCED"],
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in GOOD_TERMS],
    )


def where(plan, code):
    return next(t.label for t in plan.terms if code in t.courses)


def test_failing_a_course_moves_it_and_keeps_the_rest_valid(catalog, good_plan):
    failed_in = where(good_plan, "CSC2302")
    result = run_whatif(catalog, good_plan, [FailCourse(type="fail_course", course="CSC2302")])
    assert result.baseline.valid
    assert result.scenario.validation.valid
    moved = {c.course: c for c in result.scenario.changes}
    assert moved["CSC2302"].kind == "moved"
    assert moved["CSC2302"].before == failed_in


def test_failing_a_course_not_in_the_plan_is_an_error(catalog, good_plan):
    with pytest.raises(PlannerError, match="not in the plan"):
        run_whatif(catalog, good_plan, [FailCourse(type="fail_course", course="MTH1303")])


def test_switching_to_an_impossible_specialization_is_infeasible(catalog, good_plan):
    change = SwitchSpecialization(type="switch_specialization", specialization="SYS")
    result = run_whatif(catalog, good_plan, [change])
    assert result.baseline.valid
    assert result.scenario.status == "infeasible"


def test_dropping_a_core_course_is_infeasible(catalog, good_plan):
    result = run_whatif(catalog, good_plan, [DropCourse(type="drop_course", course="CSC2302")])
    assert result.scenario.status == "infeasible"


def test_adding_a_course_in_a_term(catalog, good_plan):
    change = AddCourse(type="add_course", course="MTH1303", term={"term": "spring", "year": 2027})
    result = run_whatif(catalog, good_plan, [change])
    assert [(c.course, c.kind, c.after) for c in result.scenario.changes] == [
        ("MTH1303", "added", "Spring 2027")
    ]


def test_adding_a_course_anywhere(catalog, good_plan):
    result = run_whatif(catalog, good_plan, [AddCourse(type="add_course", course="MTH1303")])
    added = [c for c in result.scenario.changes if c.kind == "added"]
    assert [c.course for c in added] == ["MTH1303"]


def test_switching_specialization_drops_courses_only_the_old_one_needed(catalog, good_plan):
    # MTH2301 is in the plan only for THY; PRE needs MTH1303 instead (A21).
    change = SwitchSpecialization(type="switch_specialization", specialization="PRE")
    result = run_whatif(catalog, good_plan, [change])
    assert result.scenario.validation.valid
    kinds = {c.course: c.kind for c in result.scenario.changes}
    assert kinds == {"MTH2301": "removed", "MTH1303": "added"}
