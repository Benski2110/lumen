"""Students share advisor conversations with their mentor; mentors read and resolve them."""

from test_api import auth
from test_mentors import signup

CHAT = {
    "messages": [
        {"role": "student", "content": "I'm scared I'll fail CSC2302."},
        {"role": "advisor", "content": "CSC2305 and CSC2306 would move later."},
    ],
    "note": "Can we talk this week?",
}


def linked(client):
    mentor, mentor_id = signup(client, "amal@example.com", "Amal", "mentor")
    student, _ = signup(client, "sara@example.com", "Sara")
    client.put("/me/mentor", json={"mentor_id": mentor_id}, headers=auth(student))
    return mentor, student


def test_a_student_shares_a_conversation_and_the_mentor_sees_it(client):
    mentor, student = linked(client)
    r = client.post("/concerns", json=CHAT, headers=auth(student))
    assert r.status_code == 201
    assert r.json()["mentor_name"] == "Amal" and r.json()["resolved_at"] is None

    seen = client.get("/mentor/concerns", headers=auth(mentor)).json()
    assert len(seen) == 1
    assert seen[0]["student_name"] == "Sara"
    assert seen[0]["note"] == "Can we talk this week?"
    assert seen[0]["messages"][1]["role"] == "advisor"
    assert len(client.get("/concerns", headers=auth(student)).json()) == 1


def test_sharing_needs_a_mentor_first(client):
    student, _ = signup(client, "sara@example.com", "Sara")
    r = client.post("/concerns", json=CHAT, headers=auth(student))
    assert r.status_code == 409 and "mentor" in r.json()["detail"]


def test_mentors_cannot_share_and_students_cannot_read_the_mentor_list(client):
    mentor, student = linked(client)
    assert client.post("/concerns", json=CHAT, headers=auth(mentor)).status_code == 403
    assert client.get("/mentor/concerns", headers=auth(student)).status_code == 403


def test_a_mentor_resolves_only_their_own_concerns_and_open_ones_come_first(client):
    mentor, student = linked(client)
    other, _ = signup(client, "zed@example.com", "Zed", "mentor")
    first = client.post("/concerns", json=CHAT, headers=auth(student)).json()
    second = client.post("/concerns", json=CHAT, headers=auth(student)).json()

    r = client.patch(
        f"/mentor/concerns/{first['id']}", json={"resolved": True}, headers=auth(other)
    )
    assert r.status_code == 404
    r = client.patch(
        f"/mentor/concerns/{first['id']}", json={"resolved": True}, headers=auth(mentor)
    )
    assert r.json()["resolved_at"] is not None

    order = [c["id"] for c in client.get("/mentor/concerns", headers=auth(mentor)).json()]
    assert order == [second["id"], first["id"]]
    assert client.get("/mentor/concerns", headers=auth(other)).json() == []

    r = client.patch(
        f"/mentor/concerns/{first['id']}", json={"resolved": False}, headers=auth(mentor)
    )
    assert r.json()["resolved_at"] is None


def test_a_concern_stays_with_the_mentor_it_was_shared_with(client):
    mentor, student = linked(client)
    _, zed = signup(client, "zed@example.com", "Zed", "mentor")
    client.post("/concerns", json=CHAT, headers=auth(student))
    client.put("/me/mentor", json={"mentor_id": zed}, headers=auth(student))
    assert len(client.get("/mentor/concerns", headers=auth(mentor)).json()) == 1


def test_empty_conversations_are_rejected(client):
    _, student = linked(client)
    assert client.post("/concerns", json={"messages": []}, headers=auth(student)).status_code == 422
