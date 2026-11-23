"""Ask Lumen answers signed-in accounts only, a few times a minute each."""

import pytest
from conftest import FakeAudit, FakeLLM, candidate, make_token
from fastapi.testclient import TestClient

from recommendations import auth
from recommendations.api import app
from recommendations.audit_client import HttpAudit

ADVISE = {
    "plan": {"program": "BSCSC"},
    "term": {"term": "fall", "year": 2027},
    "question": "databases",
    "limit": 2,
}
CHAT = {"messages": [{"role": "student", "content": "hello"}], "plan": {"program": "BSCSC"}}


@pytest.fixture
def anonymous(make_advisor):
    app.state.advisor = make_advisor(FakeAudit([candidate("CSC3326")]), FakeLLM(down=True))
    client = TestClient(app)
    client.headers.pop("Authorization")
    return client


@pytest.mark.parametrize(("path", "body"), [("/advise", ADVISE), ("/chat", CHAT)])
def test_a_post_without_a_token_is_refused(anonymous, path, body):
    res = anonymous.post(path, json=body)
    assert res.status_code == 401 and res.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize("path", ["/health", "/status"])
def test_health_and_status_stay_open(anonymous, path):
    assert anonymous.get(path).status_code == 200


@pytest.mark.parametrize(
    "token",
    [
        make_token(secret="not-the-secret-not-the-secret-not-the-secret"),
        make_token(hours=-1),
        "x.y.z",
    ],
    ids=["wrong secret", "expired", "garbage"],
)
def test_a_token_that_is_not_ours_is_refused(anonymous, token):
    res = anonymous.post("/advise", json=ADVISE, headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


def test_startup_refuses_the_default_secret(monkeypatch):
    monkeypatch.delenv("LUMEN_ALLOW_DEV_SECRET")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        auth.check_secret()
    monkeypatch.setenv("JWT_SECRET", "x" * 40)
    auth.check_secret()


def test_an_account_gets_ten_requests_a_minute(anonymous, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(auth, "_clock", lambda: now[0])
    mine = {"Authorization": f"Bearer {make_token(sub='1')}"}
    other = {"Authorization": f"Bearer {make_token(sub='2')}"}
    for _ in range(10):
        assert anonymous.post("/advise", json=ADVISE, headers=mine).status_code == 200
    refused = anonymous.post("/advise", json=ADVISE, headers=mine)
    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) >= 1
    assert "try again in" in refused.json()["detail"]
    # /chat counts against the same allowance; another account is not affected
    assert anonymous.post("/chat", json=CHAT, headers=mine).status_code == 429
    assert anonymous.post("/advise", json=ADVISE, headers=other).status_code == 200
    now[0] += 61  # the window passes
    assert anonymous.post("/advise", json=ADVISE, headers=mine).status_code == 200


def test_a_refused_sign_in_does_not_use_up_the_allowance(anonymous):
    for _ in range(15):
        assert anonymous.post("/advise", json=ADVISE).status_code == 401
    ok = anonymous.post("/advise", json=ADVISE, headers={"Authorization": f"Bearer {make_token()}"})
    assert ok.status_code == 200


class RecordingAudit(FakeAudit):
    """Records the token the request carried when the audit service would be asked."""

    seen: list = []

    def needed(self, plan, term):
        RecordingAudit.seen.append(auth.caller_token.get())
        return super().needed(plan, term)


def test_the_callers_token_reaches_the_audit_call(make_advisor):
    RecordingAudit.seen = []
    app.state.advisor = make_advisor(RecordingAudit([candidate("CSC3326")]), FakeLLM(down=True))
    token = make_token(sub="7")
    client = TestClient(app)
    res = client.post("/advise", json=ADVISE, headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200 and RecordingAudit.seen == [token]


def test_the_audit_client_sends_the_callers_token(monkeypatch):
    sent = {}

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"valid": True}

    def post(url, json, headers, timeout):
        sent["headers"] = headers
        return Reply()

    monkeypatch.setattr("recommendations.audit_client.httpx.post", post)
    audit = HttpAudit("http://audit")
    auth.caller_token.set("abc")
    audit._post("/validate", {})
    assert sent["headers"] == {"Authorization": "Bearer abc"}
    auth.caller_token.set(None)
    audit._post("/validate", {})
    assert sent["headers"] == {}
