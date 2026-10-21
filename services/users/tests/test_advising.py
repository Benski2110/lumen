"""Students name their advisor, who clears them for a semester once the mentor approved."""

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


def choose(client, student, adv):
    """The student picks the advisor (by the id the advisor list gives) and returns their id."""
    me = client.get("/me", headers=auth(adv)).json()
    r = client.put("/me/advisor", json={"advisor_id": me["id"]}, headers=auth(student))
    assert r.status_code == 200 and r.json()["name"] == me["name"]
    return client.get("/advisor/students", headers=auth(adv)).json()[0]["id"]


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


def test_a_student_chooses_the_advisor_who_then_sees_them(client):
    _, student = approved(client)
    adv = advisor(client)
    assert [a["name"] for a in client.get("/advisors", headers=auth(student)).json()] == [
        "Dr. Idrissi"
    ]
    choose(client, student, adv)
    listed = client.get("/advisor/students", headers=auth(adv)).json()
    assert [(s["name"], s["mentor_name"], s["review"]["status"]) for s in listed] == [
        ("Sara", "Amal", "approved")
    ]
    assert client.get("/me/advisor", headers=auth(student)).json()["name"] == "Dr. Idrissi"


def test_changing_or_removing_the_advisor_moves_the_student(client):
    _, student = approved(client)
    first, second = advisor(client), advisor(client, "other@example.com", "Dr. Other")
    choose(client, student, first)
    choose(client, student, second)
    assert client.get("/advisor/students", headers=auth(first)).json() == []
    client.put("/me/advisor", json={"advisor_id": None}, headers=auth(student))
    assert client.get("/advisor/students", headers=auth(second)).json() == []
    assert client.get("/me/advisor", headers=auth(student)).json() is None


def test_only_students_choose_and_only_advisors_count(client):
    mentor, student = approved(client)
    mentor_id = client.get("/me", headers=auth(mentor)).json()["id"]
    assert (
        client.put("/me/advisor", json={"advisor_id": mentor_id}, headers=auth(student)).status_code
        == 404
    )
    adv = advisor(client)
    adv_id = client.get("/me", headers=auth(adv)).json()["id"]
    assert (
        client.put("/me/advisor", json={"advisor_id": adv_id}, headers=auth(mentor)).status_code
        == 403
    )


def test_clearance_needs_the_mentors_approval(client):
    mentor, student = linked(client)
    adv = advisor(client)
    sid = choose(client, student, adv)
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


def test_only_the_chosen_advisor_clears_or_removes(client):
    _, student = approved(client)
    adv = advisor(client)
    sid = choose(client, student, adv)
    other = advisor(client, "other@example.com", "Dr. Other")
    assert (
        client.put(f"/advisor/students/{sid}/clearance", json=FALL, headers=auth(other)).status_code
        == 404
    )
    assert client.delete(f"/advisor/students/{sid}", headers=auth(other)).status_code == 404
    assert client.delete(f"/advisor/students/{sid}", headers=auth(adv)).status_code == 204
    assert client.get("/advisor/students", headers=auth(adv)).json() == []
