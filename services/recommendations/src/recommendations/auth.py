"""Who is calling Ask Lumen: a signed-in Lumen account, a few times a minute.

The users service signs the token (HS256, `sub` and `exp`); this service only checks it with the
same JWT_SECRET. `/chat` and `/advise` call a hosted model with a small daily allowance, so each
account gets a few requests a minute and anyone else gets nothing. The caller's token is also kept
for the request so that the audit service is asked on the caller's behalf. No code is shared with
the other services.
"""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from contextvars import ContextVar

import jwt
from fastapi import Header, HTTPException

DEV_SECRET = "dev-only-change-me-dev-only-change-me"
ALGORITHM = "HS256"
LIMIT = 10  # requests ...
WINDOW = 60.0  # ... per this many seconds, per account

# The raw token of the request being served, for the call to the audit service.
caller_token: ContextVar[str | None] = ContextVar("caller_token", default=None)
_clock = time.monotonic  # tests replace it
_recent: dict[str, deque[float]] = defaultdict(deque)  # counts reset on restart (one process)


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


async def require_account(authorization: str | None = Header(default=None)) -> str:
    """The signed-in account's id, or 401. (async, so the token it stores reaches the endpoint.)"""
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            401, "Sign in to use Ask Lumen.", headers={"WWW-Authenticate": "Bearer"}
        )
    try:
        claims = jwt.decode(
            token, secret(), algorithms=[ALGORITHM], options={"require": ["sub", "exp"]}
        )
    except jwt.PyJWTError:
        raise HTTPException(
            401, "Your sign-in has expired or is not valid.", headers={"WWW-Authenticate": "Bearer"}
        ) from None
    caller_token.set(token)
    return str(claims["sub"])


async def limit_requests(authorization: str | None = Header(default=None)) -> str:
    """The same check, then at most LIMIT requests per WINDOW seconds for that account."""
    account = await require_account(authorization)
    now = _clock()
    recent = _recent[account]
    while recent and now - recent[0] >= WINDOW:
        recent.popleft()
    if len(recent) >= LIMIT:
        wait = max(1, int(WINDOW - (now - recent[0])) + 1)
        raise HTTPException(
            429,
            f"Ask Lumen needs a moment: try again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )
    recent.append(now)
    return account
