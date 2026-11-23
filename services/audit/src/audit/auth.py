"""Who is calling: a signed-in Lumen account.

The users service signs the token (HS256, `sub` and `exp`); this service only checks it with the
same JWT_SECRET. Public catalog facts (GET) stay open; every POST needs a token, so the solver
cannot be kept busy by anyone who merely reaches the port. No code is shared with the users service.
"""

from __future__ import annotations

import os

import jwt
from fastapi import Header, HTTPException

DEV_SECRET = "dev-only-change-me-dev-only-change-me"
ALGORITHM = "HS256"


def secret() -> str:
    return os.environ.get("JWT_SECRET", DEV_SECRET)


def check_secret() -> None:
    """Refuse to start on the published default (or a short) secret: anyone who can read the
    repository could then sign a token. Development and tests set LUMEN_ALLOW_DEV_SECRET=1."""
    if os.environ.get("LUMEN_ALLOW_DEV_SECRET") == "1":
        return
    value = os.environ.get("JWT_SECRET", "")
    if len(value) < 32 or value == DEV_SECRET:
        raise RuntimeError(
            "JWT_SECRET is missing, shorter than 32 characters or the default: "
            "set your own in .env (make one with: openssl rand -hex 32)."
        )


def require_account(authorization: str | None = Header(default=None)) -> str:
    """The signed-in account's id, or 401."""
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in to use Lumen.", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = jwt.decode(
            token, secret(), algorithms=[ALGORITHM], options={"require": ["sub", "exp"]}
        )
    except jwt.PyJWTError:
        raise HTTPException(
            401, "Your sign-in has expired or is not valid.", headers={"WWW-Authenticate": "Bearer"}
        ) from None
    return str(claims["sub"])
