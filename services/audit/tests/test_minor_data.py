"""The minors in data/catalog load, add up and are offered where the catalog says (A69)."""

import pytest
from conftest import TESTS

from audit.catalog import degree_groups, load_catalogs

CATALOGS = load_catalogs(TESTS.parents[2] / "data" / "catalog")
EDITIONS = [e for e in CATALOGS.years if CATALOGS.get(e).minors]


@pytest.mark.parametrize("year", EDITIONS)
def test_every_minor_adds_up_to_15_to_18_credits_for_each_program_that_offers_it(year):
    ed = CATALOGS.get(year)
    for degree in ed.degrees.values():
        for name in degree.minors:
            if name not in ed.minors:
                continue
            groups = ed.minors[name].groups_for(degree.code)
            assert groups, f"{degree.code}: minor {name} has no rules for it"
            total = sum(g.credits for g in groups)
            assert 15 <= total <= 18, f"{degree.code}/{name}: {total} SCH"


@pytest.mark.parametrize("year", EDITIONS)
def test_a_minor_with_rules_replaces_the_minor_group_of_each_program_that_offers_it(year):
    ed = CATALOGS.get(year)
    for degree in ed.degrees.values():
        for name in degree.minors:
            if name in ed.minors:
                ids = {g.id for g in degree_groups(ed, degree, name)}
                assert "minor" not in ids, f"{degree.code}/{name}: the open minor group stayed"


@pytest.mark.parametrize("year", EDITIONS)
def test_every_minor_with_rules_is_offered_by_some_program(year):
    ed = CATALOGS.get(year)
    offered = {m for d in ed.degrees.values() for m in d.minors}
    assert set(ed.minors) <= offered, sorted(set(ed.minors) - offered)


@pytest.mark.parametrize("year", EDITIONS)
def test_programs_that_list_minors_have_the_open_minor_group(year):
    ed = CATALOGS.get(year)
    for degree in ed.degrees.values():
        if degree.minors:
            assert any(g.id == "minor" for g in degree.groups), degree.code


def test_2025_2026_minors_the_catalog_and_the_user_keep_out_of_each_major():
    ed = CATALOGS.get("2025-2026")
    out = {
        "BACS": {"Communication Studies", "Organizational Studies"},  # catalog pp. 155, 162
        "BAIS": {"International Studies"},  # p. 160
        "BSHRD": {"Human Resources Development", "Organizational Studies"},  # pp. 160, 162
        "BSPSY": {"Psychology"},  # the major's own subject (user's choice, 2026-11-02)
        "BSESS": {"Environmental Studies and Sustainability"},  # likewise
    }
    for code, names in out.items():
        assert not names & set(ed.degrees[code].minors), code
    for code in ("BACS", "BAIS", "BSESS", "BSHRD", "BSPSY", "BSTPM", "BBA"):
        assert ed.degrees[code].minor_required is False, code
    for code in ("BACS", "BAIS", "BSESS", "BSHRD", "BSPSY", "BSTPM"):
        assert "Business Administration" in ed.degrees[code].minors
        assert "Self-designed minor (I-minor)" in ed.degrees[code].minors
    assert "Business Administration" not in ed.degrees["BBA"].minors
    # The BBA program sheet (Oct 2025) lists Leadership, with rules, and no science minors (A71).
    assert "Leadership" in ed.degrees["BBA"].minors
    assert "Mechatronics" not in ed.degrees["BBA"].minors


def test_business_administration_differs_for_hrd_majors_and_the_hrd_minor_for_bba():
    ed = CATALOGS.get("2025-2026")
    ba = ed.minors["Business Administration"]
    assert ba.groups_for("BACS")[0].courses == ("ACC2301", "ECO2301", "ECO2302")
    assert ba.groups_for("BSHRD")[0].courses == ("ACC2301", "MGT3301")
    hrd = ed.minors["Human Resources Development"]
    assert "HRD2301" in hrd.groups_for("BACS")[0].courses
    assert "HRD3302" in hrd.groups_for("BBA")[0].courses


def test_2023_2025_minors_each_major_lists_as_the_2024_2025_catalog_prints_them():
    ed = CATALOGS.get("2023-2025")
    assert set(ed.minors) == {
        "Business Administration",
        "African Studies",
        "Communication Studies",
        "English",
        "Gender Studies",
        "Human Resources Development",
        "International Studies",
        "National Human Resource Development",
        "Organizational Studies",
        "Psychology",
    }
    out = {
        "BACS": {"Communication Studies"},  # p. 164
        "BAIS": {"International Studies"},  # p. 161
        "BSESS": {"Gender Studies", "National Human Resource Development"},  # p. 166
        "BSPSY": {
            "Psychology",
            "International Studies",
            "National Human Resource Development",
        },  # p. 169
        "BSHRD": {
            "Human Resources Development",
            "National Human Resource Development",
            "Organizational Studies",
        },
    }
    for code, names in out.items():
        assert not names & set(ed.degrees[code].minors), code
    for code in ("BACS", "BAIS", "BSESS", "BSHRD", "BSPSY", "BSTPM"):
        listed = set(ed.degrees[code].minors)
        assert "Business Administration" in listed and "Self-designed minor (I-minor)" in listed, (
            code
        )
        assert (
            "Leadership" in listed
        )  # offered, but its rules are not readable yet: 15 open credits
    assert "Leadership" not in ed.minors
    for code in ("BACS", "BAIS", "BSESS", "BSHRD", "BSPSY", "BSTPM", "BBA"):
        assert ed.degrees[code].minor_required is False, code


# BSCSC, an SSE major, takes the same set as BBA (A70).
def test_communication_studies_minor_differs_for_bba_in_2023_2025():
    ed = CATALOGS.get("2023-2025")
    comm = ed.minors["Communication Studies"]
    assert comm.groups_for("BAIS")[0].courses == ("COM1304", "COM2427")
    assert comm.groups_for("BBA")[0].courses == ("COM1304", "COM2301", "COM2427")
    assert comm.groups_for("BSCSC")[0].courses == ("COM1304", "COM2301", "COM2427")


def test_bba_2025_2026_follows_the_oct_2025_program_sheet():
    ed = CATALOGS.get("2025-2026")
    bba = ed.degrees["BBA"]
    core = next(g for g in bba.groups if g.id == "business-core")
    assert "INT4001" not in core.courses and "INT4301" in core.courses
    assert sum(ed.courses[c].credits for c in core.courses) == 50
    humanities = next(g for g in bba.groups if g.id == "humanities")
    assert set(humanities.courses) == {"LIT2301", "HUM2306", "PHI2301", "PHI2302"}
    # INT 4301 no longer waits for INT 4001.
    assert "INT4001" not in repr(ed.courses["INT4301"].prereq)


def test_com_2301_and_leadership_in_the_bba_minors_2025_2026():
    ed = CATALOGS.get("2025-2026")
    comm = ed.minors["Communication Studies"]
    assert comm.groups_for("BAIS")[0].courses == ("COM1304", "COM2427")
    assert comm.groups_for("BBA")[0].courses == ("COM1304", "COM2301", "COM2427")
    orgs = ed.minors["Organizational Studies"]
    assert orgs.groups_for("BBA")[0].courses == ("COM2301", "COM1304")
    leadership = ed.minors["Leadership"]
    required = leadership.groups_for("BBA")[0].courses
    assert required == ("LDR1201", "LDR1202", "LDR2301", "HRD4303", "LDR4301")
    assert sum(ed.courses[c].credits for c in required) == 13  # plus one of the list: 16 SCH
