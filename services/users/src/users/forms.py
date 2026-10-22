"""Pre-registration forms: the record an advisor's approval creates, its verification code and
its signature (A63).

The signed payload is what the form shows (student, semester, courses, alternates, mentor and
advisor approvals). The PDF carries the payload and signature in its metadata and prints the code
and a QR link; anyone with the code can compare a form with Lumen's record, and a file whose
payload or signature was edited fails the check. HMAC-SHA256 with a server-side key: only Lumen
can sign or check, which is the point.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets

from users import config

# Crockford base32 without I, L, O, U: no letters that read as digits.
ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def new_code() -> str:
    """A random 10-character code (50 bits), shown as two groups: "7KQ2M-9XD4R"."""
    raw = "".join(secrets.choice(ALPHABET) for _ in range(10))
    return f"{raw[:5]}-{raw[5:]}"


def canonical(payload: dict) -> bytes:
    """One byte string per payload, whatever the key order, for signing and comparing."""
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def sign(payload: dict) -> str:
    return hmac.new(config.form_signing_key(), canonical(payload), hashlib.sha256).hexdigest()


def is_authentic(payload: dict, signature: str) -> bool:
    return hmac.compare_digest(sign(payload), signature or "")
