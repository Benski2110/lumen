import pytest

from audit.prereq_text import course_refs, parse_prereq_text

C = lambda code: {"course": code}  # noqa: E731


def test_a_single_course():
    p = parse_prereq_text("Prerequisite: CSC 1401")
    assert p.expr == C("CSC1401") and not p.ambiguities and not p.unrecognized and not p.notes


def test_a_comma_list_means_all_of_them():
    p = parse_prereq_text("Prerequisites: CSC 2302, PHY 1402")
    assert p.expr == {"all": [C("CSC2302"), C("PHY1402")]}
    assert parse_prereq_text("Prerequisite: CSC 3374, CSC 3326.").expr == {
        "all": [C("CSC3374"), C("CSC3326")]
    }


def test_and_and_ampersand_mean_all_of_them():
    assert parse_prereq_text("Prerequisite: MTH 1304 and MTH 2320").expr == {
        "all": [C("MTH1304"), C("MTH2320")]
    }
    assert parse_prereq_text("Prerequisite: MTH 1304 & MTH 2320").expr == {
        "all": [C("MTH1304"), C("MTH2320")]
    }


def test_or_means_any_of_them():
    assert parse_prereq_text("Prerequisite: SPN 1301 or SPN 1302").expr == {
        "any": [C("SPN1301"), C("SPN1302")]
    }


def test_a_serial_comma_before_or_makes_a_list_of_alternatives():
    p = parse_prereq_text("Prerequisite: MTH 1305, or MTH 1311, or MTH 1304")
    assert p.expr == {"any": [C("MTH1305"), C("MTH1311"), C("MTH1304")]} and not p.ambiguities
    p = parse_prereq_text("Prerequisite: ACC 2301, ECO 2302, or MTH 1304")
    assert p.expr == {"any": [C("ACC2301"), C("ECO2302"), C("MTH1304")]}


def test_a_repeated_prerequisite_line_is_one_requirement():
    p = parse_prereq_text("Prerequisite: COM 1304 Prerequisite: COM 1304")
    assert p.expr == C("COM1304") and not p.ambiguities


def test_different_prerequisite_lines_are_all_required_and_reported():
    p = parse_prereq_text("Prerequisite: CSC 3371 Prerequisite: CSC 3326")
    assert p.expr == {"all": [C("CSC3371"), C("CSC3326")]}
    assert p.ambiguities


@pytest.mark.parametrize("word", ["Junior", "junior", "JUNIOR"])
def test_classification(word):
    assert parse_prereq_text(f"Prerequisite: {word} classification").expr == {
        "classification": "junior"
    }


def test_a_bracketed_corequisite_marker_makes_that_course_a_corequisite():
    p = parse_prereq_text("Prerequisite: CSC 2302, PHY 1402 (corequisite)")
    assert p.expr == C("CSC2302") and p.coreqs == ["PHY1402"] and not p.unrecognized


def test_standing_means_classification():
    assert parse_prereq_text("Prerequisite: Junior standing").expr == {"classification": "junior"}


def test_freshman_classification_requires_nothing():
    p = parse_prereq_text("Prerequisite: Freshman classification")
    assert p.expr is None and p.notes
    p = parse_prereq_text("Prerequisite: MTH 1304, Freshman classification")
    assert p.expr == C("MTH1304")


def test_course_with_classification():
    p = parse_prereq_text("Prerequisite: CSC 2306, Junior classification")
    assert p.expr == {"all": [C("CSC2306"), {"classification": "junior"}]}


def test_approvals_cannot_be_checked_so_they_are_left_out_and_noted():
    p = parse_prereq_text("Prerequisite: SPN 1302 or Instructor’s consent")
    assert p.expr == C("SPN1302") and p.notes
    p = parse_prereq_text("Prerequisite: SSE Approval")
    assert p.expr is None and p.notes
    p = parse_prereq_text("Prerequisite: Registration by placement test only")
    assert p.expr is None and p.notes
    p = parse_prereq_text("Prerequisite: CSC 1402, MTH 1304 or equivalent")
    assert p.expr == C("CSC1402") and p.notes
    p = parse_prereq_text("Prerequisite: CSC 2302, CSC 3326 and Strong Programming skills (Python)")
    assert p.expr == {"all": [C("CSC2302"), C("CSC3326")]} and p.notes


def test_parentheses_group_alternatives():
    p = parse_prereq_text(
        "Prerequisite: CSC 2306 (or CSC 1402 or BAI 3301) and Junior classification"
    )
    assert p.expr == {
        "all": [{"any": [C("CSC2306"), C("CSC1402"), C("BAI3301")]}, {"classification": "junior"}]
    }
    assert not p.unrecognized


def test_or_equivalent_drops_the_item_it_attaches_to():
    p = parse_prereq_text("Prerequisites: ENG 2303, FRN 3310, or equivalent")
    assert p.expr == C("ENG2303") and p.notes == ["or equivalent"]
    p = parse_prereq_text("Prerequisite: MTH 1304 or equivalent")
    assert p.expr is None and p.notes


def test_named_phrases_expand_to_the_expression_the_caller_gives():
    macros = {"Successful completion of all FAS courses": {"all": [C("FAS0210"), C("FAS1220")]}}
    p = parse_prereq_text(
        "Prerequisites: Successful completion of all FAS courses, ENG 1301, COM 1301", macros
    )
    assert p.expr == {"all": [C("FAS0210"), C("FAS1220"), C("ENG1301"), C("COM1301")]}
    assert not p.unrecognized


def test_a_mixed_list_is_read_with_or_joining_its_neighbours_and_reported():
    p = parse_prereq_text("Prerequisite: CSC 1300, MTH 1388 or MTH 1305")
    assert p.expr == {"all": [C("CSC1300"), {"any": [C("MTH1388"), C("MTH1305")]}]}
    assert len(p.ambiguities) == 1 and "CSC1300" in p.ambiguities[0]
    p = parse_prereq_text("Prerequisite: BAI 3301 & SCM 3301 or BAI 3302")
    assert p.expr == {"all": [C("BAI3301"), {"any": [C("SCM3301"), C("BAI3302")]}]}
    assert p.ambiguities


def test_school_specific_alternatives_are_any_of_the_groups_and_reported():
    p = parse_prereq_text(
        "Prerequisite: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); "
        "or ACC 2301, ECO 2302 (SSAH)"
    )
    assert p.expr == {
        "any": [
            {"all": [C("ACC2302"), C("ECO2302")]},
            {"all": [C("ACC2301"), C("EGR2302")]},
            {"all": [C("ACC2301"), C("ECO2302")]},
        ]
    }
    assert p.ambiguities


def test_a_corequisite():
    p = parse_prereq_text("Corequisite: AER 3302")
    assert p.expr is None and p.coreqs == ["AER3302"]


def test_a_corequisite_beside_a_prerequisite_and_a_classification():
    p = parse_prereq_text(
        "Prerequisite: STA 2301, Corequisites: COM 2427 & Junior Classification "
        "Prerequisite: Junior classification"
    )
    assert p.coreqs == ["COM2427"]
    assert p.expr == {"all": [C("STA2301"), {"classification": "junior"}]}


def test_text_that_is_not_understood_is_reported_not_guessed():
    p = parse_prereq_text("Prerequisite: Concurrent enrollment in ARD and AWG")
    assert p.expr is None and p.unrecognized
    p = parse_prereq_text("Prerequisite: good attitude")
    assert p.expr is None and p.unrecognized == ["good attitude"]


def test_empty_text_has_no_requirement():
    p = parse_prereq_text("")
    assert p.expr is None and not p.coreqs


def test_course_refs():
    expr = {"all": [C("A1000"), {"any": [C("B1000"), {"classification": "junior"}]}]}
    assert course_refs(expr) == ["A1000", "B1000"]
    assert course_refs(None) == []


def test_equivalents_widen_every_reference():
    from audit.prereq_text import with_equivalents

    eq = {"MTH2320": ["MTH2303"]}
    either = {"any": [C("MTH2320"), C("MTH2303")]}
    assert with_equivalents(C("MTH2320"), eq) == either
    assert with_equivalents({"all": [C("MTH2301"), C("MTH2320")]}, eq) == {
        "all": [C("MTH2301"), either]
    }
    assert with_equivalents({"classification": "junior"}, eq) == {"classification": "junior"}
    assert with_equivalents(None, eq) is None
