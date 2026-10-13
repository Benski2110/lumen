"""Password hashing and JWT issue/verify."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from users import config

_hasher = PasswordHasher()
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def issue_token(account_id: uuid.UUID, role: str) -> str:
    now = datetime.now(UTC)
    claims = {
        "sub": str(account_id),
        "role": role,
        "iat": now,
        "exp": now + timedelta(hours=config.TOKEN_HOURS),
    }
    return jwt.encode(claims, config.jwt_secret(), algorithm=ALGORITHM)


def decode_token(token: str) -> dict | None:
    """The token's claims, or None if it is invalid or expired."""
    try:
        return jwt.decode(
            token, config.jwt_secret(), algorithms=[ALGORITHM], options={"require": ["sub", "exp"]}
        )
    except jwt.PyJWTError:
        return None
