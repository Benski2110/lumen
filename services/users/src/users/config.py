"""Settings read from the environment."""

import os

DEV_SECRET = "dev-only-change-me-dev-only-change-me"
TOKEN_HOURS = 8


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "postgresql://lumen:lumen@localhost:5432/lumen")
    # SQLAlchemy needs the driver name; the compose file uses the plain libpq form.
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


def jwt_secret() -> str:
    return os.environ.get("JWT_SECRET", DEV_SECRET)


def mentor_invite_code() -> str | None:
    """Code that lets someone register as a mentor; unset means mentors cannot self-register."""
    return os.environ.get("MENTOR_INVITE_CODE") or None


def advisor_invite_code() -> str | None:
    """Code that lets an AUI advisor register; unset means advisors cannot self-register."""
    return os.environ.get("ADVISOR_INVITE_CODE") or None
