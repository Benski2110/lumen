"""The planner's "Still needed" list on the sample catalog."""

import pytest

from audit.needed import needed_courses
from audit.schemas import Plan, TermRef


def plan(*terms, **kw):
    kw.setdefault("specialization", "THY")
    kw.setdefault("placements", ["MATH_ADVANCED"])
    return Plan(
        program="BSCS",
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms],
        **kw,
    )


def groups(result):
    return {g.id: g for g in result.groups}


def test_empty_plan_lists_every_requirement(catalog):
    result = needed_courses(catalog, plan(), TermRef(term="fall", year=2026))
    assert result.term == "Fall 2026"
    by_id = groups(result)
    assert set(by_id) == {"core", "elective", "free", "spec"}
    core = {c.code: c for c in by_id["core"].courses}
    assert core["CSC1401"].ready
    assert core["MTH1311"].ready  # placement MATH_ADVANCED
    assert not core["CSC2302"].ready
    assert any("CSC1401" in b for b in core["CSC2302"].blockers)
    assert [c.code for c in by_id["free"].courses] == ["FREE1"]


def test_planned_courses_are_not_listed_and_unlock_later_ones(catalog):
    p = plan(("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "MTH1311"]))
    result = needed_courses(catalog, p)  # defaults to the semester after the last
    assert result.term == "Spring 2027"
    core = {c.code: c for c in groups(result)["core"].courses}
    assert "CSC1401" not in core
    assert core["CSC2302"].ready
    assert core["CSC2306"].ready  # offered in spring only


def test_offering_and_corequisites_block_readiness(catalog):
    result = needed_courses(catalog, plan(), TermRef(term="fall", year=2026))
    core = {c.code: c for c in groups(result)["core"].courses}
    assert "not offered in fall" in core["CSC2306"].blockers[-1]
    # CSC1401 and its lab are corequisites: a pairing, not a blocker.
    assert core["CSC1401"].ready
    assert core["CSC1401"].take_with == ["CSC1401L"]


def test_satisfied_groups_are_left_out(catalog):
    p = plan(("fall", 2026, ["MTH1311"]), ("spring", 2027, ["MTH2301"]))
    assert "spec" not in groups(needed_courses(catalog, p))


def test_no_semester_and_no_plan_is_an_error(catalog):
    with pytest.raises(ValueError, match="Give a semester"):
        needed_courses(catalog, plan())
