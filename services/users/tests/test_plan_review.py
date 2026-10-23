"""Students send their degree plan to their mentor, who approves it or sends it back."""

from test_api import auth
from test_concerns import linked
from test_exchange import student_id_of
from test_mentors import signup

PLAN = {"plan": {"program": "BSCSC", "terms": []}, "start": {"term": "fall", "year": 2026}}


def test_a_student_sends_the_plan_and_the_mentor_approves_it(client):
    mentor, student = linked(client)
    assert client.get("/me/plan-review", headers=auth(student)).json() is None
    r = client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    assert r.status_code == 200 and r.json()["status"] == "submitted"
    listed = client.get("/mentor/students", headers=auth(mentor)).json()[0]["review"]
    assert listed["status"] == "submitted" and listed["snapshot"] == PLAN

    sid = student_id_of(client, mentor)
    url = f"/mentor/students/{sid}/plan-review"
    r = client.put(url, json={"decision": "approve"}, headers=auth(mentor))
    assert r.status_code == 200
    seen = client.get("/me/plan-review", headers=auth(student)).json()
    assert (seen["status"], seen["mentor_name"]) == ("approved", "Amal")
    assert seen["reviewed_at"] is not None


def test_sending_back_carries_a_comment_and_sending_again_clears_it(client):
    mentor, student = linked(client)
    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    url = f"/mentor/students/{student_id_of(client, mentor)}/plan-review"
    client.put(
        url,
        json={
            "decision": "return",
            "comment": " Move MTH 2301 earlier. ",
            "meeting": {"starts_at": "2026-10-27T10:00", "place": "CLE"},
        },
        headers=auth(mentor),
    )
    seen = client.get("/me/plan-review", headers=auth(student)).json()
    assert (seen["status"], seen["comment"]) == ("returned", "Move MTH 2301 earlier.")

    again = client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student)).json()
    assert (again["status"], again["comment"], again["mentor_name"]) == ("submitted", "", None)


def test_a_waiting_plan_can_be_withdrawn(client):
    _, student = linked(client)
    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    assert client.delete("/me/plan-review", headers=auth(student)).status_code == 204
    assert client.get("/me/plan-review", headers=auth(student)).json() is None


def test_a_mentor_is_needed_and_only_that_mentor_reviews(client):
    loner, _ = signup(client, "solo@example.com", "Solo", "student")
    assert (
        client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(loner)).status_code
        == 409
    )

    mentor, student = linked(client)
    url = f"/mentor/students/{student_id_of(client, mentor)}/plan-review"
    assert client.put(url, json={"decision": "approve"}, headers=auth(mentor)).status_code == 409
    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    other, _ = signup(client, "zed@example.com", "Zed", "mentor")
    assert client.put(url, json={"decision": "approve"}, headers=auth(other)).status_code == 404
    assert client.put(url, json={"decision": "approve"}, headers=auth(student)).status_code == 403
