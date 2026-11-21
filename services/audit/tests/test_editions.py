"""Several catalog editions and programs: loading, defaults and per-plan selection."""

import shutil

import pytest
import yaml
from conftest import BSCSC_PATH, SAMPLE_PATH
from fastapi.testclient import TestClient

from audit.api import app
from audit.catalog import CatalogError, UnknownCatalog, load_catalog, load_catalogs

PLAN = {"program": "BSCS", "specialization": "THY", "placements": ["MATH_ADVANCED"]}


def write_edition(root, year, entry_years, extra_courses=None, programs=None):
    """An edition folder built from the sample catalog: courses.yaml plus programs/<code>.yaml."""
    raw = yaml.safe_load(SAMPLE_PATH.read_text())
    degrees = raw.pop("degrees")
    raw["catalog_year"] = year
    raw["entry_years"] = entry_years
    raw["courses"].update(extra_courses or {})
    folder = root / year
    (folder / "programs").mkdir(parents=True)
    (folder / "courses.yaml").write_text(yaml.safe_dump(raw))
    for code, degree in (programs or degrees).items():
        (folder / "programs" / f"{code.lower()}.yaml").write_text(
            yaml.safe_dump({"degrees": {code: degree}})
        )
    return folder


@pytest.fixture
def root(tmp_path):
    write_edition(tmp_path, "2025-2026", [2025, 2026], {"NEW1001": {"title": "New", "credits": 3}})
    write_edition(tmp_path, "2023-2025", [2023, 2024])
    return tmp_path


def test_editions_load_oldest_first_and_default_to_the_oldest(root):
    catalogs = load_catalogs(root)
    assert catalogs.years == ["2023-2025", "2025-2026"]
    assert catalogs.default.year == "2023-2025"
    assert catalogs.get(None).year == "2023-2025"
    assert catalogs.get("2025-2026").entry_years == (2025, 2026)
    assert "NEW1001" in catalogs.get("2025-2026").courses
    assert "NEW1001" not in catalogs.get("2023-2025").courses


def test_unknown_edition_names_the_available_ones(root):
    with pytest.raises(UnknownCatalog, match="2023-2025, 2025-2026"):
        load_catalogs(root).get("1999-2000")


def test_a_program_file_per_degree_is_merged_into_the_edition(tmp_path):
    degrees = yaml.safe_load(SAMPLE_PATH.read_text())["degrees"]
    first = degrees["BSCS"]
    folder = write_edition(tmp_path, "2023-2025", [2023], programs={"BSCS": first, "OTHER": first})
    assert set(load_catalog(folder).degrees) == {"BSCS", "OTHER"}


def test_a_degree_defined_in_two_files_is_an_error(tmp_path):
    degrees = yaml.safe_load(SAMPLE_PATH.read_text())["degrees"]
    folder = write_edition(tmp_path, "2023-2025", [2023], programs={"BSCS": degrees["BSCS"]})
    shutil.copy(folder / "programs" / "bscs.yaml", folder / "programs" / "copy.yaml")
    with pytest.raises(CatalogError, match="defined twice"):
        load_catalog(folder)


def test_a_single_file_and_an_edition_folder_each_load_as_a_set(root):
    assert load_catalogs(SAMPLE_PATH).years == ["SAMPLE"]
    assert load_catalogs(root / "2025-2026").years == ["2025-2026"]


def test_an_empty_folder_is_an_error(tmp_path):
    with pytest.raises(CatalogError, match="No catalog editions"):
        load_catalogs(tmp_path)


def test_the_real_catalog_folder_loads_with_bscsc():
    catalogs = load_catalogs(BSCSC_PATH.parent)
    edition = catalogs.get("2023-2025")
    assert edition.entry_years == (2023, 2024)
    assert "BSCSC" in edition.degrees
    assert catalogs.default is edition


def client_for(monkeypatch, root):
    monkeypatch.setenv("LUMEN_CATALOG", str(root))
    return TestClient(app)


def test_catalogs_endpoint_lists_editions_with_entry_years_and_programs(monkeypatch, root):
    with client_for(monkeypatch, root) as client:
        listed = client.get("/catalogs").json()
        health = client.get("/health").json()
    assert [c["year"] for c in listed] == ["2023-2025", "2025-2026"]
    assert listed[1]["entry_years"] == [2025, 2026]
    assert listed[0]["degrees"][0]["code"] == "BSCS"
    assert (
        health["catalog_years"] == ["2023-2025", "2025-2026"]
        and health["catalog_year"] == "2023-2025"
    )


def test_courses_and_degrees_follow_the_requested_edition(monkeypatch, root):
    with client_for(monkeypatch, root) as client:
        old = {c["code"] for c in client.get("/courses").json()}
        new = {
            c["code"] for c in client.get("/courses", params={"catalog_year": "2025-2026"}).json()
        }
        assert client.get("/courses/NEW1001").status_code == 404
        assert (
            client.get("/courses/NEW1001", params={"catalog_year": "2025-2026"}).status_code == 200
        )
        assert (
            client.get("/degrees", params={"catalog_year": "2025-2026"}).json()[0]["code"] == "BSCS"
        )
        assert client.get("/courses", params={"catalog_year": "nope"}).status_code == 422
    assert new - old == {"NEW1001"}


def test_a_plan_is_checked_against_its_own_edition(monkeypatch, root):
    completed = [{"course": "NEW1001", "grade": "A"}]
    with client_for(monkeypatch, root) as client:

        def unknown(year):
            plan = {**PLAN, "completed": completed, "catalog_year": year}
            issues = client.post("/validate", json=plan).json()["issues"]
            return [i for i in issues if i["code"] == "UNKNOWN_COURSE"]

        assert unknown("2025-2026") == []
        assert len(unknown("2023-2025")) == 1
        assert len(unknown(None)) == 1  # no year: the oldest edition


def test_every_endpoint_rejects_an_unknown_catalog_year(monkeypatch, root):
    plan = {**PLAN, "catalog_year": "1999-2000"}
    start = {"start": {"term": "fall", "year": 2026}}
    with client_for(monkeypatch, root) as client:
        assert client.post("/validate", json=plan).status_code == 422
        assert client.post("/plan/needed", json={"plan": plan}).status_code == 422
        assert (
            client.post("/plan/generate", json={"plan": plan, "options": start}).status_code == 422
        )
        assert client.post("/plan/repair", json={"plan": plan, "options": start}).status_code == 422
        change = {"type": "fail_course", "course": "CSC2302"}
        assert (
            client.post("/plan/whatif", json={"plan": plan, "changes": [change]}).status_code == 422
        )


def test_planning_works_inside_a_chosen_edition(monkeypatch, root):
    plan = {**PLAN, "catalog_year": "2025-2026"}
    options = {"start": {"term": "fall", "year": 2026}}
    with client_for(monkeypatch, root) as client:
        res = client.post("/plan/generate", json={"plan": plan, "options": options})
    assert res.status_code == 200 and res.json()["validation"]["valid"] is True


def test_a_provisional_edition_needs_no_entry_years_and_says_so(monkeypatch, tmp_path):
    # Built from a chart, not a published catalog (A75): chosen by hand, never from an entry year.
    write_edition(tmp_path, "2025-2026", [2025])
    folder = write_edition(tmp_path, "2026-2027", [])
    courses = yaml.safe_load((folder / "courses.yaml").read_text())
    courses["provisional"] = True
    (folder / "courses.yaml").write_text(yaml.safe_dump(courses))
    catalogs = load_catalogs(tmp_path)
    assert catalogs.get("2026-2027").provisional and not catalogs.get("2025-2026").provisional
    with client_for(monkeypatch, tmp_path) as client:
        listed = {c["year"]: c for c in client.get("/catalogs").json()}
    assert listed["2026-2027"]["provisional"] is True and listed["2026-2027"]["entry_years"] == []
    assert listed["2025-2026"]["provisional"] is False
