from pathlib import Path

from fastapi.testclient import TestClient

from audit.api import app

SAMPLE_PATH = Path(__file__).resolve().parent / "fixtures" / "sample.yaml"


def test_health_and_validate():
    with TestClient(app) as client:
        assert client.get("/health").json()["status"] == "ok"
        assert client.get("/courses/csc2302").json()["code"] == "CSC2302"
        assert client.get("/courses/NOPE").status_code == 404

        # No catalog year means the oldest edition.
        degrees = {d["code"]: d for d in client.get("/degrees").json()}
        sse = {"BSCSC", "BSEMS", "BSGE", "BSRESE"}
        ssah = {"BACS", "BAIS", "BSESS", "BSHRD", "BSPSY", "BSTPM"}
        assert set(degrees) == sse | ssah | {"BBA"}
        bba = {s["code"] for s in degrees["BBA"]["specializations"]}
        assert bba == {"FIN", "MGT", "MKT", "IB", "LSCM", "BAI"}
        assert degrees["BSTPM"]["specialization_label"] == "Concentration"
        specs = {s["code"] for s in degrees["BSCSC"]["specializations"]}
        assert specs == {"ACS", "AI", "BDA", "CSYS", "SE"}
        assert degrees["BSGE"]["specialization_label"] == "Thematic area"
        csys = next(s for s in degrees["BSCSC"]["specializations"] if s["code"] == "CSYS")
        assert set(csys["required"]) == {"CSC3373", "CSC3328"}
        newest = {d["code"]: d for d in client.get("/degrees?catalog_year=2025-2026").json()}
        assert "CSEC" in {s["code"] for s in newest["BSCSC"]["specializations"]}

        res = client.post(
            "/validate",
            json={
                "program": "BSCS",
                "terms": [{"term": "fall", "year": 2026, "courses": ["CSC2302"]}],
            },
        )
        assert res.status_code == 200
        assert res.json()["valid"] is False


def test_planning_endpoints(monkeypatch):
    monkeypatch.setenv("LUMEN_CATALOG", str(SAMPLE_PATH))
    plan = {"program": "BSCS", "specialization": "THY", "placements": ["MATH_ADVANCED"]}
    options = {"start": {"term": "fall", "year": 2026}}
    with TestClient(app) as client:
        res = client.post("/plan/generate", json={"plan": plan, "options": options})
        assert res.status_code == 200
        generated = res.json()
        assert generated["status"] == "optimal"
        assert generated["validation"]["valid"] is True

        res = client.post("/plan/repair", json={"plan": generated["plan"]})
        assert res.status_code == 200
        assert res.json()["changes"] == []

        change = {"type": "fail_course", "course": "CSC2302"}
        res = client.post("/plan/whatif", json={"plan": generated["plan"], "changes": [change]})
        assert res.status_code == 200
        assert res.json()["baseline"]["valid"] is True
        assert res.json()["scenario"]["validation"]["valid"] is True

        # No terms and no start term: the planner cannot tell where to begin.
        assert client.post("/plan/generate", json={"plan": plan}).status_code == 422
        bad = {"plan": plan, "changes": [{"type": "nope", "course": "X"}]}
        assert client.post("/plan/whatif", json=bad).status_code == 422


def test_needed_endpoint(monkeypatch):
    monkeypatch.setenv("LUMEN_CATALOG", str(SAMPLE_PATH))
    plan = {"program": "BSCS", "specialization": "THY", "placements": ["MATH_ADVANCED"]}
    with TestClient(app) as client:
        res = client.post(
            "/plan/needed", json={"plan": plan, "term": {"term": "fall", "year": 2026}}
        )
        assert res.status_code == 200
        assert res.json()["term"] == "Fall 2026"
        assert {g["id"] for g in res.json()["groups"]} >= {"core", "spec"}
        assert client.post("/plan/needed", json={"plan": plan}).status_code == 422


def test_repair_can_fix_without_completing(monkeypatch):
    monkeypatch.setenv("LUMEN_CATALOG", str(SAMPLE_PATH))
    plan = {
        "program": "BSCS",
        "specialization": "THY",
        "placements": ["MATH_ADVANCED"],
        "terms": [{"term": "fall", "year": 2026, "courses": ["CSC1401", "CSC1401L", "CSC2302"]}],
    }
    with TestClient(app) as client:
        res = client.post("/plan/repair", json={"plan": plan, "options": {"complete": False}})
        assert res.status_code == 200
        kinds = {(c["course"], c["kind"]) for c in res.json()["changes"]}
        assert ("CSC2302", "moved") in kinds
        assert all(k != "added" or c == "MTH1304" for c, k in kinds)


def test_completed_courses_keep_where_they_were_taken(monkeypatch):
    monkeypatch.setenv("LUMEN_CATALOG", str(SAMPLE_PATH))
    plan = {
        "program": "BSCS",
        "specialization": "THY",
        "placements": ["MATH_ADVANCED"],
        "completed": [
            {
                "course": "CSC1401",
                "grade": "A",
                "term": "summer",
                "year": 2023,
                "title": "Programming",
            }
        ],
        "terms": [{"term": "fall", "year": 2026, "courses": ["CSC2302"]}],
    }
    with TestClient(app) as client:
        assert client.post("/validate", json=plan).status_code == 200
        res = client.post(
            "/plan/repair", json={"plan": plan, "options": {"complete": False}}
        ).json()
    kept = res["plan"]["completed"][0]
    assert (kept["term"], kept["year"], kept["title"]) == ("summer", 2023, "Programming")


def test_exchange_origin_survives_a_repair(monkeypatch):
    # An exchange course recorded as the AUI course it counts as keeps its partner course (A56).
    monkeypatch.setenv("LUMEN_CATALOG", str(SAMPLE_PATH))
    origin = {"code": "XYZ1320", "title": "Invented Course", "school": "Partner U", "credits": 3}
    plan = {
        "program": "BSCS",
        "specialization": "THY",
        "placements": ["MATH_ADVANCED"],
        "completed": [{"course": "CSC1401", "grade": "TR", "exchange": origin}],
        "terms": [{"term": "fall", "year": 2026, "courses": ["CSC2302"]}],
    }
    with TestClient(app) as client:
        assert client.post("/validate", json=plan).status_code == 200
        res = client.post(
            "/plan/repair", json={"plan": plan, "options": {"complete": False}}
        ).json()
    assert res["plan"]["completed"][0]["exchange"] == origin


def test_courses_say_whether_they_earn_degree_credit():
    with TestClient(app) as client:
        assert client.get("/courses/FAS0210").json()["degree_credit"] is False
        assert client.get("/courses/CSC2302").json()["degree_credit"] is True


def test_degrees_list_the_minors_open_to_each_program():
    with TestClient(app) as client:
        degrees = {d["code"]: d for d in client.get("/degrees").json()}
        assert "Psychology" in degrees["BSCSC"]["minors"]
        assert degrees["BSGE"]["minors"] == []


def test_earlier_attempts_carry_the_gpa_mark():
    # in_gpa is the frontend's (A62); the audit accepts it and ignores it.
    plan = {
        "program": "BSCSC",
        "completed": [{"course": "MTH1304", "grade": "B", "term": "spring", "year": 2023}],
        "earlier_attempts": [
            {"course": "MTH1304", "grade": "F", "term": "fall", "year": 2022, "in_gpa": True}
        ],
        "terms": [],
    }
    with TestClient(app) as client:
        res = client.post("/validate", json=plan)
        assert res.status_code == 200
        without = client.post("/validate", json={**plan, "earlier_attempts": []}).json()
        assert res.json()["earned_credits"] == without["earned_credits"]
