"""SQL injection: text that looks like SQL is stored and read back as plain text, never run.

Every value reaches the database as a bound parameter. These tests send classic injection strings
through each free-text field and check that nothing is executed (no extra rows, no dropped table,
no sign-in without the password) and that the text comes back exactly as sent. They run on the
in-memory test database; the services' real queries are the same SQLAlchemy statements.
"""

from urllib.parse import quote

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_api import auth, register
from test_concerns import linked
from test_exchange import student_id_of
from test_plan_review import PLAN as REVIEW_PLAN

from users.api import app
from users.db import Account, SavedPlan

PAYLOADS = [
    "' OR '1'='1",
    "'; DROP TABLE users.account; --",
    '" OR ""="',
    "x' UNION SELECT password_hash FROM account --",
    "1; SELECT pg_sleep(10)--",
    "admin'--",
    "\\'; DELETE FROM account; --",
    "%' OR 1=1 --",
    "'); INSERT INTO account (id) VALUES ('x'); --",
    "Robert'); DROP TABLE Students;--",
]


def count(model) -> int:
    with Session(app.state.engine) as db:
        return db.scalar(select(func.count()).select_from(model))


@pytest.mark.parametrize("payload", PAYLOADS)
def test_sql_in_a_name_is_kept_as_plain_text(client, payload):
    token = register(client, name=payload).json()["access_token"]
    assert client.get("/me", headers=auth(token)).json()["name"] == payload
    changed = client.patch("/me", json={"name": payload + " 2"}, headers=auth(token))
    assert changed.json()["name"] == payload + " 2"
    assert count(Account) == 1  # still the one account; nothing was dropped, added or deleted


@pytest.mark.parametrize("payload", PAYLOADS)
def test_sql_as_a_password_or_an_email_signs_nobody_in(client, payload):
    register(client)
    other = register(client, email="omar@example.com", name="Omar")
    assert other.status_code == 201
    for body in (
        {"email": "sara@example.com", "password": payload},
        {"email": payload, "password": payload},
        {"email": f"{payload}@example.com", "password": "correct horse"},
        {"email": f"sara@example.com{payload}", "password": "correct horse"},
    ):
        res = client.post("/auth/login", json=body)
        assert res.status_code in (401, 422), (body, res.status_code)
    # nothing changed: both accounts still exist and the real password still works
    assert count(Account) == 2
    ok = client.post("/auth/login", json={"email": "sara@example.com", "password": "correct horse"})
    assert ok.status_code == 200


@pytest.mark.parametrize("payload", PAYLOADS)
def test_sql_in_an_email_at_sign_up_is_refused_or_harmless(client, payload):
    register(client, email="omar@example.com", name="Omar")
    for email in (payload, f"{payload}@example.com", f"a{payload}@example.com"):
        res = register(client, email=email)
        assert res.status_code in (201, 409, 422), (email, res.status_code)
    # the account that was there is untouched and none of its data leaked into another account
    with Session(app.state.engine) as db:
        omar = db.scalar(select(Account).where(Account.email == "omar@example.com"))
        assert omar is not None and omar.name == "Omar"
    ok = client.post("/auth/login", json={"email": "omar@example.com", "password": "correct horse"})
    assert ok.status_code == 200


@pytest.mark.parametrize("payload", PAYLOADS)
def test_sql_in_a_plan_name_or_plan_data_is_stored_verbatim(client, payload):
    h = auth(register(client).json()["access_token"])
    body = {"name": payload, "data": {"plan": {"program": payload}, "note": payload}}
    created = client.post("/plans", json=body, headers=h)
    assert created.status_code == 201
    plan_id = created.json()["id"]
    assert [p["name"] for p in client.get("/plans", headers=h).json()] == [payload]
    got = client.get(f"/plans/{plan_id}", headers=h).json()
    assert got["name"] == payload and got["data"] == body["data"]
    updated = client.put(f"/plans/{plan_id}", json={**body, "name": payload[::-1]}, headers=h)
    assert updated.json()["name"] == payload[::-1]
    assert count(SavedPlan) == 1
    # another account sees none of it
    h2 = auth(register(client, email="omar@example.com", name="Omar").json()["access_token"])
    assert client.get("/plans", headers=h2).json() == []


@pytest.mark.parametrize("payload", PAYLOADS)
def test_the_public_form_routes_treat_sql_as_an_unknown_code(client, payload):
    assert client.get(f"/forms/{quote(payload, safe='')}").status_code in (404, 422)
    body = {"payload": {"code": payload, "student": payload}, "signature": payload}
    res = client.post("/forms/verify", json=body)
    assert res.status_code == 200
    assert res.json()["authentic"] is False and res.json()["matches_record"] is False
    assert res.json()["record"] is None


@pytest.mark.parametrize("payload", PAYLOADS)
def test_sql_in_shared_conversations_review_comments_and_meetings_is_text(client, payload):
    mentor, student = linked(client)
    shared = {
        "messages": [
            {"role": "student", "content": payload},
            {"role": "advisor", "content": payload},
        ],
        "note": payload,
    }
    assert client.post("/concerns", json=shared, headers=auth(student)).status_code == 201
    seen = client.get("/mentor/concerns", headers=auth(mentor)).json()
    assert len(seen) == 1 and seen[0]["note"] == payload
    assert [m["content"] for m in seen[0]["messages"]] == [payload, payload]

    client.put("/me/plan-review", json={"snapshot": REVIEW_PLAN}, headers=auth(student))
    url = f"/mentor/students/{student_id_of(client, mentor)}/plan-review"
    back = {
        "decision": "return",
        "comment": payload,
        "meeting": {"starts_at": "2026-10-27T10:00", "place": payload, "note": payload},
    }
    assert client.put(url, json=back, headers=auth(mentor)).status_code == 200
    review = client.get("/me/plan-review", headers=auth(student)).json()
    assert review["comment"] == payload.strip()
    [meeting] = client.get("/me/meetings", headers=auth(student)).json()
    assert meeting["place"] == payload and meeting["note"] == payload
    assert count(Account) == 2  # the accounts are all still there


def test_control_the_same_strings_do_break_a_query_built_by_pasting_text():
    """Proof that the payloads are real attacks: against a query built the unsafe way they leak
    every row, while a bound parameter (what the service uses) finds nothing."""
    import sqlite3

    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE account (email TEXT, name TEXT)")
    db.executemany("INSERT INTO account VALUES (?, ?)", [("a@x.org", "A"), ("b@x.org", "B")])
    attack = "nobody' OR '1'='1"
    unsafe = db.execute(f"SELECT name FROM account WHERE email = '{attack}'").fetchall()  # noqa: S608
    safe = db.execute("SELECT name FROM account WHERE email = ?", (attack,)).fetchall()
    assert len(unsafe) == 2  # the pasted-text query returned everyone
    assert safe == []  # the bound parameter treated it as a (non-matching) email
