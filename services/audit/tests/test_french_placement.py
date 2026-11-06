"""The French placement options: 4, 3, 2, 1 or no courses before FRN 3210 (A72)."""

import pytest
from conftest import TESTS

from audit.catalog import load_catalogs
from audit.schemas import Plan
from audit.validator import validate_plan

CATALOGS = load_catalogs(TESTS.parents[2] / "data" / "catalog")
EDITIONS = ["2023-2025", "2025-2026"]


def unmet(edition, course, placements=(), taken=()):
    """Whether `course`, planned in Fall 2027 after `taken`, has an unmet prerequisite."""
    plan = Plan(
        program="BBA",
        catalog_year=edition,
        placements=list(placements),
        completed=[{"course": c, "grade": "B", "term": "fall", "year": 2026} for c in taken],
        terms=[{"term": "fall", "year": 2027, "courses": [course]}],
    )
    issues = validate_plan(CATALOGS.get(edition), plan).issues
    return any(i.code == "PREREQ_UNMET" and i.course == course for i in issues)


@pytest.mark.parametrize("edition", EDITIONS)
def test_each_placement_skips_the_courses_below_it(edition):
    # No placement: the whole sequence is needed.
    assert unmet(edition, "FRN1308")
    assert unmet(edition, "FRN2310")
    assert unmet(edition, "FRN3210")
    # 3 courses: starts at FRN 1308.
    assert not unmet(edition, "FRN1308", ["FRN1308_ELIGIBLE"])
    assert unmet(edition, "FRN2310", ["FRN1308_ELIGIBLE"])
    # 2 courses: starts at FRN 2310.
    assert not unmet(edition, "FRN2310", ["FRN2310_ELIGIBLE"])
    assert unmet(edition, "FRN3210", ["FRN2310_ELIGIBLE"])
    # 1 course: FRN 3210 only.
    assert not unmet(edition, "FRN3210", ["FRN3210_ELIGIBLE"])


@pytest.mark.parametrize("edition", EDITIONS)
def test_the_two_credit_courses_stand_in_for_the_three_credit_ones(edition):
    assert not unmet(edition, "FRN2310", taken=["FRN1208"])
    assert not unmet(edition, "FRN3210", taken=["FRN2210"])
    assert CATALOGS.get(edition).courses["FRN1208"].credits == 2
