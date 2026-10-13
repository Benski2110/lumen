from conftest import FakeAudit, FakeLLM, candidate
from fastapi.testclient import TestClient

from recommendations.api import app

BODY = {
    "plan": {"program": "BSCSC"},
    "term": {"term": "fall", "year": 2027},
    "question": "databases",
    "limit": 2,
}


def client_with(advisor):
    app.state.advisor = advisor
    return TestClient(app)


def test_health():
    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_advise_returns_cited_recommendations(make_advisor):
    advisor = make_advisor(
        FakeAudit([candidate("CSC3326"), candidate("CSC3371")]), FakeLLM(down=True)
    )
    with client_with(advisor) as c:
        res = c.post("/advise", json=BODY)
    assert res.status_code == 200
    body = res.json()
    assert body["recommendations"][0]["code"] == "CSC3326"
    assert body["recommendations"][0]["source"]["page"] >= 222
    assert body["llm_used"] is False and body["audit_checked"] is True


def test_audit_down_is_a_503(make_advisor):
    advisor = make_advisor(FakeAudit([], down=True), FakeLLM(down=True))
    with client_with(advisor) as c:
        res = c.post("/advise", json=BODY)
    assert res.status_code == 503
    assert "audit" in res.json()["detail"].lower()


def test_bad_input_is_a_422(make_advisor):
    advisor = make_advisor(FakeAudit([]), FakeLLM(down=True))
    with client_with(advisor) as c:
        assert c.post("/advise", json={**BODY, "limit": 99}).status_code == 422
        assert c.post("/advise", json={**BODY, "question": "x" * 501}).status_code == 422
        assert c.post("/advise", json={"plan": {"program": "BSCSC"}}).status_code == 422


def test_status_reports_corpus_and_model(make_advisor):
    advisor = make_advisor(FakeAudit([]), FakeLLM(down=True))
    with client_with(advisor) as c:
        body = c.get("/status").json()
    assert body["chunks"] > 80 and body["llm_model"] == "FakeLLM"
