"""Checks that hold for every program of every catalog edition in data/catalog."""

import pytest
from conftest import BSCSC_PATH

from audit.catalog import load_catalogs
from audit.planner import PlanOptions, solve_plan
from audit.schemas import Plan
from audit.validator import validate_plan

CATALOGS = load_catalogs(BSCSC_PATH.parent)

# Every (edition, program, specialization or thematic area) we have data for.
CASES = [
    (year, code, spec)
    for year, catalog in CATALOGS.editions.items()
    for code, degree in catalog.degrees.items()
    for spec in (degree.specializations or {None: None})
]
IDS = [f"{y}-{c}-{s or 'none'}" for y, c, s in CASES]

# The catalogs count the Biotechnology thematic areas as 9 SCH (BSEMS) and 12 SCH (BSGE) but the
# courses it lists add up to one more (BIO 1401 is 4 SCH). We require every listed course (A37).
OVER_BY_ONE = {
    (year, program, "BIOT") for year in ("2023-2025", "2025-2026") for program in ("BSEMS", "BSGE")
}


@pytest.mark.parametrize(("year", "code", "spec"), CASES, ids=IDS)
def test_group_credits_add_up_to_the_stated_degree_total(year, code, spec):
    degree = CATALOGS.get(year).degrees[code]
    extra = sum(g.credits for g in degree.specializations[spec].groups) if spec else 0
    total = sum(g.credits for g in degree.groups) + extra
    expected = degree.min_credits + (1 if (year, code, spec) in OVER_BY_ONE else 0)
    assert total == expected


@pytest.mark.parametrize(("year", "code", "spec"), CASES, ids=IDS)
def test_a_complete_plan_can_be_generated_and_is_clean(year, code, spec):
    catalog = CATALOGS.get(year)
    plan = Plan(
        program=code,
        catalog_year=year,
        specialization=spec,
        placements=["FRN3210_ELIGIBLE"],
    )
    # A generous time limit: the core-course preference below is what the solver reaches given
    # time, and under load (browser checks alongside) 10 s of wall time was sometimes too little.
    # It stops at the optimum, so this costs nothing on a quiet machine.
    options = PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=30)
    result = solve_plan(catalog, plan, options)
    assert result.status in ("optimal", "feasible"), result.message
    assert [i for i in result.validation.issues if i.severity != "info"] == []
    assert result.validation.total_credits >= catalog.degrees[code].min_credits
    # Three core courses in every fall/spring semester is preferred, and reachable (A42).
    assert [i.term for i in result.validation.issues if i.code == "FEW_CORE_COURSES"] == []
    # A separate internship course is taken in fall, after the summer internship (A44); only the
    # SSE programs declare that internship (SSAH's INT 4011-4012-4302 are plain prerequisites).
    intern = catalog.degrees[code].internship
    if intern and catalog.degrees[code].capstone:
        assert [t.term for t in result.plan.terms if intern in t.courses] == ["fall"]
    elif intern:
        # BBA's INT 4301 (A73): the same rule, but finishing a semester sooner outweighs the fall
        # preference (it has no capstone to follow it), so it is only kept out of the summer.
        assert [t.term for t in result.plan.terms if intern in t.courses][0] != "summer"


PROGRAMS = [
    (year, code)
    for year, cat in CATALOGS.editions.items()
    for code, degree in cat.degrees.items()
    if degree.internship and degree.capstone  # a combined semester needs both courses
]


@pytest.mark.parametrize(("year", "code"), PROGRAMS)
def test_a_combined_internship_and_capstone_plan_can_be_generated(year, code):
    catalog = CATALOGS.get(year)
    degree = catalog.degrees[code]
    spec = next(iter(degree.specializations), None)
    plan = Plan(
        program=code,
        catalog_year=year,
        specialization=spec,
        placements=["FRN3210_ELIGIBLE"],
        internship="combined",
    )
    result = solve_plan(catalog, plan, PlanOptions(start=(2026, "fall"), max_terms=20))
    assert result.status in ("optimal", "feasible"), result.message
    terms = {c: t.label for t in result.plan.terms for c in t.courses}
    assert terms[degree.internship] == terms[degree.capstone]
    assert [i for i in result.validation.issues if i.severity != "info"] == []


PROGRAMS_WITH_CHOICE = [
    (year, code)
    for year, catalog in CATALOGS.editions.items()
    for code, degree in catalog.degrees.items()
    if degree.specializations
]


@pytest.mark.parametrize(("year", "code"), PROGRAMS_WITH_CHOICE)
def test_a_plan_can_be_built_before_the_specialization_is_chosen(year, code):
    plan = Plan(program=code, catalog_year=year, placements=["FRN3210_ELIGIBLE"])
    result = solve_plan(CATALOGS.get(year), plan, PlanOptions(start=(2026, "fall"), max_terms=20))
    assert result.status in ("optimal", "feasible"), result.message
    assert any(c.startswith("SPEC") for t in result.plan.terms for c in t.courses)
    assert [i for i in result.validation.issues if i.severity == "error"] == []


@pytest.mark.parametrize("year", CATALOGS.years)
def test_every_edition_lists_its_entry_years(year):
    # A provisional edition (built from a chart, A75) is chosen by hand, so it needs none.
    edition = CATALOGS.get(year)
    assert edition.entry_years or edition.provisional


def test_editions_do_not_share_entry_years():
    seen: dict[int, str] = {}
    for year, catalog in CATALOGS.editions.items():
        for entry in catalog.entry_years:
            assert entry not in seen, f"{entry} is in both {seen[entry]} and {year}"
            seen[entry] = year


@pytest.mark.parametrize("program", ["BSGE", "BSEMS"])
@pytest.mark.parametrize("course", ["MTH3301", "EGR3393"])
def test_egr3393_or_mth3301_meets_the_2023_statistics_requirement(program, course):
    # A54: EGR 3393 replaced MTH 3301; either one counts in the 2023-2025 BSGE and BSEMS, and
    # BSEMS no longer asks for EGR 3393 in its Engineering Core as well.
    catalog = CATALOGS.get("2023-2025")
    done = [{"course": course, "grade": "B"}]
    plan = Plan(program=program, catalog_year="2023-2025", completed=done)
    groups = {g.id: g for g in validate_plan(catalog, plan).requirements}
    assert groups["math-statistics"].satisfied
    assert "EGR3393" not in groups["eng-core"].missing
