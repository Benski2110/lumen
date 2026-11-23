"""Only signed-in accounts may use the audit service's working endpoints (POST)."""

import pytest
from conftest import make_token
from fastapi.testclient import TestClient

from audit.api import app

POSTS = [
    ("/validate", {"program": "BSCS"}),
    ("/plan/needed", {"plan": {"program": "BSCS"}, "term": {"term": "fall", "year": 2026}}),
    ("/plan/generate", {"plan": {"program": "BSCS"}}),
    ("/plan/repair", {"plan": {"program": "BSCS"}}),
    (
        "/plan/whatif",
        {"plan": {"program": "BSCS"}, "changes": [{"type": "fail_course", "course": "MTH1303"}]},
    ),
]


@pytest.fixture
def anonymous(monkeypatch):
    with TestClient(app) as client:
        client.headers.pop("Authorization")
        yield client


@pytest.mark.parametrize(("path", "body"), POSTS)
def test_a_post_without_a_token_is_refused(anonymous, path, body):
    res = anonymous.post(path, json=body)
    assert res.status_code == 401
    assert res.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize("path", ["/health", "/catalogs", "/degrees", "/courses"])
def test_public_catalog_facts_stay_open(anonymous, path):
    assert anonymous.get(path).status_code == 200


@pytest.mark.parametrize(
    "token",
    [
        make_token(secret="not-the-secret-not-the-secret-not-the-secret"),  # signed by someone else
        make_token(hours=-1),  # expired
        make_token(sub=None),  # no sub
        "not.a.token",
    ],
    ids=["wrong secret", "expired", "no sub", "garbage"],
)
def test_a_token_that_is_not_ours_is_refused(anonymous, token):
    res = anonymous.post(
        "/validate", json={"program": "BSCS"}, headers={"Authorization": f"Bearer {token}"}
    )
    assert res.status_code == 401


def test_a_proper_token_gets_through(anonymous):
    res = anonymous.post(
        "/validate",
        json={"program": "BSCS"},
        headers={"Authorization": f"Bearer {make_token()}"},
    )
    assert res.status_code != 401


def test_startup_refuses_the_default_secret(monkeypatch):
    monkeypatch.delenv("LUMEN_ALLOW_DEV_SECRET")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET"), TestClient(app):
        pass
    monkeypatch.setenv("JWT_SECRET", "short")
    with pytest.raises(RuntimeError), TestClient(app):
        pass


def test_a_request_too_big_for_any_real_plan_is_refused(anonymous):
    signed = {"Authorization": f"Bearer {make_token()}"}
    done = {"course": "MTH1303", "grade": "B"}
    term = {"term": "fall", "year": 2026, "courses": []}
    cases = {
        "completed": ([done] * 301, "at most 300"),
        "terms": ([term] * 31, "at most 30"),
        "placements": (["X"] * 21, "at most 20"),
    }
    for field, (value, why) in cases.items():
        res = anonymous.post("/validate", json={"program": "BSCS", field: value}, headers=signed)
        assert res.status_code == 422 and why in res.text, field
    crowded = {**term, "courses": ["MTH1303"] * 31}
    res = anonymous.post("/validate", json={"program": "BSCS", "terms": [crowded]}, headers=signed)
    assert res.status_code == 422 and "at most 30" in res.text
    changes = [{"type": "fail_course", "course": "MTH1303"}] * 11
    res = anonymous.post(
        "/plan/whatif", json={"plan": {"program": "BSCS"}, "changes": changes}, headers=signed
    )
    assert res.status_code == 422 and "at most 10" in res.text
