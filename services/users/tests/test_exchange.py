"""Mentors approve what each of their students' exchange courses counts as (A56)."""

from test_api import auth
from test_concerns import linked
from test_mentors import signup

KEY = {"course_key": "ABC1459|spring-2025", "counts_as": "free"}


def student_id_of(client, mentor):
    return client.get("/mentor/students", headers=auth(mentor)).json()[0]["id"]


def test_a_mentor_approves_and_the_student_sees_it(client):
    mentor, student = linked(client)
    sid = student_id_of(client, mentor)
    assert client.get("/me/exchange-approvals", headers=auth(student)).json() == []
    r = client.put(f"/mentor/students/{sid}/exchange-approvals", json=KEY, headers=auth(mentor))
    assert r.status_code == 200
    seen = client.get("/me/exchange-approvals", headers=auth(student)).json()
    assert [(a["course_key"], a["counts_as"], a["mentor_name"]) for a in seen] == [
        ("ABC1459|spring-2025", "free", "Amal")
    ]
    listed = client.get("/mentor/students", headers=auth(mentor)).json()[0]["approvals"]
    assert listed[0]["counts_as"] == "free"


def test_approving_a_new_match_replaces_the_old_and_can_be_withdrawn(client):
    mentor, student = linked(client)
    sid = student_id_of(client, mentor)
    url = f"/mentor/students/{sid}/exchange-approvals"
    client.put(url, json=KEY, headers=auth(mentor))
    client.put(url, json={**KEY, "counts_as": "CSC2302"}, headers=auth(mentor))
    seen = client.get("/me/exchange-approvals", headers=auth(student)).json()
    assert [a["counts_as"] for a in seen] == ["CSC2302"]
    client.put(url, json={**KEY, "approved": False}, headers=auth(mentor))
    assert client.get("/me/exchange-approvals", headers=auth(student)).json() == []


def test_only_the_students_own_mentor_approves(client):
    mentor, student = linked(client)
    sid = student_id_of(client, mentor)
    other, _ = signup(client, "zed@example.com", "Zed", "mentor")
    url = f"/mentor/students/{sid}/exchange-approvals"
    assert client.put(url, json=KEY, headers=auth(other)).status_code == 404
    assert client.put(url, json=KEY, headers=auth(student)).status_code == 403
