"""Stage 2 engine tests: CP-SAT plan generation and repair on the sample catalog."""

from dataclasses import replace

import pytest

from audit.planner import PlannerError, PlanOptions, solve_plan
from audit.schemas import Plan

FALL_2026 = (2026, "fall")


def make_plan(terms=(), specialization="THY", **kw):
    kw.setdefault("placements", ["MATH_ADVANCED"])
    return Plan(
        program="BSCS",
        specialization=specialization,
        terms=[{"term": t, "year": y, "courses": c} for t, y, c in terms],
        **kw,
    )


def generate(catalog, plan=None, **opts):
    opts.setdefault("start", FALL_2026)
    return solve_plan(catalog, plan or make_plan(), PlanOptions(**opts))


def placed(result):
    return {c: t.label for t in result.plan.terms for c in t.courses}


def test_generated_plan_is_valid_and_complete(catalog):
    result = generate(catalog)
    assert result.status == "optimal"
    assert result.validation.valid
    assert all(g.satisfied for g in result.validation.requirements)
    codes = {i.code for i in result.validation.issues}
    assert not codes & {"PREREQ_UNMET", "COREQ_UNMET", "NOT_OFFERED", "DUPLICATE_COURSE"}


def test_generated_plan_finishes_as_early_as_the_prerequisite_chain_allows(catalog):
    # CSC1401 -> CSC2302 -> CSC3351 -> CSC3374 (spring only): four terms at best.
    result = generate(catalog)
    assert result.plan.terms[-1].label == "Spring 2028"
    assert placed(result)["CSC3374"] == "Spring 2028"


def test_corequisites_share_a_term(catalog):
    where = placed(generate(catalog))
    assert where["CSC1401"] == where["CSC1401L"]


def test_offering_terms_are_respected(catalog):
    where = placed(generate(catalog))
    assert where["CSC2306"].startswith("Spring")
    assert where["CSC3315"].startswith("Fall")


def test_open_group_is_filled_with_a_placeholder(catalog):
    assert "FREE1" in placed(generate(catalog))


def test_without_placement_the_prerequisite_course_is_added(catalog):
    result = generate(catalog, make_plan(placements=[]))
    assert result.validation.valid
    terms = [t.label for t in result.plan.terms]
    where = placed(result)
    assert terms.index(where["MTH1303"]) < terms.index(where["MTH1304"])


def test_summer_terms_can_be_excluded(catalog):
    result = generate(catalog, allow_summer=False)
    assert all(t.term != "summer" for t in result.plan.terms)


def test_term_load_never_exceeds_the_cap(catalog):
    result = generate(catalog)
    for term in result.plan.terms:
        assert sum(catalog.courses[c].credits for c in term.courses) <= 17


def test_passed_courses_are_not_planned_again(catalog):
    done = [{"course": "CSC1401", "grade": "B"}, {"course": "CSC1401L", "grade": "P"}]
    result = generate(catalog, make_plan(completed=done))
    assert result.validation.valid
    assert "CSC1401" not in placed(result)
    assert "CSC1401L" not in placed(result)


def test_failed_course_is_retaken(catalog):
    plan = make_plan(completed=[{"course": "CSC1401", "grade": "F"}])
    assert "CSC1401" in placed(generate(catalog, plan))


def test_course_that_must_count_twice_is_infeasible(catalog):
    # SYS needs CSC3374 for the specialization and again for the elective.
    result = generate(catalog, make_plan(specialization="SYS"))
    assert result.status == "infeasible"
    assert result.plan is None
    assert "Fall 2026" in result.message


def test_too_short_a_horizon_is_infeasible(catalog):
    assert generate(catalog, max_terms=2).status == "infeasible"


def test_forbidden_course_is_avoided_or_infeasible(catalog):
    # MTH1303 is optional with the placement; CSC2302 is core.
    assert "MTH1303" not in placed(generate(catalog, forbid=frozenset({"MTH1303"})))
    assert generate(catalog, forbid=frozenset({"CSC2302"})).status == "infeasible"


def test_pinned_course_goes_where_it_is_pinned(catalog):
    where = placed(generate(catalog, pin={"FREE1": (2027, "fall")}))
    assert where["FREE1"] == "Fall 2027"


def test_after_pushes_a_course_later(catalog):
    where = placed(generate(catalog, after={"CSC1401": FALL_2026}))
    assert where["CSC1401"] != "Fall 2026"


def test_without_a_specialization_a_stand_in_slot_is_planned(catalog):
    result = generate(catalog, make_plan(specialization=None))
    assert result.status == "optimal"
    assert "SPEC1" in placed(result)
    # Everything but the specialization is met; the plan still warns that none is chosen.
    unmet = [g.id for g in result.validation.requirements if not g.satisfied]
    assert unmet == []
    assert {i.code for i in result.validation.issues if i.severity == "error"} == set()


def test_fixing_errors_works_before_a_specialization_is_chosen(catalog):
    plan = make_plan([("fall", 2026, ["CSC2302"])], specialization=None)
    result = generate(catalog, plan, complete=False)
    assert result.plan is not None


def test_without_stand_in_slots_a_specialization_must_be_chosen(catalog):
    bare = replace(catalog, courses={c: k for c, k in catalog.courses.items() if c != "SPEC1"})
    with pytest.raises(PlannerError, match="Choose a specialization"):
        generate(bare, make_plan(specialization=None))


@pytest.mark.parametrize(
    ("plan", "message"),
    [
        (Plan(program="NOPE"), "not in the catalog"),
        (Plan(program="BSCS", specialization="NOPE"), "not a specialization"),
        (
            Plan(program="BSCS", specialization="THY", completed=[{"course": "X1", "grade": "A"}]),
            "not in the catalog",
        ),
        (
            Plan(
                program="BSCS",
                specialization="THY",
                completed=[{"course": "CSC1401", "grade": "Z"}],
            ),
            "unknown grade",
        ),
    ],
)
def test_bad_input_raises(catalog, plan, message):
    with pytest.raises(PlannerError, match=message):
        generate(catalog, plan)


def test_start_term_is_required_without_planned_terms(catalog):
    with pytest.raises(PlannerError, match="first semester"):
        solve_plan(catalog, make_plan())


# ---------- repair ----------


def test_repair_leaves_a_good_plan_untouched(catalog):
    good = generate(catalog).plan
    result = solve_plan(catalog, good)
    assert result.changes == []
    assert placed(result) == {c: t.label for t in good.terms for c in t.courses}


def test_repair_moves_a_course_whose_prerequisite_is_too_late(catalog):
    good = generate(catalog).plan
    # Put CSC2302 in the same term as CSC1401, which it needs first.
    terms = [t.model_copy(deep=True) for t in good.terms]
    for t in terms:
        if "CSC2302" in t.courses:
            t.courses.remove("CSC2302")
    terms[0].courses.append("CSC2302")
    broken = good.model_copy(update={"terms": terms})

    result = solve_plan(catalog, broken)
    assert result.validation.valid
    moved = [c for c in result.changes if c.course == "CSC2302"]
    assert len(moved) == 1 and moved[0].kind == "moved" and moved[0].before == "Fall 2026"
    # Everything else stays where the student had it.
    assert all(c.course == "CSC2302" for c in result.changes)


def test_repair_does_not_rebalance_a_valid_plan(catalog):
    # Fall 2027 has 6 credits (a warning). Repair must not add or move courses for it.
    light = make_plan(
        [
            ("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "MTH1311"]),
            ("spring", 2027, ["CSC2302", "CSC2306", "MTH2301", "FREE1"]),
            ("fall", 2027, ["CSC3315", "CSC3351"]),
            ("spring", 2028, ["CSC3374", "CSC4401"]),
        ]
    )
    result = solve_plan(catalog, light)
    assert result.changes == []


def test_repair_completes_a_partial_plan(catalog):
    partial = make_plan([("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "MTH1311"])])
    result = solve_plan(catalog, partial)
    assert result.validation.valid
    assert all(g.satisfied for g in result.validation.requirements)
    assert {c.kind for c in result.changes} == {"added"}


def test_repair_drops_a_course_already_passed(catalog):
    plan = make_plan(
        [("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "MTH1311"])],
        completed=[{"course": "MTH1311", "grade": "A"}],
    )
    result = solve_plan(catalog, plan)
    assert [(c.course, c.kind) for c in result.changes if c.kind == "removed"] == [
        ("MTH1311", "removed")
    ]


def test_planned_terms_outside_the_horizon_are_rejected(catalog):
    plan = make_plan([("fall", 2026, ["CSC1401", "CSC1401L"])])
    with pytest.raises(PlannerError, match="outside the planning horizon"):
        solve_plan(catalog, plan, PlanOptions(start=(2027, "spring")))


def test_fix_only_repair_does_not_complete_a_partial_plan(catalog):
    # CSC2302 sits with CSC1401, which it needs first; nothing else is planned.
    partial = make_plan(
        [
            ("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304", "CSC2302"]),
            ("spring", 2027, ["MTH1311"]),
        ]
    )
    result = solve_plan(catalog, partial, PlanOptions(complete=False))
    assert result.validation.valid
    assert placed(result).keys() == {"CSC1401", "CSC1401L", "MTH1304", "CSC2302", "MTH1311"}
    assert [(c.course, c.kind) for c in result.changes] == [("CSC2302", "moved")]


def test_fix_only_repair_adds_a_missing_prerequisite(catalog):
    # CSC3351 needs CSC2302, which is nowhere in the plan.
    partial = make_plan(
        [
            ("fall", 2026, ["CSC1401", "CSC1401L", "MTH1304"]),
            ("spring", 2027, []),
            ("fall", 2027, ["CSC3351"]),
        ]
    )
    result = solve_plan(catalog, partial, PlanOptions(complete=False))
    assert result.validation.valid
    assert {(c.course, c.kind) for c in result.changes} == {("CSC2302", "added")}


def test_repair_starts_at_an_empty_first_semester(catalog):
    # The planner UI adds an empty semester and asks for suggestions straight away.
    empty = make_plan([("fall", 2026, [])])
    result = solve_plan(catalog, empty)
    assert result.validation.valid
    assert min((t.year, t.term) for t in result.plan.terms if t.courses) == (2026, "fall")


def test_a_frozen_term_keeps_its_courses_and_takes_nothing_new(catalog):
    # A semester read from a transcript is under way: only what the student is taking is in it.
    plan = make_plan([("fall", 2026, ["CSC1401", "CSC1401L"])])
    free = generate(catalog, plan)
    frozen = generate(catalog, plan, freeze=frozenset({FALL_2026}))
    fall = next(t for t in frozen.plan.terms if t.label == "Fall 2026")
    assert sorted(fall.courses) == ["CSC1401", "CSC1401L"]
    assert placed(frozen)["CSC1401"] == "Fall 2026"
    assert [
        c for t in frozen.plan.terms for c in t.courses if c != "CSC1401"
    ]  # the rest is planned later
    # Without the freeze the solver fills Fall 2026 with more courses.
    assert len(next(t for t in free.plan.terms if t.label == "Fall 2026").courses) > 1
