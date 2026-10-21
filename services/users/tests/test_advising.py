"""Advisors add their assigned students and clear them for a semester once the mentor approved."""

from test_api import auth
from test_concerns import linked
from test_exchange import student_id_of
from test_plan_review import PLAN

FALL = {"term": "fall", "year": 2026, "courses": ["CSC1401", "MTH1304"]}


def advisor(client, email="dr.idrissi@example.com", name="Dr. Idrissi"):
    body = {"email": email, "password": "correct horse", "name": name, "role": "advisor"}
    r = client.post("/auth/register", json={**body, "invite_code": "let-me-advise"})
    assert r.status_code == 201
    return r.json()["access_token"]


def approved(client):
    """A student with a mentor-approved plan, the mentor's token and the student's token."""
    mentor, student = linked(client)
    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    url = f"/mentor/students/{student_id_of(client, mentor)}/plan-review"
    client.put(url, json={"decision": "approve"}, headers=auth(mentor))
    return mentor, student


def test_advisors_need_their_own_invite_code(client):
    body = {"email": "x@example.com", "password": "correct horse", "name": "X", "role": "advisor"}
    assert (
        client.post("/auth/register", json={**body, "invite_code": "let-me-mentor"}).status_code
        == 403
    )
    assert (
        client.post("/auth/register", json={**body, "invite_code": "let-me-advise"}).status_code
        == 201
    )


def test_an_advisor_adds_a_student_who_then_sees_the_advisor(client):
    _, student = approved(client)
    adv = advisor(client)
    r = client.post("/advisor/students", json={"email": "SARA@example.com"}, headers=auth(adv))
    assert r.status_code == 201
    assert (r.json()["name"], r.json()["mentor_name"], r.json()["review"]["status"]) == (
        "Sara",
        "Amal",
        "approved",
    )
    assert client.get("/me/advisor", headers=auth(student)).json()["name"] == "Dr. Idrissi"
    assert [s["name"] for s in client.get("/advisor/students", headers=auth(adv)).json()] == [
        "Sara"
    ]


def test_a_student_is_found_by_student_id_and_belongs_to_one_advisor(client):
    _, student = approved(client)
    client.patch("/me", json={"name": "Sara", "student_id": "100000"}, headers=auth(student))
    adv = advisor(client)
    assert (
        client.post(
            "/advisor/students", json={"student_id": "100000"}, headers=auth(adv)
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/advisor/students", json={"student_id": "999999"}, headers=auth(adv)
        ).status_code
        == 404
    )
    other = advisor(client, "other@example.com", "Dr. Other")
    r = client.post("/advisor/students", json={"student_id": "100000"}, headers=auth(other))
    assert r.status_code == 409 and "Dr. Idrissi" in r.json()["detail"]


def test_clearance_needs_the_mentors_approval(client):
    mentor, student = linked(client)
    adv = advisor(client)
    sid = client.post(
        "/advisor/students", json={"email": "sara@example.com"}, headers=auth(adv)
    ).json()["id"]
    url = f"/advisor/students/{sid}/clearance"
    assert client.put(url, json=FALL, headers=auth(adv)).status_code == 409

    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    client.put(
        f"/mentor/students/{sid}/plan-review", json={"decision": "approve"}, headers=auth(mentor)
    )
    r = client.put(url, json=FALL, headers=auth(adv))
    assert r.status_code == 200
    seen = client.get("/me/clearances", headers=auth(student)).json()
    assert [(c["term"], c["year"], c["courses"], c["advisor_name"]) for c in seen] == [
        ("fall", 2026, ["CSC1401", "MTH1304"], "Dr. Idrissi")
    ]
    client.put(url, json={**FALL, "cleared": False}, headers=auth(adv))
    assert client.get("/me/clearances", headers=auth(student)).json() == []


def test_only_the_assigned_advisor_clears_or_removes(client):
    approved(client)
    adv = advisor(client)
    sid = client.post(
        "/advisor/students", json={"email": "sara@example.com"}, headers=auth(adv)
    ).json()["id"]
    other = advisor(client, "other@example.com", "Dr. Other")
    assert (
        client.put(f"/advisor/students/{sid}/clearance", json=FALL, headers=auth(other)).status_code
        == 404
    )
    assert client.delete(f"/advisor/students/{sid}", headers=auth(other)).status_code == 404
    assert client.delete(f"/advisor/students/{sid}", headers=auth(adv)).status_code == 204
    assert client.get("/advisor/students", headers=auth(adv)).json() == []
