"""The accuracy set's scoring (eval/run.py), which must not mark a right answer wrong."""

import json
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "eval"))
from run import check, normalize  # noqa: E402


def test_normalize_reads_codes_and_the_spaces_models_write():
    assert normalize("Take CSC 2302 in Fall 2029") == "take csc2302 in fall 2029"
    assert normalize("the What‑If tab, you’ll") == "the what-if tab, you'll"
    assert normalize("FALL 2029") == "fall 2029"  # a season is not a course code


def test_check_all_none_and_defer():
    expect = {"all": ["CSC 3324", ["Fall 2029", "fall '29"]], "none": ["$"], "defer": True}
    assert check("CSC3324 moves to Fall 2029; ask your mentor.", expect) == []
    failed = check("It costs $40.", expect)
    assert failed == [
        "missing CSC 3324",
        "missing Fall 2029 / fall '29",
        "should not say $",
        "does not send the student to their mentor or an advisor",
    ]


def test_every_case_names_a_plan_that_exists():
    here = Path(__file__).resolve().parents[1] / "eval"
    cases = yaml.safe_load((here / "cases.yaml").read_text())
    plans = set(json.loads((here / "plans.json").read_text()))
    assert len({c["id"] for c in cases}) == len(cases)
    for c in cases:
        assert c.get("plan") is None or c["plan"] in plans, c["id"]
        assert c["expect"] and c["why"] and c["group"], c["id"]


def _questions(path):
    import re

    cases = yaml.safe_load(path.read_text()) or []
    return cases, {re.sub(r"[^a-z0-9 ]", "", c["ask"].lower()).strip() for c in cases}


def test_no_held_out_question_is_also_in_the_main_set():
    here = Path(__file__).resolve().parents[1] / "eval"
    main, main_asks = _questions(here / "cases.yaml")
    held, held_asks = _questions(here / "cases_heldout.yaml")
    assert not (main_asks & held_asks)
    assert len({c["id"] for c in held}) == len(held)
    assert not ({c["id"] for c in held} & {c["id"] for c in main})


def test_held_out_cases_are_well_formed():
    here = Path(__file__).resolve().parents[1] / "eval"
    plans = set(json.loads((here / "plans.json").read_text()))
    held, _ = _questions(here / "cases_heldout.yaml")
    for c in held:
        assert c.get("plan") is None or c["plan"] in plans, c["id"]
        assert c["expect"] and c["why"] and c["group"] and c["ask"], c["id"]
