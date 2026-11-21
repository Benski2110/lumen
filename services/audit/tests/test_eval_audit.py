"""The audit accuracy report's comparison (eval/run.py), on the small invented sample catalog."""

import sys
from pathlib import Path

import yaml
from test_validator import GOOD_PLAN

from audit.catalog import CatalogSet
from audit.schemas import Plan
from audit.validator import validate_plan

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "eval"))
import run  # noqa: E402

BAD_PLAN = [{"term": "fall", "year": 2026, "courses": ["MTH2301"]}]  # no Calculus I before it


def result_of(catalog, terms):
    return validate_plan(catalog, Plan(program="BSCS", terms=terms))


def test_a_case_that_matches_has_no_disagreement(catalog):
    # Four light semesters and no specialization chosen: warnings, no errors; info is not a problem.
    expected = {
        "credits": 37,
        "problems": [{"kind": "NO_SPECIALIZATION"}] + [{"kind": "CREDIT_UNDERLOAD"}] * 4,
    }
    assert run.compare(expected, result_of(catalog, GOOD_PLAN)) == []


def test_credits_that_differ_are_listed(catalog):
    out = run.compare({"credits": 40}, result_of(catalog, GOOD_PLAN))
    assert out == ["degree credits: expected 40, Lumen counts 37"]


def test_a_problem_expected_but_not_reported_and_the_reverse(catalog):
    got = result_of(catalog, BAD_PLAN)
    assert ("PREREQ_UNMET", "MTH2301") in run.problems_of(got)
    out = run.compare({"problems": [{"kind": "PREREQ_UNMET", "course": "MTH9999"}]}, got)
    assert "problem expected but not reported: PREREQ_UNMET MTH9999" in out
    assert "problem reported but not expected: PREREQ_UNMET MTH2301" in out


def test_only_the_stated_fields_are_compared(catalog):
    assert run.compare({}, result_of(catalog, BAD_PLAN)) == []


def test_graduates_needs_no_error_and_every_group_met(catalog):
    assert run.graduates(result_of(catalog, BAD_PLAN)) is False
    out = run.compare({"graduates": True}, result_of(catalog, BAD_PLAN))
    assert out == ["graduates: expected True, Lumen says False"]


def test_unmet_groups_are_compared_by_id(catalog):
    got = result_of(catalog, GOOD_PLAN)
    unmet = sorted(g.id for g in got.requirements if not g.satisfied)
    assert run.compare({"unmet_groups": unmet}, got) == []
    assert run.compare({"unmet_groups": ["no-such-group"]}, got)[0].startswith(
        "unmet requirement groups"
    )


def test_run_case_and_the_report(catalog, tmp_path):
    case = {
        "id": "inv-1",
        "kind": "hand-audited",
        "source": {"by": "invented", "how": "test", "date": "2026-11-21"},
        "plan": {"program": "BSCS", "catalog_year": "SAMPLE", "terms": BAD_PLAN},
        "expected": {"problems": []},
    }
    (tmp_path / "inv-1.yaml").write_text(yaml.safe_dump(case))
    cases = run.load_cases(tmp_path)
    assert [c["id"] for c in cases] == ["inv-1"]
    outcome = run.run_case(cases[0], CatalogSet({"SAMPLE": catalog}))
    assert not outcome.agrees
    text = run.report([outcome], "2026-11-21 00:00", "abc")
    assert "Lumen agrees on 0 of 1 cases" in text
    assert "problem reported but not expected: PREREQ_UNMET MTH2301" in text
    assert "| inv-1 | hand-audited | BSCS" in text


def test_a_case_that_cannot_run_is_reported_not_fatal(catalog):
    case = {"id": "bad", "plan": {"program": "BSCS", "catalog_year": "NOPE"}, "expected": {}}
    outcome = run.run_case(case, CatalogSet({"SAMPLE": catalog}))
    assert outcome.error and not outcome.agrees


def test_no_cases_claims_nothing():
    assert "No reference cases yet" in run.report([], "2026-11-21 00:00", "abc")


def test_problem_kinds_the_source_is_silent_about_are_not_compared(catalog):
    got = result_of(catalog, GOOD_PLAN)  # four CREDIT_UNDERLOAD warnings and NO_SPECIALIZATION
    expected = {"problems": [{"kind": "NO_SPECIALIZATION"}]}
    assert run.compare(expected, got)  # the load warnings are unexpected
    expected["ignore_problems"] = ["CREDIT_UNDERLOAD"]
    assert run.compare(expected, got) == []
    text = run.report(
        [
            run.Outcome(
                {"id": "x", "plan": {}, "expected": {"ignore_problems": ["CREDIT_UNDERLOAD"]}},
                ["credits: expected 1, Lumen counts 2"],
            )
        ],
        "2026-11-21 00:00",
        "abc",
    )
    assert "Not compared (the source says nothing about them): CREDIT_UNDERLOAD." in text
