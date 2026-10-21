import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from users.api import app
from users.db import SCHEMA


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
    with TestClient(app) as c:
        yield c
    app.state.engine = None
