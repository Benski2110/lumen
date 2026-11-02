"""Email verification by a six-digit code (A68).

A new account (while EMAIL_VERIFICATION is on) gets a code by email. The code is kept as a keyed
hash, works for 15 minutes and allows 5 wrong tries; a new one can be asked for once a minute.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from users import config
from users.db import Account, EmailCode

CODE_MINUTES = 15
MAX_ATTEMPTS = 5
RESEND_SECONDS = 60


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(t: datetime) -> datetime:
    # SQLite hands datetimes back without their timezone.
    return t if t.tzinfo else t.replace(tzinfo=UTC)


def _hash(account_id, code: str) -> str:
    return hmac.new(
        config.jwt_secret().encode(), f"{account_id}:{code}".encode(), hashlib.sha256
    ).hexdigest()


def issue(db: Session, account: Account) -> str:
    """A fresh code for the account, replacing any earlier one. Refused (429) within a minute of the
    last one, so the mail server is not used to flood an inbox."""
    now = _now()
    row = db.get(EmailCode, account.id)
    if row is not None:
        wait = RESEND_SECONDS - (now - _aware(row.sent_at)).total_seconds()
        if wait > 0:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"Wait {int(wait) + 1} seconds before asking for a new code.",
                headers={"Retry-After": str(int(wait) + 1)},
            )
    code = f"{secrets.randbelow(10**6):06d}"
    if row is None:
        row = EmailCode(account_id=account.id)
        db.add(row)
    row.code_hash = _hash(account.id, code)
    row.sent_at = now
    row.expires_at = now + timedelta(minutes=CODE_MINUTES)
    row.attempts = 0
    db.commit()
    return code


def check(db: Session, account: Account, code: str) -> None:
    """Mark the account verified when the code is right; otherwise raise 400 (429 once the wrong
    tries are used up)."""
    row = db.get(EmailCode, account.id)
    if row is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "No code has been sent. Ask for a new one."
        )
    if row.attempts >= MAX_ATTEMPTS:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong codes. Ask for a new one."
        )
    if _now() > _aware(row.expires_at):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "That code has expired. Ask for a new one."
        )
    if not hmac.compare_digest(row.code_hash, _hash(account.id, code)):
        row.attempts += 1
        db.commit()
        left = MAX_ATTEMPTS - row.attempts
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"That code is not right. {left} {'try' if left == 1 else 'tries'} left."
            if left
            else "That code is not right. Ask for a new one.",
        )
    account.email_verified = True
    db.delete(row)
    db.commit()
