import pytest

from audit.requirements import StudentContext, meets_grade, parse, unmet


def ctx(history=None, current=(), placements=()):
    return StudentContext(history or {}, frozenset(current), frozenset(placements))


def test_course_with_min_grade():
    req = parse({"course": "CSC1401", "min_grade": "C"})
    assert unmet(req, ctx({"CSC1401": "B"})) == []
    assert unmet(req, ctx({"CSC1401": "C-"})) == ["CSC1401 (min C)"]
    assert unmet(req, ctx({"CSC1401": None})) == []  # planned, assumed passing


def test_failed_course_does_not_count():
    assert unmet(parse({"course": "X"}), ctx({"X": "F"})) == ["X"]


def test_or_alternative_with_placement():
    req = parse({"any": [{"course": "MTH1303"}, {"placement": "MATH_ADVANCED"}]})
    assert unmet(req, ctx(placements=["MATH_ADVANCED"])) == []
    assert unmet(req, ctx({"MTH1303": "A"})) == []
    assert unmet(req, ctx()) == ["one of (MTH1303 or placement MATH_ADVANCED)"]


def test_and_reports_each_missing_part():
    req = parse({"all": [{"course": "A"}, {"course": "B"}]})
    assert unmet(req, ctx({"A": "A"})) == ["B"]


def test_concurrent_enrollment():
    req = parse({"course": "MTH1304", "concurrent": True})
    assert unmet(req, ctx(current=["MTH1304"])) == []
    assert unmet(parse({"course": "MTH1304"}), ctx(current=["MTH1304"])) == ["MTH1304"]


def test_invalid_expressions_rejected():
    with pytest.raises(ValueError):
        parse({"course": "A", "any": []})
    with pytest.raises(ValueError):
        parse({"course": "A", "min_grade": "Z"})


def test_grade_scale():
    assert meets_grade("A-", "B+")
    assert not meets_grade("D+", "C-")


def test_pass_fail_grades():
    assert meets_grade("P", "D")
    assert not meets_grade("P", "C")
    assert not meets_grade("NRP", "D")
    # Transfer credit is granted for C- or better only (A55).
    assert meets_grade("TR", "C-")
    assert not meets_grade("TR", "C")


def test_a_plus_and_withdrawal_grades():
    # Both appear on real AUI transcripts (A23).
    assert meets_grade("A+", "A")
    assert meets_grade("A+", "D")
    assert not meets_grade("W", "D")  # a withdrawal earns nothing
