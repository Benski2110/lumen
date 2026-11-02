import jwt

from users import config

PLAN = {"name": "My plan", "data": {"plan": {"program": "BSCSC"}, "allowSummer": True}}


def register(client, email="sara@example.com", **extra):
    body = {"email": email, "password": "correct horse", "name": "Sara", **extra}
    return client.post("/auth/register", json=body)


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def token_of(client, email="sara@example.com", **extra):
    return register(client, email, **extra).json()["access_token"]


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_register_returns_token_and_student_role(client):
    r = register(client, email="Sara@Example.com")
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["role"] == "student"
    assert body["user"]["email"] == "sara@example.com"
    assert "password" not in str(body)
    assert client.get("/me", headers=auth(body["access_token"])).json()["name"] == "Sara"


def test_duplicate_email_is_rejected_case_insensitively(client):
    register(client)
    assert register(client, email="SARA@example.com").status_code == 409


def test_weak_password_and_bad_email_are_rejected(client):
    assert register(client, password="short").status_code == 422
    assert register(client, email="not-an-email").status_code == 422


def test_mentor_needs_the_invite_code(client):
    assert register(client, role="mentor").status_code == 403
    assert register(client, role="mentor", invite_code="wrong").status_code == 403
    ok = register(client, role="mentor", invite_code="let-me-mentor")
    assert ok.status_code == 201
    assert ok.json()["user"]["role"] == "mentor"


def test_mentor_registration_is_closed_without_a_configured_code(client, monkeypatch):
    monkeypatch.delenv("MENTOR_INVITE_CODE")
    assert register(client, role="mentor", invite_code="").status_code == 403


def test_login(client):
    register(client)
    ok = client.post("/auth/login", json={"email": "SARA@example.com", "password": "correct horse"})
    assert ok.status_code == 200
    assert ok.json()["user"]["email"] == "sara@example.com"


def test_login_failures_look_the_same(client):
    register(client)
    wrong = client.post("/auth/login", json={"email": "sara@example.com", "password": "nope-nope"})
    unknown = client.post("/auth/login", json={"email": "x@example.com", "password": "nope-nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_me_requires_a_valid_token(client):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers=auth("garbage")).status_code == 401
    forged = jwt.encode({"sub": "x", "exp": 9999999999}, "other-secret", algorithm="HS256")
    assert client.get("/me", headers=auth(forged)).status_code == 401


def test_expired_token_is_rejected(client):
    r = register(client).json()
    expired = jwt.encode(
        {"sub": r["user"]["id"], "role": "student", "exp": 1},
        config.jwt_secret(),
        algorithm="HS256",
    )
    assert client.get("/me", headers=auth(expired)).status_code == 401


def test_token_claims_carry_role(client):
    token = token_of(client, role="mentor", invite_code="let-me-mentor")
    claims = jwt.decode(token, config.jwt_secret(), algorithms=["HS256"])
    assert claims["role"] == "mentor"


def test_update_name(client):
    token = token_of(client)
    r = client.patch("/me", json={"name": "Sara B."}, headers=auth(token))
    assert r.json()["name"] == "Sara B."
    assert client.get("/me", headers=auth(token)).json()["name"] == "Sara B."


def test_baccalaureate_status(client):
    h = auth(token_of(client))
    assert client.get("/me", headers=h).json()["bac"] is None
    r = client.patch("/me", json={"name": "Sara", "bac": "international"}, headers=h)
    assert r.json()["bac"] == "international"
    # A rename that leaves bac out keeps it; null clears it; unknown values are refused.
    assert client.patch("/me", json={"name": "S"}, headers=h).json()["bac"] == "international"
    assert client.patch("/me", json={"name": "S", "bac": None}, headers=h).json()["bac"] is None
    assert client.patch("/me", json={"name": "S", "bac": "swiss"}, headers=h).status_code == 422


def test_plan_crud(client):
    h = auth(token_of(client))
    assert client.get("/plans", headers=h).json() == []

    created = client.post("/plans", json=PLAN, headers=h)
    assert created.status_code == 201
    plan_id = created.json()["id"]
    assert created.json()["data"] == PLAN["data"]

    assert [p["id"] for p in client.get("/plans", headers=h).json()] == [plan_id]
    assert client.get(f"/plans/{plan_id}", headers=h).json()["name"] == "My plan"

    new = {"name": "Renamed", "data": {"plan": {"program": "BSCSC", "specialization": "CSYS"}}}
    replaced = client.put(f"/plans/{plan_id}", json=new, headers=h)
    assert replaced.json()["name"] == "Renamed"
    assert client.get(f"/plans/{plan_id}", headers=h).json()["data"] == new["data"]

    assert client.delete(f"/plans/{plan_id}", headers=h).status_code == 204
    assert client.get(f"/plans/{plan_id}", headers=h).status_code == 404


def test_plans_are_private_to_their_owner(client):
    a = auth(token_of(client, "a@example.com"))
    b = auth(token_of(client, "b@example.com"))
    plan_id = client.post("/plans", json=PLAN, headers=a).json()["id"]

    assert client.get("/plans", headers=b).json() == []
    assert client.get(f"/plans/{plan_id}", headers=b).status_code == 404
    assert client.put(f"/plans/{plan_id}", json=PLAN, headers=b).status_code == 404
    assert client.delete(f"/plans/{plan_id}", headers=b).status_code == 404
    assert client.get(f"/plans/{plan_id}", headers=a).status_code == 200


def test_plans_need_login(client):
    assert client.get("/plans").status_code == 401
    assert client.post("/plans", json=PLAN).status_code == 401


def test_setup_page(client):
    # New students and mentors fill in the setup page first; advisors have no plan to set up.
    student = auth(token_of(client))
    mentor = auth(token_of(client, "m@example.com", role="mentor", invite_code="let-me-mentor"))
    advisor = auth(token_of(client, "a@example.com", role="advisor", invite_code="let-me-advise"))
    assert client.get("/me", headers=student).json()["setup_done"] is False
    assert client.get("/me", headers=mentor).json()["setup_done"] is False
    assert client.get("/me", headers=advisor).json()["setup_done"] is True
    # A rename leaves it alone; finishing the page sets it, and it cannot be set back.
    assert client.patch("/me", json={"name": "S"}, headers=student).json()["setup_done"] is False
    body = {"name": "S", "student_id": "112233", "setup_done": True}
    assert client.patch("/me", json=body, headers=student).json()["setup_done"] is True
    undo = {"name": "S", "setup_done": False}
    assert client.patch("/me", json=undo, headers=student).status_code == 422


def test_mentor_student_id(client):
    # Mentors are students too: the setup page asks them for an ID, and they can change it later.
    h = auth(token_of(client, "m@example.com", role="mentor", invite_code="let-me-mentor"))
    body = {"name": "Mo", "student_id": "445566"}
    assert client.patch("/me", json=body, headers=h).json()["student_id"] == "445566"


def test_student_id(client):
    h = auth(token_of(client))
    assert client.get("/me", headers=h).json()["student_id"] is None
    assert (
        client.patch("/me", json={"name": "Sara", "student_id": " 112233 "}, headers=h).json()[
            "student_id"
        ]
        == "112233"
    )
    # A rename that leaves it out keeps it; null clears it; anything but 4 to 10 digits is refused.
    assert client.patch("/me", json={"name": "S"}, headers=h).json()["student_id"] == "112233"
    assert (
        client.patch("/me", json={"name": "S", "student_id": "12ab"}, headers=h).status_code == 422
    )
    assert (
        client.patch("/me", json={"name": "S", "student_id": "123"}, headers=h).status_code == 422
    )
    assert (
        client.patch("/me", json={"name": "S", "student_id": None}, headers=h).json()["student_id"]
        is None
    )
