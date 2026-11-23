"""MTH 3301 counts as EGR 3393 in the BSCSC (A76): the BSCSC charts' footnote."""

import pytest
from conftest import BSCSC_PATH

from audit.catalog import load_catalogs
from audit.schemas import Plan
from audit.validator import validate_plan

CATALOGS = load_catalogs(BSCSC_PATH.parent)
EDITIONS = ["2025-2026", "2026-2027"]


def stats_group(edition, completed):
    plan = Plan(
        program="BSCSC",
        catalog_year=edition,
        specialization="AI",
        completed=[{"course": c, "grade": "B"} for c in completed],
    )
    result = validate_plan(CATALOGS.get(edition), plan)
    return {g.id: g for g in result.requirements}["statistics"]


@pytest.mark.parametrize("edition", EDITIONS)
def test_either_course_meets_the_statistics_requirement(edition):
    assert stats_group(edition, ["EGR3393"]).satisfied
    assert stats_group(edition, ["MTH3301"]).satisfied
    assert not stats_group(edition, []).satisfied


@pytest.mark.parametrize("edition", EDITIONS)
def test_a_student_with_both_counts_it_once(edition):
    group = stats_group(edition, ["EGR3393", "MTH3301"])
    assert group.satisfied and group.earned_credits == 3  # the 3 SCH requirement, once


@pytest.mark.parametrize("edition", EDITIONS)
def test_a_prerequisite_naming_egr3393_accepts_mth3301(edition):
    """EGR 4394 (Engineering Stochastic Processes) needs EGR 3393."""

    def problems(completed):
        plan = Plan(
            program="BSCSC",
            catalog_year=edition,
            specialization="AI",
            completed=[{"course": c, "grade": "B"} for c in completed],
            terms=[{"term": "fall", "year": 2027, "courses": ["EGR4394"]}],
        )
        result = validate_plan(CATALOGS.get(edition), plan)
        return {(i.code, i.course) for i in result.issues}

    assert ("PREREQ_UNMET", "EGR4394") in problems([])
    assert ("PREREQ_UNMET", "EGR4394") not in problems(["EGR3393"])
    assert ("PREREQ_UNMET", "EGR4394") not in problems(["MTH3301"])


@pytest.mark.parametrize("edition", EDITIONS)
def test_mth3301_is_record_only(edition):
    assert CATALOGS.get(edition).courses["MTH3301"].record_only


@pytest.mark.parametrize("edition", EDITIONS)
def test_the_planner_picks_egr3393_for_a_new_student_not_mth3301(edition):
    from audit.planner import PlanOptions, solve_plan

    plan = Plan(program="BSCSC", catalog_year=edition, specialization="AI")
    options = PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=30)
    result = solve_plan(CATALOGS.get(edition), plan, options)
    planned = {c for t in result.plan.terms for c in t.courses}
    assert "EGR3393" in planned and "MTH3301" not in planned
