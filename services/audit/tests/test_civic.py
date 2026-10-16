"""A service-learning (SL) component on the transcript meets civic engagement and earns its
credit (A27)."""

from pathlib import Path

import pytest

from audit.catalog import load_catalog
from audit.needed import needed_courses
from audit.planner import PlanOptions, solve_plan
from audit.schemas import Plan, TermRef
from audit.validator import validate_plan

CATALOG = Path(__file__).resolve().parents[3] / "data" / "catalog"
EDITIONS = ["2023-2025", "2025-2026"]
PROGRAMS = ["BSCSC", "BSEMS", "BSGE", "BSRESE"]


@pytest.fixture(scope="module", params=EDITIONS)
def edition(request):
    return load_catalog(CATALOG / request.param)


def civic(validation):
    return next(g for g in validation.requirements if g.name == "Civic Engagement")


@pytest.mark.parametrize("program", PROGRAMS)
def test_a_passed_sl_component_meets_civic_engagement_and_earns_its_credit(edition, program):
    completed = [{"course": "SL1", "grade": "P", "term": "spring", "year": 2025}]
    result = validate_plan(edition, Plan(program=program, completed=completed))
    assert civic(result).satisfied
    assert result.earned_credits == 1
    assert ("PREREQ_UNMET", "SL1") not in {(i.code, i.course) for i in result.issues}


def test_the_planner_never_schedules_an_sl_component(bscsc):
    plan = Plan(program="BSCSC", specialization="CSYS", placements=["FRN3210_ELIGIBLE"])
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=20))
    assert "SL1" not in {c for t in result.plan.terms for c in t.courses}
    assert result.validation.valid


def test_the_still_needed_list_never_offers_an_sl_component(edition):
    result = needed_courses(edition, Plan(program="BSCSC"), TermRef(term="fall", year=2026))
    group = next(g for g in result.groups if g.name == "Civic Engagement")
    assert group.courses and "SL1" not in {c.code for c in group.courses}


def test_the_planner_counts_a_completed_sl_component(bscsc):
    completed = [{"course": "SL1", "grade": "P", "term": "spring", "year": 2025}]
    plan = Plan(
        program="BSCSC", specialization="CSYS", placements=["FRN3210_ELIGIBLE"], completed=completed
    )
    options = PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=20)
    result = solve_plan(bscsc, plan, options)
    planned = {c for t in result.plan.terms for c in t.courses}
    assert not {"SLP1101", "CIP2100"} & planned
    assert result.validation.valid
