from fastapi.testclient import TestClient

from audit.api import app


def test_health_and_validate():
    with TestClient(app) as client:
        assert client.get("/health").json()["status"] == "ok"
        assert client.get("/courses/csc2302").json()["code"] == "CSC2302"
        assert client.get("/courses/NOPE").status_code == 404

        res = client.post(
            "/validate",
            json={
                "program": "BSCS",
                "terms": [{"term": "fall", "year": 2026, "courses": ["CSC2302"]}],
            },
        )
        assert res.status_code == 200
        assert res.json()["valid"] is False
