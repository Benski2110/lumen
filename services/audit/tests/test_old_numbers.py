"""Older and cross-listed course numbers on real transcripts count as today's course (A48):
CSC 2309 is CSC 3308, CHE 1302 is CHE 1402, EGR 3328 is CSC 3328. They earn their own
credits and are never planned."""

from audit.needed import needed_courses
from audit.planner import PlanOptions, solve_plan
from audit.schemas import Plan, TermRef
from audit.validator import validate_plan

OLD = [
    {"course": "CHE1302", "grade": "A-", "term": "spring", "year": 2024},
    {"course": "CSC2309", "grade": "C+", "term": "spring", "year": 2022},
    {"course": "EGR3328", "grade": "C+", "term": "spring", "year": 2026},
]


def bsge(completed, terms=()):
    return Plan(program="BSGE", specialization="MCT", completed=completed, terms=list(terms))


def group(result, group_id):
    return next(g for g in result.requirements if g.id == group_id)


def test_old_numbers_meet_the_requirements_of_todays_courses(bscsc):
    result = validate_plan(bscsc, bsge(OLD))
    assert "CHE1402" not in group(result, "basic-science").missing
    assert "CSC3308" not in group(result, "eng-core").missing
    assert group(result, "thematic-elective").satisfied
    assert not [i for i in result.issues if i.course in {"CHE1302", "CSC2309", "EGR3328"}]


def test_old_numbers_earn_their_own_credits_once(bscsc):
    assert validate_plan(bscsc, bsge(OLD)).earned_credits == 9  # CHE 1302 is 3 SCH, not 4
    both = [*OLD, {"course": "CHE1402", "grade": "B", "term": "fall", "year": 2024}]
    assert validate_plan(bscsc, bsge(both)).earned_credits == 9


def test_an_old_number_meets_a_prerequisite_on_todays_course(bscsc):
    terms = [{"term": "fall", "year": 2026, "courses": ["EGR3304"]}]  # needs CHE 1402
    issues = validate_plan(bscsc, bsge(OLD, terms)).issues
    assert ("PREREQ_UNMET", "EGR3304") not in {(i.code, i.course) for i in issues}


def test_still_needed_neither_asks_for_todays_course_nor_offers_the_old_number(bscsc):
    result = needed_courses(bscsc, bsge(OLD), TermRef(term="fall", year=2026))
    listed = {c.code for g in result.groups for c in g.courses}
    assert not listed & {"CHE1402", "CSC3308", "CSC3328", "CHE1302", "CSC2309", "EGR3328"}


def test_the_planner_neither_repeats_todays_course_nor_plans_an_old_number(bscsc):
    options = PlanOptions(start=(2026, "fall"), max_terms=20, time_limit=20)
    result = solve_plan(bscsc, bsge(OLD), options)
    planned = {c for t in result.plan.terms for c in t.courses}
    assert result.status in ("optimal", "feasible")
    assert not planned & {"CHE1402", "CSC3308", "CSC3328", "CHE1302", "CSC2309", "EGR3328"}
