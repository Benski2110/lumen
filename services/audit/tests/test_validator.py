from audit.catalog import Group
from audit.schemas import Plan
from audit.validator import core_courses, validate_plan


def codes(result, severity=None):
    return {(i.code, i.course) for i in result.issues if severity in (None, i.severity)}


def plan(terms, **kw):
    return Plan(program="BSCS", terms=terms, **kw)


GOOD_PLAN = [
    {"term": "summer", "year": 2026, "courses": ["MTH1303"]},
    {"term": "fall", "year": 2026, "courses": ["MTH1304", "MTH1311", "CSC1401", "CSC1401L"]},
    {"term": "spring", "year": 2027, "courses": ["MTH2301", "CSC2302", "CSC2306"]},
    {"term": "fall", "year": 2027, "courses": ["CSC3315", "CSC3351"]},
    {"term": "spring", "year": 2028, "courses": ["CSC4401", "CSC3374"]},
]


def test_good_plan_has_no_errors(catalog):
    result = validate_plan(catalog, plan(GOOD_PLAN))
    assert result.valid, result.issues
    assert all(g.satisfied for g in result.requirements if g.id == "core")
    assert result.total_credits == 37


def test_terms_are_ordered_regardless_of_input_order(catalog):
    assert validate_plan(catalog, plan(list(reversed(GOOD_PLAN)))).valid


def test_missing_prerequisite(catalog):
    result = validate_plan(catalog, plan([{"term": "fall", "year": 2026, "courses": ["CSC2302"]}]))
    assert not result.valid
    assert ("PREREQ_UNMET", "CSC2302") in codes(result, "error")


def test_grade_below_minimum(catalog):
    p = plan(
        [{"term": "spring", "year": 2027, "courses": ["CSC2306"]}],
        completed=[{"course": "CSC1401", "grade": "D"}, {"course": "CSC1401L", "grade": "Z"}],
    )
    assert ("INVALID_GRADE", "CSC1401L") in codes(validate_plan(catalog, p))
    p.completed[1].grade = "B"
    assert ("PREREQ_UNMET", "CSC2306") in codes(validate_plan(catalog, p), "error")


def test_placement_satisfies_or_branch(catalog):
    p = plan([{"term": "fall", "year": 2026, "courses": ["MTH1311"]}])
    assert ("PREREQ_UNMET", "MTH1311") in codes(validate_plan(catalog, p))
    p.placements = ["MATH_ADVANCED"]
    assert ("PREREQ_UNMET", "MTH1311") not in codes(validate_plan(catalog, p))


def test_concurrent_prerequisite_in_same_term(catalog):
    p = plan(
        [{"term": "fall", "year": 2026, "courses": ["CSC2302", "MTH1304"]}],
        completed=[{"course": "CSC1401", "grade": "A"}, {"course": "MTH1303", "grade": "A"}],
    )
    assert ("PREREQ_UNMET", "CSC2302") not in codes(validate_plan(catalog, p))


def test_corequisite_missing(catalog):
    p = plan([{"term": "fall", "year": 2026, "courses": ["CSC1401"]}])
    assert ("COREQ_UNMET", "CSC1401") in codes(validate_plan(catalog, p), "error")


def test_offering_and_credit_load(catalog):
    p = plan([{"term": "fall", "year": 2026, "courses": ["CSC2306", "MTH1303"]}])
    result = validate_plan(catalog, p)
    assert ("NOT_OFFERED", "CSC2306") in codes(result, "warning")
    assert ("CREDIT_UNDERLOAD", None) in codes(result, "warning")


def test_unknown_program(catalog):
    result = validate_plan(catalog, Plan(program="BBA"))
    assert not result.valid and result.issues[0].code == "UNKNOWN_PROGRAM"


def status(result, group_id):
    return next(g for g in result.requirements if g.id == group_id)


def test_a_course_counts_toward_one_requirement_only(catalog):
    result = validate_plan(catalog, plan(GOOD_PLAN, specialization="SYS"))
    assert status(result, "spec").satisfied
    assert status(result, "spec").courses == ["CSC3374"]
    # CSC3374 is used by the specialization, so it cannot also fill the elective.
    assert not status(result, "elective").satisfied
    # Leftover MTH1303 and MTH2301 fill the open free-elective credit.
    assert status(result, "free").courses == ["MTH1303"]


def test_specialization_choice(catalog):
    assert ("NO_SPECIALIZATION", None) in codes(validate_plan(catalog, plan(GOOD_PLAN)))
    result = validate_plan(catalog, plan(GOOD_PLAN, specialization="NOPE"))
    assert not result.valid


def test_classification_prerequisite():
    from audit.requirements import StudentContext, parse, unmet

    junior = parse({"classification": "junior"})
    assert unmet(junior, StudentContext(credits_earned=59)) == [
        "Junior classification (60+ credits)"
    ]
    assert unmet(junior, StudentContext(credits_earned=60)) == []


def test_load_needing_approval_vs_hard_maximum(catalog):
    heavy = ["MTH1303", "MTH1304", "CSC1401", "CSC1401L", "CSC2306", "CSC3315", "CSC3351"]  # 19
    result = validate_plan(catalog, plan([{"term": "fall", "year": 2026, "courses": heavy}]))
    assert ("CREDIT_OVERLOAD_APPROVAL", None) in codes(result, "warning")
    heavier = heavy + ["CSC4401"]  # 23 credits
    result = validate_plan(catalog, plan([{"term": "fall", "year": 2026, "courses": heavier}]))
    assert ("CREDIT_OVERLOAD", None) in codes(result, "error")


def test_a_semester_with_fewer_than_three_core_courses_gets_an_info_note(catalog):
    result = validate_plan(catalog, plan(GOOD_PLAN, specialization="THY"))
    notes = {i.term for i in result.issues if i.code == "FEW_CORE_COURSES"}
    # Fall 2027 and Spring 2028 have two core courses; summers are never noted.
    assert notes == {"Fall 2027", "Spring 2028"}
    assert all(i.severity == "info" for i in result.issues if i.code == "FEW_CORE_COURSES")
    assert result.valid


def test_general_education_minor_and_free_electives_are_not_core(catalog):
    groups = [
        Group(
            id="ge",
            name="GE",
            area="General Education",
            kind="all",
            credits=3,
            courses=("MTH1303",),
        ),
        Group(
            id="major",
            name="Major",
            area="Computer Science Core",
            kind="all",
            credits=3,
            courses=("CSC1401",),
        ),
    ]
    core = core_courses(catalog, groups)
    assert "CSC1401" in core and "MTH1303" not in core
    assert "SPEC1" in core  # specialization slots always count


def test_only_one_free_elective_may_be_pass_fail(catalog):
    # A49: a second free elective graded P is flagged for the mentor.
    from dataclasses import replace

    degree = catalog.degrees["BSCS"]
    groups = tuple(replace(g, credits=6) if g.id == "free" else g for g in degree.groups)
    courses = {**catalog.courses, "FREE2": replace(catalog.courses["FREE1"], code="FREE2")}
    cat = replace(catalog, courses=courses, degrees={"BSCS": replace(degree, groups=groups)})

    def flagged(*grades):
        done = [{"course": c, "grade": g} for c, g in zip(["FREE1", "FREE2"], grades, strict=True)]
        return ("PASS_FAIL_ELECTIVES", None) in codes(validate_plan(cat, plan([], completed=done)))

    assert not flagged("P", "B")
    assert flagged("P", "P")


def test_a_program_can_turn_off_the_core_courses_preference(catalog):
    # A51: SSAH programs set core_per_term to 0, so a General Education semester gets no note.
    from dataclasses import replace

    light = [{"term": "fall", "year": 2026, "courses": ["MTH1303"]}]
    assert ("FEW_CORE_COURSES", None) in codes(validate_plan(catalog, plan(light)))
    degree = replace(catalog.degrees["BSCS"], core_per_term=0)
    off = replace(catalog, degrees={"BSCS": degree})
    assert ("FEW_CORE_COURSES", None) not in codes(validate_plan(off, plan(light)))
