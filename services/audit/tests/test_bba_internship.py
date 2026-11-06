"""BBA internship course follows the SSE rule: after the summer, never in one (A73)."""

import pytest
from conftest import TESTS

from audit.catalog import load_catalogs
from audit.schemas import Plan
from audit.validator import validate_plan

CATALOGS = load_catalogs(TESTS.parents[2] / "data" / "catalog")
EDITIONS = ["2023-2025", "2025-2026"]


def codes(edition, term):
    plan = Plan(
        program="BBA",
        catalog_year=edition,
        completed=[
            {"course": c, "grade": "B", "term": "fall", "year": 2026}
            for c in ("INT4001", "GBU3203", "ACC3201")
        ],
        terms=[{"term": term, "year": 2027, "courses": ["INT4301"]}],
    )
    return {i.code for i in validate_plan(CATALOGS.get(edition), plan).issues}


@pytest.mark.parametrize("edition", EDITIONS)
def test_the_internship_course_is_named(edition):
    assert CATALOGS.get(edition).degrees["BBA"].internship == "INT4301"


@pytest.mark.parametrize("edition", EDITIONS)
def test_the_internship_course_in_a_summer_is_flagged(edition):
    assert "INTERNSHIP_IN_SUMMER" in codes(edition, "summer")


@pytest.mark.parametrize("edition", EDITIONS)
def test_the_internship_course_prefers_the_fall(edition):
    assert "INTERNSHIP_NOT_FALL" in codes(edition, "spring")
    assert not codes(edition, "fall") & {"INTERNSHIP_IN_SUMMER", "INTERNSHIP_NOT_FALL"}
