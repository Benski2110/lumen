"""Checks on the real BSCSC catalog in data/catalog."""

import pytest

from audit.planner import PlanOptions, solve_plan
from audit.requirements import StudentContext, unmet
from audit.schemas import Plan, SwitchSpecialization
from audit.validator import degree_total, validate_plan
from audit.whatif import run_whatif

# Years 1-3 are the same for every specialization.
COMMON_TERMS = [
    ("fall", 2026, ["FYE1101", "FAS0210", "ENG1301", "MTH1303", "MTH1304", "CSC1401"]),
    ("spring", 2027, ["FYE1102", "FAS1220", "COM1301", "MTH2301", "PHY1401", "CSC2302"]),
    ("fall", 2027, ["ENG2303", "PHY1402", "MTH2320", "CSC2306", "ARB1202", "FRN3210"]),
    ("spring", 2028, ["MTH3301", "CSC2305", "EGR2302", "HIS1301", "BIO1401"]),
    ("summer", 2028, ["FREE1", "FREE2"]),
    ("fall", 2028, ["CSC3351", "CSC3371", "CSC3323", "CSC3315", "CSC3324"]),
]

# Final three regular terms per specialization: 6 SCH required, 3 SCH specialization
# elective and the 3 SCH computing elective, placed where their prerequisites allow.
SPEC_TERMS = {
    "CSYS": [
        ["CSC3326", "CSC3373", "CSC3328", "CSC3376", "PHI2301"],
        ["CSC3374", "CSC4308", "ART1301", "ECO1300", "SLP1101", "MINOR1"],
        ["EGR4402", "MINOR2", "MINOR3", "MINOR4", "MINOR5"],
    ],
    "ACS": [
        ["CSC3326", "CSC3309", "CSC4308", "CSC3328", "PHI2301"],
        ["CSC3374", "CSC3376", "ART1301", "ECO1300", "SLP1101", "MINOR1"],
        ["EGR4402", "MINOR2", "MINOR3", "MINOR4", "MINOR5"],
    ],
    "AI": [
        ["CSC3326", "CSC3309", "CSC3376", "PHI2301", "MINOR1"],
        ["CSC3374", "CSC3347", "CSC3310", "ART1301", "ECO1300", "SLP1101"],
        ["EGR4402", "MINOR2", "MINOR3", "MINOR4", "MINOR5"],
    ],
    "BDA": [
        ["CSC3326", "CSC4351", "CSC3376", "PHI2301", "MINOR1"],
        ["CSC3374", "CSC3331", "ART1301", "ECO1300", "SLP1101", "MINOR2"],
        ["EGR4402", "CSC4352", "MINOR3", "MINOR4", "MINOR5"],
    ],
    "SE": [
        ["CSC3326", "CSC3357", "CSC3376", "PHI2301", "MINOR1"],
        ["CSC3374", "CSC4307", "ART1301", "ECO1300", "SLP1101", "MINOR2"],
        ["EGR4402", "CSC4309", "MINOR3", "MINOR4", "MINOR5"],
    ],
}

SPECIALIZATIONS = list(SPEC_TERMS)


def full_plan_terms(spec):
    spring, fall, final = SPEC_TERMS[spec]
    # The internship is done in Summer 2029 and EGR 4300 registered the fall after (A44).
    fall = ["EGR4300" if c == "ART1301" else c for c in fall]
    return COMMON_TERMS + [
        ("spring", 2029, spring),
        ("summer", 2029, ["ART1301"]),
        ("fall", 2029, fall),
        ("spring", 2030, final),
    ]


CSYS_PLAN = full_plan_terms("CSYS")


def make_plan(spec, terms=None, **kw):
    kw.setdefault("placements", ["FRN3210_ELIGIBLE"])
    return Plan(
        program="BSCSC",
        specialization=spec,
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms or full_plan_terms(spec)],
        **kw,
    )


def csys_plan(terms=None, **kw):
    return make_plan("CSYS", terms, **kw)


def test_catalog_has_all_five_specializations(bscsc):
    assert set(bscsc.degrees["BSCSC"].specializations) == set(SPECIALIZATIONS)


@pytest.mark.parametrize("spec", SPECIALIZATIONS)
def test_every_specialization_totals_134_credits(bscsc, spec):
    assert degree_total(bscsc.degrees["BSCSC"], spec) == 134


@pytest.mark.parametrize("spec", SPECIALIZATIONS)
def test_full_four_year_plan_is_clean_for_every_specialization(bscsc, spec):
    result = validate_plan(bscsc, make_plan(spec))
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


# ---------- stage 2: plan generation and repair ----------


@pytest.mark.parametrize("spec", SPECIALIZATIONS)
def test_generated_plan_is_clean_for_every_specialization(bscsc, spec):
    plan = Plan(program="BSCSC", specialization=spec, placements=["FRN3210_ELIGIBLE"])
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall")))
    assert result.status in ("optimal", "feasible")
    assert [i for i in result.validation.issues if i.severity != "info"] == []
    assert result.validation.total_credits == 134
    for term in result.plan.terms:
        assert sum(bscsc.courses[c].credits for c in term.courses) <= 17
    # Eight fall/spring terms is the normal four-year load; summers may shorten it.
    assert len([t for t in result.plan.terms if t.term != "summer"]) <= 8
    # Minor and free-elective slots are spread out, not piled into one semester (A22).
    for term in result.plan.terms:
        assert sum(bscsc.courses[c].placeholder for c in term.courses) <= 2, term.label


@pytest.mark.parametrize("spec", [*SPECIALIZATIONS, None])
def test_generated_plans_prefer_two_csc_courses_a_semester(bscsc, spec):
    # A43: from the third fall/spring semester on (the first two can hold only one CSC
    # course), every semester has at least two full CSC courses.
    assert bscsc.degrees["BSCSC"].major_prefixes == ("CSC",)
    plan = Plan(program="BSCSC", specialization=spec, placements=["FRN3210_ELIGIBLE"])
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall")))
    regular = [t for t in result.plan.terms if t.term != "summer"]
    counts = {
        t.label: sum(
            1 for c in t.courses if c.startswith(("CSC", "SPEC")) and bscsc.courses[c].credits >= 3
        )
        for t in regular[2:]
    }
    assert all(n >= 2 for n in counts.values()), counts


def test_without_a_french_placement_the_french_sequence_is_planned(bscsc):
    # A41: FRN 1305 -> 1308 -> 2310 leads to FRN 3210 when no placement is set.
    plan = Plan(program="BSCSC", specialization="CSYS")
    result = solve_plan(bscsc, plan, PlanOptions(start=(2026, "fall")))
    assert result.status in ("optimal", "feasible"), result.message
    order = [c for t in result.plan.terms for c in t.courses if c.startswith("FRN")]
    assert order == ["FRN1305", "FRN1308", "FRN2310", "FRN3210"]
    assert result.validation.valid


def test_repair_keeps_the_clean_sample_plan(bscsc):
    result = solve_plan(bscsc, csys_plan())
    assert result.changes == []


def test_repair_fixes_early_algorithms(bscsc):
    early = [list(t) for t in CSYS_PLAN]
    early[2][2] = early[2][2] + ["CSC3323"]
    early[5][2] = [c for c in early[5][2] if c != "CSC3323"]
    result = solve_plan(bscsc, csys_plan([tuple(t) for t in early]))
    assert result.validation.valid
    assert [(c.course, c.kind, c.before) for c in result.changes] == [
        ("CSC3323", "moved", "Fall 2027")
    ]


@pytest.mark.parametrize("spec", [s for s in SPECIALIZATIONS if s != "CSYS"])
def test_switching_specialization_does_not_pile_on_courses(bscsc, spec):
    # A21: the old specialization's planned courses are released, and repair does not
    # add courses that only push out minor or free-elective placeholders. One kept
    # course is allowed: dropping all three CSYS courses from Spring 2029 would leave it
    # below the 12-credit minimum (A18).
    result = run_whatif(
        bscsc,
        csys_plan(),
        [SwitchSpecialization(type="switch_specialization", specialization=spec)],
    )
    scenario = result.scenario
    assert scenario.validation.valid
    assert scenario.validation.total_credits <= 134 + 3
    counted = {c for g in scenario.validation.requirements for c in g.courses}
    csys = {c for g in bscsc.degrees["BSCSC"].specializations["CSYS"].groups for c in g.courses}
    kept = csys & {c for t in scenario.plan.terms for c in t.courses}
    assert kept <= counted


def test_com_2427_counts_toward_art_in_the_2023_2025_edition(bscsc):
    """COM 2427 is COM 2327 under its newer number (A46)."""
    for code in ("COM2427", "COM2327"):
        plan = Plan(program="BSCSC", completed=[{"course": code, "grade": "A"}])
        art = next(g for g in validate_plan(bscsc, plan).requirements if g.id == "art")
        assert art.satisfied and art.courses == [code]


def test_bscsc_lists_its_minors_and_a_plan_records_one(bscsc):
    assert "Communication Studies" in bscsc.degrees["BSCSC"].minors
    assert "Computer Science" not in bscsc.degrees["BSCSC"].minors  # outside Computing only
    ok = validate_plan(bscsc, Plan(program="BSCSC", minor="Communication Studies"))
    assert "UNKNOWN_MINOR" not in {i.code for i in ok.issues}
    bad = validate_plan(bscsc, Plan(program="BSCSC", minor="Computer Science"))
    assert "UNKNOWN_MINOR" in {i.code for i in bad.issues}


def test_open_groups_take_their_own_slots_first(bscsc):
    # Leftover courses (here French and a free slot) must not crowd the minor's own slots out.
    completed = [
        {"course": c, "grade": "A", "term": "fall", "year": 2025}
        for c in ["FRN1305", "FRN1308", "FREE1", *(f"MINOR{n}" for n in range(1, 6)), "FREE2"]
    ]
    result = validate_plan(bscsc, Plan(program="BSCSC", completed=completed))
    groups = {g.id: g for g in result.requirements}
    assert groups["minor"].courses == ["MINOR1", "MINOR2", "MINOR3", "MINOR4", "MINOR5"]
    assert groups["free-electives"].courses == ["FREE1", "FREE2"]


def test_mis3301_can_stand_in_for_csc3351_before_csc4307(bscsc):
    # A11, confirmed by the Mentor Admins (2026-10-18): "CSC 3326, CSC 3351 or MIS 3301".
    prereq = bscsc.courses["CSC4307"].prereq

    def missing(*done):
        history = {code: "B" for code in done}
        ctx = StudentContext(
            history=history, current=frozenset(), placements=frozenset(), credits_earned=90
        )
        return unmet(prereq, ctx)

    assert missing("CSC3326", "CSC3351") == []
    assert missing("CSC3326", "MIS3301") == []
    assert missing("CSC3326") != []


def test_linear_algebra_and_matrix_theory_stands_in_for_mth2320(bscsc):
    # MTH 2303 meets the linear algebra requirement and every prerequisite naming MTH 2320 (A59).
    terms = [(t, y, ["MTH2303" if c == "MTH2320" else c for c in cs]) for t, y, cs in CSYS_PLAN]
    result = validate_plan(bscsc, csys_plan(terms))
    assert [i for i in result.issues if i.severity != "info"] == []
    assert all(g.satisfied for g in result.requirements)

    ctx = StudentContext(
        history={"MTH2303": "B"}, current=frozenset(), placements=frozenset(), credits_earned=60
    )
    for code in ("MTH2304", "EGR3392"):
        assert unmet(bscsc.courses[code].prereq, ctx) == []
