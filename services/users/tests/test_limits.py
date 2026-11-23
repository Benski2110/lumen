"""Password guessing is slowed down and oversized requests are refused."""

import pytest
from test_api import PLAN, auth, register, token_of

from users import limits

WRONG = {"email": "sara@example.com", "password": "not the password"}
RIGHT = {"email": "sara@example.com", "password": "correct horse"}


@pytest.fixture
def clock(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(limits, "_clock", lambda: now[0])
    return now


def test_the_sixth_wrong_password_is_locked_out(client, clock):
    register(client)
    for _ in range(5):
        assert client.post("/auth/login", json=WRONG).status_code == 401
    locked = client.post("/auth/login", json=WRONG)
    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0
    assert "Try again in" in locked.json()["detail"]
    # even the right password is refused while locked
    assert client.post("/auth/login", json=RIGHT).status_code == 429
    clock[0] += 15 * 60 + 1  # the window passes
    assert client.post("/auth/login", json=RIGHT).status_code == 200


def test_the_lock_says_the_same_for_an_email_that_does_not_exist(client, clock):
    register(client)
    ghost = {"email": "nobody@example.com", "password": "whatever it is"}
    for _ in range(5):
        client.post("/auth/login", json=WRONG)
        client.post("/auth/login", json=ghost)
    real = client.post("/auth/login", json=WRONG)
    unknown = client.post("/auth/login", json=ghost)
    assert real.status_code == unknown.status_code == 429
    assert real.json()["detail"] == unknown.json()["detail"]


def test_the_lock_is_per_email_and_a_right_password_clears_the_count(client, clock):
    register(client)
    register(client, email="omar@example.com")
    for _ in range(4):
        client.post("/auth/login", json=WRONG)
    assert client.post("/auth/login", json=RIGHT).status_code == 200  # clears the four
    for _ in range(4):
        client.post("/auth/login", json=WRONG)
    assert client.post("/auth/login", json=RIGHT).status_code == 200  # still not locked
    for _ in range(5):
        client.post("/auth/login", json=WRONG)
    assert client.post("/auth/login", json=WRONG).status_code == 429  # Sara is locked ...
    other = {"email": "omar@example.com", "password": "correct horse"}
    assert client.post("/auth/login", json=other).status_code == 200  # ... Omar is not


def test_twenty_sign_ins_a_minute_from_one_address(client, clock):
    register(client)
    for _ in range(20):
        assert client.post("/auth/login", json=RIGHT).status_code == 200
    assert client.post("/auth/login", json=RIGHT).status_code == 429
    clock[0] += 61
    assert client.post("/auth/login", json=RIGHT).status_code == 200


def test_ten_registrations_an_hour_from_one_address(client, clock):
    for i in range(10):
        assert register(client, email=f"user{i}@example.com").status_code == 201
    refused = register(client, email="user10@example.com")
    assert refused.status_code == 429 and "Retry-After" in refused.headers
    clock[0] += 3601
    assert register(client, email="user10@example.com").status_code == 201


def test_the_public_form_routes_are_limited_to_thirty_a_minute(client, clock):
    for _ in range(30):
        assert client.get("/forms/NOSUCHCODE").status_code == 404
    assert client.get("/forms/NOSUCHCODE").status_code == 429
    clock[0] += 61
    assert client.get("/forms/NOSUCHCODE").status_code == 404
    body = {"payload": {"code": "X"}, "signature": "00"}
    for _ in range(29):
        assert client.post("/forms/verify", json=body).status_code == 200
    assert client.post("/forms/verify", json=body).status_code == 429


def test_a_very_long_password_is_refused(client):
    res = client.post("/auth/login", json={"email": "sara@example.com", "password": "x" * 129})
    assert res.status_code == 422


def test_an_oversized_plan_is_refused_and_a_normal_one_saves(client):
    h = auth(token_of(client))
    assert client.post("/plans", json=PLAN, headers=h).status_code == 201
    big = {"name": "Big", "data": {"plan": {"notes": "x" * 100_000}}}
    res = client.post("/plans", json=big, headers=h)
    assert res.status_code == 422 and "too large" in res.text


def test_an_oversized_review_snapshot_and_form_payload_are_refused(client):
    h = auth(token_of(client))
    res = client.put("/me/plan-review", json={"snapshot": {"x": "y" * 100_000}}, headers=h)
    assert res.status_code == 422 and "too large" in res.text
    res = client.post("/forms/verify", json={"payload": {"x": "y" * 8_000}, "signature": "00"})
    assert res.status_code == 422 and "too large" in res.text
