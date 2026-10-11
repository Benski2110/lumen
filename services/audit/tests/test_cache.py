import fakeredis
import redis
from fastapi.testclient import TestClient

from audit.api import app
from audit.cache import ValidationCache

PLAN = {
    "program": "BSCS",
    "terms": [{"term": "fall", "year": 2026, "courses": ["CSC2302"]}],
}


def _client(cache_client):
    client = TestClient(app)
    client.__enter__()
    app.state.cache = ValidationCache(cache_client, "testdigest")
    return client


def test_second_identical_validate_is_a_hit():
    fake = fakeredis.FakeRedis()
    client = _client(fake)
    try:
        first = client.post("/validate", json=PLAN)
        second = client.post("/validate", json=PLAN)
        assert first.headers["X-Cache"] == "MISS"
        assert second.headers["X-Cache"] == "HIT"
        assert first.json() == second.json()
        assert 0 < fake.ttl(next(iter(fake.keys("*")))) <= 3600
    finally:
        client.__exit__(None, None, None)


def test_different_plans_do_not_share_entries():
    client = _client(fakeredis.FakeRedis())
    try:
        client.post("/validate", json=PLAN)
        other = {**PLAN, "specialization": "THY"}
        assert client.post("/validate", json=other).headers["X-Cache"] == "MISS"
    finally:
        client.__exit__(None, None, None)


def test_catalog_digest_is_part_of_the_key():
    fake = fakeredis.FakeRedis()
    a = ValidationCache(fake, "one")
    b = ValidationCache(fake, "two")
    from audit.schemas import Plan

    plan = Plan(program="BSCS")
    assert a.key(plan) != b.key(plan)


class _Broken(redis.Redis):
    def get(self, *a, **k):
        raise redis.ConnectionError("down")

    def set(self, *a, **k):
        raise redis.ConnectionError("down")

    def ping(self, *a, **k):
        raise redis.ConnectionError("down")


def test_redis_outage_falls_back_to_the_validator():
    client = _client(_Broken())
    try:
        res = client.post("/validate", json=PLAN)
        assert res.status_code == 200
        assert res.headers["X-Cache"] == "MISS"
        assert client.get("/health").json()["cache"] == "down"
    finally:
        client.__exit__(None, None, None)


def test_cache_disabled_without_redis_url():
    client = _client(None)
    try:
        assert client.get("/health").json()["cache"] == "disabled"
        assert client.post("/validate", json=PLAN).status_code == 200
    finally:
        client.__exit__(None, None, None)
