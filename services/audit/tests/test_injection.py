"""Hostile text in plans and paths is data: it is refused or flagged, never run, never a crash.

The audit service has no database. Everything a request carries (program, specialization, catalog
edition, course codes, grades, placements) is looked up in the catalog loaded from the data files,
so SQL-looking text can only be an unknown name. These tests send injection strings through every
such field and check for a clean answer (200 with a problem listed, 404 or 422), never a 5xx.
"""

from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from audit.api import app

PAYLOADS = [
    "' OR '1'='1",
    "'; DROP TABLE users.account; --",
    '" OR ""="',
    "x' UNION SELECT password_hash FROM account --",
    "1; SELECT pg_sleep(10)--",
    "../../etc/passwd",
    "{{7*7}} ${7*7} <script>alert(1)</script>",
    "\x00\n\r\t",
]
CLEAN = (200, 404, 422)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.mark.parametrize("payload", PAYLOADS)
def test_hostile_text_in_every_plan_field_is_a_plain_unknown_name(client, payload):
    plan = {
        "program": payload,
        "catalog_year": payload,
        "specialization": payload,
        "minor": payload,
        "placements": [payload],
        "completed": [{"course": payload, "grade": payload, "title": payload}],
        "terms": [{"term": "fall", "year": 2026, "courses": [payload]}],
    }
    for path, body in (
        ("/validate", plan),
        ("/plan/needed", {"plan": plan, "term": {"term": "fall", "year": 2026}}),
        ("/plan/generate", {"plan": plan}),
        ("/plan/repair", {"plan": plan}),
        ("/plan/whatif", {"plan": plan, "changes": [{"type": "fail_course", "course": payload}]}),
    ):
        res = client.post(path, json=body)
        assert res.status_code in CLEAN, (path, res.status_code, res.text[:200])


@pytest.mark.parametrize("payload", PAYLOADS)
def test_a_real_program_with_hostile_courses_gets_problems_not_an_error(client, payload):
    plan = {
        "program": "BSCSC",
        "catalog_year": "2025-2026",
        "completed": [{"course": payload, "grade": "B"}],
        "terms": [{"term": "fall", "year": 2026, "courses": [payload]}],
    }
    res = client.post("/validate", json=plan)
    assert res.status_code == 200
    codes = {i["code"] for i in res.json()["issues"]}
    assert "UNKNOWN_COURSE" in codes  # the string was treated as a course code nobody has


@pytest.mark.parametrize("payload", PAYLOADS)
def test_hostile_text_in_paths_and_query_strings(client, payload):
    quoted = quote(payload, safe="")
    assert client.get(f"/courses/{quoted}").status_code in CLEAN
    for path in ("/courses", "/degrees"):
        assert client.get(f"{path}?catalog_year={quoted}").status_code in CLEAN
    assert client.get(f"/courses?catalog_year={quoted}&q={quoted}").status_code in CLEAN
    assert client.get("/health").status_code == 200  # still serving
