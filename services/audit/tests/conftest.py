import datetime as dt
import os
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient

from audit.catalog import load_catalog

# The tests run on the development secret; a real run refuses it (audit.auth.check_secret).
os.environ["LUMEN_ALLOW_DEV_SECRET"] = "1"

TESTS = Path(__file__).resolve().parent
SAMPLE_PATH = TESTS / "fixtures" / "sample.yaml"
BSCSC_PATH = TESTS.parents[2] / "data" / "catalog" / "2023-2025"


@pytest.fixture(scope="session")
def catalog():
    """Small fixed catalog for engine behaviour tests."""
    return load_catalog(SAMPLE_PATH)


@pytest.fixture(scope="session")
def bscsc():
    """The real AUI BSCSC catalog in data/catalog."""
    return load_catalog(BSCSC_PATH)


def make_token(secret: str | None = None, hours: float = 1, **claims) -> str:
    """A token like the users service issues (HS256, sub and exp)."""
    from audit.auth import DEV_SECRET

    now = dt.datetime.now(dt.UTC)
    body = {"sub": "42", "exp": now + dt.timedelta(hours=hours), **claims}
    return jwt.encode(
        {k: v for k, v in body.items() if v is not None}, secret or DEV_SECRET, "HS256"
    )


@pytest.fixture(autouse=True)
def signed_in(monkeypatch):
    """Every TestClient starts signed in; the auth tests take the header off."""
    original = TestClient.__init__

    def init(self, *args, **kwargs):
        original(self, *args, **kwargs)
        self.headers.setdefault("Authorization", f"Bearer {make_token()}")

    monkeypatch.setattr(TestClient, "__init__", init)
