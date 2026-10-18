"""Internship and capstone placement (A44), on the sample catalog with both added."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from audit.api import app
from audit.catalog import Course, Group
from audit.planner import PlanOptions, _Planner, solve_plan
from audit.requirements import CourseReq
from audit.schemas import Plan
from audit.validator import validate_plan

FALL_2026 = (2026, "fall")


@pytest.fixture
def cat(catalog):
    courses = dict(catalog.courses)
    courses["EGR4300"] = Course("EGR4300", "Internship", 3, frozenset({"fall", "spring", "summer"}))
    courses["EGR4402"] = Course(
        "EGR4402", "Capstone Design", 4, frozenset({"fall", "spring"}), prereq=CourseReq("CSC2302")
    )
    degree = catalog.degrees["BSCS"]
    group = Group(
        id="practice",
        name="Internship and capstone",
        area="Core",
        kind="all",
        credits=7,
        courses=("EGR4300", "EGR4402"),
    )
    degree = replace(
        degree, groups=(*degree.groups, group), internship="EGR4300", capstone="EGR4402"
    )
    return replace(catalog, courses=courses, degrees={**catalog.degrees, "BSCS": degree})


def plan(internship="separate", terms=()):
    return Plan(
        program="BSCS",
        specialization="THY",
        placements=["MATH_ADVANCED"],
        internship=internship,
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms],
    )


def where(result):
    return {c: t for t in result.plan.terms for c in t.courses}


def test_a_separate_internship_course_goes_in_fall(cat):
    result = solve_plan(cat, plan(), PlanOptions(start=FALL_2026))
    assert result.status == "optimal"
    assert where(result)["EGR4300"].term == "fall"


def test_the_internship_course_is_never_planned_in_a_summer(cat):
    pinned = PlanOptions(start=FALL_2026, pin={"EGR4300": (2027, "summer")})
    assert solve_plan(cat, plan(), pinned).status == "infeasible"


def test_a_combined_internship_shares_the_capstone_semester(cat):
    result = solve_plan(cat, plan("combined"), PlanOptions(start=FALL_2026))
    assert result.status == "optimal"
    placed = where(result)
    assert placed["EGR4300"] is placed["EGR4402"]
    assert placed["EGR4300"].term != "summer"
    assert result.validation.valid


def test_repair_brings_a_split_combined_internship_together(cat):
    split = plan("combined", [("fall", 2026, ["EGR4300"]), ("spring", 2027, ["EGR4402"])])
    result = solve_plan(cat, split, PlanOptions(complete=False))
    placed = where(result)
    assert placed["EGR4300"].label == placed["EGR4402"].label


@pytest.mark.parametrize(
    ("internship", "terms", "expected"),
    [
        ("separate", [("summer", 2027, ["EGR4300"])], ("INTERNSHIP_IN_SUMMER", "warning")),
        ("separate", [("spring", 2027, ["EGR4300"])], ("INTERNSHIP_NOT_FALL", "info")),
        ("separate", [("fall", 2027, ["EGR4300"])], None),
        (
            "combined",
            [("fall", 2027, ["EGR4300"]), ("spring", 2028, ["EGR4402"])],
            ("INTERNSHIP_NOT_COMBINED", "warning"),
        ),
        ("combined", [("spring", 2028, ["EGR4300", "EGR4402"])], None),
    ],
)
def test_the_audit_notes_where_the_internship_sits(cat, internship, terms, expected):
    issues = validate_plan(cat, plan(internship, terms)).issues
    found = [(i.code, i.severity) for i in issues if i.code.startswith("INTERNSHIP")]
    assert found == ([expected] if expected else [])


def test_the_api_takes_the_internship_choice():
    body = {
        "program": "BSCSC",
        "internship": "separate",
        "terms": [{"term": "summer", "year": 2029, "courses": ["EGR4300"]}],
    }
    with TestClient(app) as client:
        res = client.post("/validate", json=body)
        assert res.status_code == 200
        assert "INTERNSHIP_IN_SUMMER" in {i["code"] for i in res.json()["issues"]}
        assert client.post("/validate", json={**body, "internship": "both"}).status_code == 422


def test_the_audit_rejects_a_capstone_in_a_summer(cat):
    issues = validate_plan(cat, plan("separate", [("summer", 2029, ["EGR4402"])])).issues
    assert ("CAPSTONE_IN_SUMMER", "error") in {(i.code, i.severity) for i in issues}


def test_the_capstone_is_never_planned_in_a_summer_even_where_offered(cat):
    courses = dict(cat.courses)
    every_term = frozenset({"fall", "spring", "summer"})
    courses["EGR4402"] = replace(courses["EGR4402"], offered=every_term)
    summer_ok = replace(cat, courses=courses)
    result = solve_plan(summer_ok, plan(), PlanOptions(start=FALL_2026))
    assert where(result)["EGR4402"].term != "summer"
    pinned = PlanOptions(start=FALL_2026, pin={"EGR4402": (2028, "summer")})
    assert solve_plan(summer_ok, plan(), pinned).status == "infeasible"


def test_a_summer_after_the_capstone_is_not_held_against_it(cat):
    # A summer may follow the capstone (Mentor Admins, 2026-10-18; A14): only fall and spring
    # semesters after it count against the capstone being last.
    planner = _Planner(cat, plan(), PlanOptions(start=FALL_2026, allow_summer=True))
    counted = {planner.slots[t][1] for t in planner.after_capstone()}
    assert "summer" in {term for _, term in planner.slots}
    assert counted == {"fall", "spring"}
