"""Email verification by a six-digit code (A68)."""

import re
from datetime import UTC, datetime, timedelta

import pytest

from users import verification


@pytest.fixture
def on(monkeypatch):
    monkeypatch.setenv("EMAIL_VERIFICATION", "on")


def register(client, email="sara@aui.ma", **extra):
    body = {"email": email, "password": "longenough1", "name": "Sara Idrissi", **extra}
    return client.post("/auth/register", json=body)


def signed_up(client, email="sara@aui.ma", **extra):
    out = register(client, email, **extra).json()
    return {"Authorization": f"Bearer {out['access_token']}"}, out


def code_in(outbox, n=-1):
    return re.search(r"\b(\d{6})\b", outbox.sent[n].text).group(1)


def clock(monkeypatch, minutes=0, seconds=0):
    later = datetime.now(UTC) + timedelta(minutes=minutes, seconds=seconds)
    monkeypatch.setattr(verification, "_now", lambda: later)


def test_off_by_default(client, outbox):
    out = register(client, "anyone@example.com").json()
    assert out["user"]["email_verified"] is True
    assert outbox.sent == []


def test_only_allowed_domains_register(client, outbox, on, monkeypatch):
    refused = register(client, "sara@gmail.com")
    assert refused.status_code == 422 and "@aui.ma" in refused.json()["detail"]
    assert register(client, "Sara@AUI.MA").status_code == 201  # case does not matter
    monkeypatch.setenv("EMAIL_ALLOWED_DOMAINS", "aui.ma, example.org")
    assert register(client, "x@example.org").status_code == 201


def test_unverified_account_gets_a_code_and_little_else(client, outbox, on):
    h, out = signed_up(client)
    assert out["user"]["email_verified"] is False
    assert len(outbox.sent) == 1 and outbox.sent[0].to == "sara@aui.ma"
    assert "verification code" in outbox.sent[0].subject
    assert client.get("/me", headers=h).json()["email_verified"] is False
    # Everything else is closed until the code is entered, whatever the role.
    assert client.get("/plans", headers=h).status_code == 403
    assert client.get("/mentors", headers=h).status_code == 403
    assert client.patch("/me", json={"name": "S"}, headers=h).status_code == 403
    # Signing in again does not skip it.
    login = client.post("/auth/login", json={"email": "sara@aui.ma", "password": "longenough1"})
    assert login.json()["user"]["email_verified"] is False


def test_right_code_verifies(client, outbox, on):
    h, _ = signed_up(client)
    done = client.post("/me/email/verify", json={"code": f" {code_in(outbox)} "}, headers=h)
    assert done.status_code == 200 and done.json()["email_verified"] is True
    assert client.get("/plans", headers=h).status_code == 200
    # Entering a code again is harmless; asking for a new one is refused (nothing to verify).
    assert client.post("/me/email/verify", json={"code": "000000"}, headers=h).status_code == 200
    assert client.post("/me/email/resend", headers=h).status_code == 400


def test_wrong_codes_run_out(client, outbox, on):
    h, _ = signed_up(client)
    right = code_in(outbox)
    wrong = "000000" if right != "000000" else "111111"
    first = client.post("/me/email/verify", json={"code": wrong}, headers=h)
    assert first.status_code == 400 and "4 tries left" in first.json()["detail"]
    for _ in range(4):
        client.post("/me/email/verify", json={"code": wrong}, headers=h)
    # Five wrong tries lock the code, even the right one.
    locked = client.post("/me/email/verify", json={"code": right}, headers=h)
    assert locked.status_code == 429
    assert client.get("/plans", headers=h).status_code == 403


def test_bad_format_is_refused(client, outbox, on):
    h, _ = signed_up(client)
    for bad in ("12345", "1234567", "abcdef", ""):
        assert client.post("/me/email/verify", json={"code": bad}, headers=h).status_code == 422


def test_expired_code(client, outbox, on, monkeypatch):
    h, _ = signed_up(client)
    clock(monkeypatch, minutes=verification.CODE_MINUTES + 1)
    late = client.post("/me/email/verify", json={"code": code_in(outbox)}, headers=h)
    assert late.status_code == 400 and "expired" in late.json()["detail"]


def test_resend_waits_a_minute_and_replaces_the_code(client, outbox, on, monkeypatch):
    h, _ = signed_up(client)
    first = code_in(outbox)
    too_soon = client.post("/me/email/resend", headers=h)
    assert too_soon.status_code == 429 and "Retry-After" in too_soon.headers
    assert len(outbox.sent) == 1
    clock(monkeypatch, seconds=verification.RESEND_SECONDS + 1)
    again = client.post("/me/email/resend", headers=h)
    assert again.status_code == 200 and again.json() == {"resend_after_seconds": 60}
    assert len(outbox.sent) == 2
    second = code_in(outbox)
    if second != first:  # one in a million they match
        assert client.post("/me/email/verify", json={"code": first}, headers=h).status_code == 400
    assert client.post("/me/email/verify", json={"code": second}, headers=h).status_code == 200


def test_mentors_and_advisors_verify_too(client, outbox, on):
    h, out = signed_up(client, "mo@aui.ma", role="mentor", invite_code="let-me-mentor")
    assert out["user"]["email_verified"] is False
    assert (
        client.post("/me/email/verify", json={"code": code_in(outbox)}, headers=h).status_code
        == 200
    )
    h2, out2 = signed_up(client, "ad@aui.ma", role="advisor", invite_code="let-me-advise")
    assert out2["user"]["email_verified"] is False and out2["user"]["setup_done"] is True
    assert (
        client.post("/me/email/verify", json={"code": code_in(outbox)}, headers=h2).status_code
        == 200
    )


def test_wrong_invite_sends_no_mail(client, outbox, on):
    assert register(client, "mo@aui.ma", role="mentor", invite_code="wrong").status_code == 403
    assert outbox.sent == []
