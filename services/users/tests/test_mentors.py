"""Students choose a mentor from a list; mentors read their students' latest plans."""

from test_api import PLAN, auth


def signup(client, email, name, role="student"):
    body = {"email": email, "password": "correct horse", "name": name, "role": role}
    if role == "mentor":
        body["invite_code"] = "let-me-mentor"
    r = client.post("/auth/register", json=body)
    assert r.status_code == 201
    return r.json()["access_token"], r.json()["user"]["id"]


def test_students_see_mentors_by_name_only(client):
    signup(client, "zed@example.com", "Zed", "mentor")
    signup(client, "amal@example.com", "Amal", "mentor")
    student, _ = signup(client, "sara@example.com", "Sara")
    mentors = client.get("/mentors", headers=auth(student)).json()
    assert [m["name"] for m in mentors] == ["Amal", "Zed"]
    assert set(mentors[0]) == {"id", "name"}  # no emails
    assert client.get("/mentors").status_code == 401


def test_a_student_chooses_changes_and_removes_a_mentor(client):
    _, amal = signup(client, "amal@example.com", "Amal", "mentor")
    _, zed = signup(client, "zed@example.com", "Zed", "mentor")
    student, _ = signup(client, "sara@example.com", "Sara")
    h = auth(student)
    assert client.get("/me/mentor", headers=h).json() is None
    assert client.put("/me/mentor", json={"mentor_id": amal}, headers=h).json()["name"] == "Amal"
    assert client.put("/me/mentor", json={"mentor_id": zed}, headers=h).json()["name"] == "Zed"
    assert client.get("/me/mentor", headers=h).json()["name"] == "Zed"
    assert client.put("/me/mentor", json={"mentor_id": None}, headers=h).json() is None
    assert client.get("/me/mentor", headers=h).json() is None


def test_only_a_mentor_account_can_be_chosen(client):
    student, _ = signup(client, "sara@example.com", "Sara")
    _, other = signup(client, "omar@example.com", "Omar")
    r = client.put("/me/mentor", json={"mentor_id": other}, headers=auth(student))
    assert r.status_code == 404
    unknown = "00000000-0000-0000-0000-000000000000"
    r = client.put("/me/mentor", json={"mentor_id": unknown}, headers=auth(student))
    assert r.status_code == 404


def test_mentors_do_not_choose_mentors(client):
    mentor, _ = signup(client, "amal@example.com", "Amal", "mentor")
    _, zed = signup(client, "zed@example.com", "Zed", "mentor")
    r = client.put("/me/mentor", json={"mentor_id": zed}, headers=auth(mentor))
    assert r.status_code == 403


def test_a_mentor_reads_only_their_own_students_latest_plan(client):
    amal_token, amal = signup(client, "amal@example.com", "Amal", "mentor")
    zed_token, _ = signup(client, "zed@example.com", "Zed", "mentor")
    sara, _ = signup(client, "sara@example.com", "Sara")
    omar, _ = signup(client, "omar@example.com", "Omar")
    client.put("/me/mentor", json={"mentor_id": amal}, headers=auth(sara))
    client.put("/me/mentor", json={"mentor_id": amal}, headers=auth(omar))
    client.post("/plans", json=PLAN, headers=auth(sara))

    students = client.get("/mentor/students", headers=auth(amal_token)).json()
    assert [s["name"] for s in students] == ["Omar", "Sara"]
    omar_row, sara_row = students
    assert omar_row["plan"] is None
    assert sara_row["plan"]["data"] == PLAN["data"]
    assert client.get("/mentor/students", headers=auth(zed_token)).json() == []

    # A student who leaves a mentor disappears from their list.
    client.put("/me/mentor", json={"mentor_id": None}, headers=auth(omar))
    names = [s["name"] for s in client.get("/mentor/students", headers=auth(amal_token)).json()]
    assert names == ["Sara"]


def test_students_cannot_read_the_mentor_list(client):
    sara, _ = signup(client, "sara@example.com", "Sara")
    assert client.get("/mentor/students", headers=auth(sara)).status_code == 403


def test_a_mentor_sees_their_students_id(client):
    amal_token, amal = signup(client, "amal@example.com", "Amal", "mentor")
    sara, _ = signup(client, "sara@example.com", "Sara")
    client.patch("/me", json={"name": "Sara", "student_id": "112233"}, headers=auth(sara))
    client.put("/me/mentor", json={"mentor_id": amal}, headers=auth(sara))
    assert (
        client.get("/mentor/students", headers=auth(amal_token)).json()[0]["student_id"] == "112233"
    )
