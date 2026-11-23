import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from users.api import app
from users.db import SCHEMA

# The tests run on the development secret; a real run refuses it (config.check_secret).
os.environ["LUMEN_ALLOW_DEV_SECRET"] = "1"


class Outbox:
    """Stands in for the mail server: keeps what would have been sent."""

    def __init__(self):
        self.sent = []

    def send(self, mail):
        self.sent.append(mail)


@pytest.fixture(autouse=True)
def fresh_limits():
    """Each test starts with empty sign-in and request counters."""
    from users import limits

    limits.reset_all()
    yield
    limits.reset_all()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("MENTOR_INVITE_CODE", "let-me-mentor")
    monkeypatch.setenv("ADVISOR_INVITE_CODE", "let-me-advise")
    # One in-memory SQLite database shared across the test client's threads.
    app.state.engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
        execution_options={"schema_translate_map": {SCHEMA: None}},
    )
    app.state.mailer = Outbox()
    with TestClient(app) as c:
        yield c
    app.state.engine = None
    app.state.mailer = None


@pytest.fixture
def outbox(client):
    return app.state.mailer
