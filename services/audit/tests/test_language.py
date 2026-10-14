"""International students meet the French requirement with any language course (A45)."""

from audit.planner import PlanOptions, solve_plan
from audit.schemas import Plan
from audit.validator import validate_plan


def planned(result):
    return {c for t in result.plan.terms for c in t.courses}


def test_an_international_student_gets_a_language_slot_instead_of_french(bscsc):
    plan = Plan(program="BSCSC", specialization="CSYS", placements=["INTL_STUDENT"])
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=20))
    assert result.status in ("optimal", "feasible")
    courses = planned(result)
    assert "LANG1" in courses
    assert not {"FRN1305", "FRN1308", "FRN2310", "FRN3210"} & courses
    assert result.validation.valid


def test_other_students_never_get_the_language_slot(bscsc):
    plan = Plan(program="BSCSC", specialization="CSYS", placements=["FRN3210_ELIGIBLE"])
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=20))
    assert "LANG1" not in planned(result)
    assert "FRN3210" in planned(result)


def test_the_slot_is_an_error_without_the_placement(bscsc):
    terms = [{"term": "fall", "year": 2026, "courses": ["LANG1"]}]
    issues = validate_plan(bscsc, Plan(program="BSCSC", terms=terms)).issues
    assert ("PREREQ_UNMET", "LANG1") in {(i.code, i.course) for i in issues}
