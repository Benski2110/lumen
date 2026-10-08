import pytest

from audit.catalog import CatalogError, parse_catalog
from audit.graph import build_graph, check_acyclic, prerequisite_closure, unlocks


def test_sample_catalog_loads(catalog):
    assert "BSCS" in catalog.degrees
    assert catalog.courses["CSC2302"].prereq is not None


def test_closure_and_unlocks(catalog):
    g = build_graph(catalog)
    assert {"CSC2302", "CSC1401", "MTH1304"} <= prerequisite_closure(g, "CSC3315")
    assert "CSC4401" in unlocks(g, "CSC1401")


def test_mutual_corequisites_are_not_a_cycle(catalog):
    check_acyclic(catalog)  # CSC1401 <-> CSC1401L must not raise


def _course(prereq=None, coreq=None):
    return {"title": "t", "credits": 3, "prereq": prereq, "coreq": coreq}


def test_prerequisite_cycle_detected():
    raw = {"courses": {"A": _course({"course": "B"}), "B": _course({"course": "A"})}}
    with pytest.raises(CatalogError, match="cycle"):
        check_acyclic(parse_catalog(raw))


def test_unknown_reference_rejected():
    with pytest.raises(CatalogError, match="unknown course"):
        parse_catalog({"courses": {"A": _course({"course": "NOPE"})}})
