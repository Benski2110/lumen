"""Checks on the real BSCSC catalog in data/catalog."""

import pytest

from audit.schemas import Plan
from audit.validator import degree_total, validate_plan

# A full four-year Computer Systems plan that follows every catalog rule.
CSYS_PLAN = [
    ("fall", 2026, ["FYE1101", "FAS0210", "ENG1301", "MTH1303", "MTH1304", "CSC1401"]),
    ("spring", 2027, ["FYE1102", "FAS1220", "COM1301", "MTH2301", "PHY1401", "CSC2302"]),
    ("fall", 2027, ["ENG2303", "PHY1402", "MTH2320", "CSC2306", "ARB1202", "FRN3210"]),
    ("spring", 2028, ["MTH3301", "CSC2305", "EGR2302", "HIS1301", "BIO1401"]),
    ("summer", 2028, ["FREE1", "FREE2"]),
    ("fall", 2028, ["CSC3351", "CSC3371", "CSC3323", "CSC3315", "CSC3324"]),
    ("spring", 2029, ["CSC3326", "CSC3373", "CSC3328", "CSC3376", "PHI2301"]),
    ("summer", 2029, ["EGR4300"]),
    ("fall", 2029, ["CSC3374", "CSC4308", "ART1301", "ECO1300", "SLP1101", "MINOR1"]),
    ("spring", 2030, ["EGR4402", "MINOR2", "MINOR3", "MINOR4", "MINOR5"]),
]


def csys_plan(terms=CSYS_PLAN, **kw):
    kw.setdefault("placements", ["FRN3210_ELIGIBLE"])
    return Plan(
        program="BSCSC",
        specialization="CSYS",
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms],
        **kw,
    )


@pytest.mark.parametrize("spec", ["CSYS", "ACS", "AI", "BDA", "SE"])
def test_every_specialization_totals_134_credits(bscsc, spec):
    assert degree_total(bscsc.degrees["BSCSC"], spec) == 134


def test_full_computer_systems_plan_is_clean(bscsc):
    result = validate_plan(bscsc, csys_plan())
    problems = [i for i in result.issues if i.severity != "info"]
    assert problems == []
    assert result.total_credits == 134
    assert all(g.satisfied for g in result.requirements)


def test_computing_elective_does_not_reuse_specialization_courses(bscsc):
    result = validate_plan(bscsc, csys_plan())
    by_id = {g.id: g for g in result.requirements}
    assert by_id["spec-elective"].courses == ["CSC3376"]
    assert by_id["computing-elective"].courses == ["CSC4308"]


def test_junior_classification_is_enforced(bscsc):
    # Analysis of Algorithms in the second year, before 60 credits are earned.
    early = [list(t) for t in CSYS_PLAN]
    early[2][2] = early[2][2] + ["CSC3323"]
    early[5][2] = [c for c in early[5][2] if c != "CSC3323"]
    result = validate_plan(bscsc, csys_plan([tuple(t) for t in early]))
    assert any(i.code == "PREREQ_UNMET" and i.course == "CSC3323" for i in result.issues)


def test_french_needs_placement(bscsc):
    result = validate_plan(bscsc, csys_plan(placements=[]))
    assert any(i.code == "PREREQ_UNMET" and i.course == "FRN3210" for i in result.issues)
