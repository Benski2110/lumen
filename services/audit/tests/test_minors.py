"""A minor with its own course rules stands in the place of the open minor group (A69)."""

import pytest
import yaml
from conftest import TESTS

from audit.catalog import CatalogError, degree_groups, load_catalog, parse_catalog
from audit.needed import needed_courses
from audit.schemas import Plan, TermRef
from audit.validator import validate_plan

FIXTURES = TESTS / "fixtures"


@pytest.fixture(scope="module")
def minors():
    return load_catalog(FIXTURES / "minors.yaml")


def plan(minor=None, taken=(), program="MAJ", term=None):
    return Plan(
        program=program,
        minor=minor,
        completed=[{"course": c, "grade": "B"} for c in taken],
        terms=[term] if term else [],
    )


def status(result, group_id):
    return next(g for g in result.requirements if g.id == group_id)


def test_without_rules_any_courses_fill_the_open_minor_group(minors):
    result = validate_plan(minors, plan(None, ["GEN1101", "OTH1101", "MIN1203"]))
    assert status(result, "minor").satisfied
    # An unruled minor (a self-designed one) keeps the open group too.
    free_form = validate_plan(minors, plan("Free-form", ["GEN1101", "OTH1101", "MIN1203"]))
    assert status(free_form, "minor").satisfied


def test_a_minor_with_rules_replaces_the_open_group(minors):
    groups = degree_groups(minors, minors.degrees["MAJ"], "Alpha")
    assert [g.id for g in groups] == ["core", "minor-required", "free"]
    # Courses outside the minor's lists no longer count toward it.
    result = validate_plan(minors, plan("Alpha", ["GEN1101", "OTH1101", "MIN1203"]))
    group = status(result, "minor-required")
    assert not group.satisfied and group.missing == ["MIN1101", "MIN1102"]
    assert all(g.id != "minor" for g in result.requirements)


def test_the_minors_courses_satisfy_it(minors):
    result = validate_plan(minors, plan("Alpha", ["GEN1101", "MIN1101", "MIN1102"]))
    assert status(result, "minor-required").satisfied


def test_a_choose_group_in_a_minor(minors):
    result = validate_plan(minors, plan("Beta", ["GEN1101", "MIN1201", "OTH1101"]))
    assert status(result, "minor-required").satisfied
    assert not status(result, "minor-optional").satisfied
    result = validate_plan(minors, plan("Beta", ["GEN1101", "MIN1201", "MIN1203"]))
    assert status(result, "minor-optional").satisfied


def test_a_minor_can_differ_by_program(minors):
    own = [g.name for g in degree_groups(minors, minors.degrees["OTHER"], "Beta")]
    assert own == ["Core", "Beta for the other major"]
    mine = [g.name for g in degree_groups(minors, minors.degrees["MAJ"], "Beta")]
    assert mine == ["Core", "Beta (required)", "Beta (optional)", "Electives"]


def test_a_minor_the_program_does_not_list_is_ignored_with_a_warning(minors):
    result = validate_plan(minors, plan("Alpha", ["GEN1101"], program="OTHER"))
    assert any(i.code == "UNKNOWN_MINOR" for i in result.issues)
    assert status(result, "minor").name == "Minor"  # the open group is still the rule


def test_still_needed_lists_the_minors_courses(minors):
    needed = needed_courses(
        minors, plan("Alpha", taken=["GEN1101"]), TermRef(term="fall", year=2026)
    )
    group = next(g for g in needed.groups if g.id == "minor-required")
    assert [c.code for c in group.courses] == ["MIN1101", "MIN1102"]


def test_minor_required_defaults_to_true(minors):
    assert minors.degrees["MAJ"].minor_required is False
    assert minors.degrees["OTHER"].minor_required is True


def raw():
    return yaml.safe_load((FIXTURES / "minors.yaml").read_text())


def test_a_minor_naming_an_unknown_course_is_refused():
    data = raw()
    data["minors"]["Alpha"]["groups"][0]["all"] = ["MIN1101", "NOPE9999"]
    with pytest.raises(CatalogError, match="NOPE9999"):
        parse_catalog(data)


def test_a_minor_naming_an_unknown_program_is_refused():
    data = raw()
    data["minors"]["Beta"]["by_program"]["GHOST"] = data["minors"]["Beta"]["by_program"]["OTHER"]
    with pytest.raises(CatalogError, match="GHOST"):
        parse_catalog(data)
