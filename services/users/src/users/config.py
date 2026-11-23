"""Settings read from the environment."""

import os

DEV_SECRET = "dev-only-change-me-dev-only-change-me"
TOKEN_HOURS = 8


def database_url() -> str:
    # Running on the host (make audit-dev, the tests): DATABASE_URL, or POSTGRES_PASSWORD from .env.
    password = os.environ.get("POSTGRES_PASSWORD", "lumen")
    url = os.environ.get("DATABASE_URL", f"postgresql://lumen:{password}@localhost:5432/lumen")
    # SQLAlchemy needs the driver name; the compose file uses the plain libpq form.
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


def jwt_secret() -> str:
    return os.environ.get("JWT_SECRET", DEV_SECRET)


def check_secret() -> None:
    """Refuse to start on the publicly known default secret (or a short one): anyone who can read
    the repository could otherwise sign in as any account and forge approved forms. Development and
    the tests switch the check off with LUMEN_ALLOW_DEV_SECRET=1."""
    if os.environ.get("LUMEN_ALLOW_DEV_SECRET") == "1":
        return
    secret = os.environ.get("JWT_SECRET", "")
    if len(secret) < 32 or secret == DEV_SECRET:
        raise RuntimeError(
            "JWT_SECRET is missing, shorter than 32 characters or the default: "
            "set your own in .env (make one with: openssl rand -hex 32)."
        )


def mentor_invite_code() -> str | None:
    """Code that lets someone register as a mentor; unset means mentors cannot self-register."""
    return os.environ.get("MENTOR_INVITE_CODE") or None


def advisor_invite_code() -> str | None:
    """Code that lets an AUI advisor register; unset means advisors cannot self-register."""
    return os.environ.get("ADVISOR_INVITE_CODE") or None


def form_signing_key() -> bytes:
    """Key that signs pre-registration forms (A63). FORM_SIGNING_KEY when set; otherwise derived
    from the JWT secret, so every deployment signs with its own key without extra setup."""
    import hashlib
    import hmac

    explicit = os.environ.get("FORM_SIGNING_KEY")
    if explicit:
        return explicit.encode()
    return hmac.new(jwt_secret().encode(), b"lumen pre-registration forms", hashlib.sha256).digest()


def email_verification() -> bool:
    """Whether new accounts must prove their email with a code and use an allowed address (A68).
    Off unless EMAIL_VERIFICATION is on/1/true/yes, so nobody is locked out before real email
    works."""
    return os.environ.get("EMAIL_VERIFICATION", "").lower() in ("on", "1", "true", "yes")


def email_domains() -> list[str]:
    """Email domains that may register while verification is on (EMAIL_ALLOWED_DOMAINS, a list)."""
    raw = os.environ.get("EMAIL_ALLOWED_DOMAINS", "aui.ma")
    return [d.strip().lower().lstrip("@") for d in raw.split(",") if d.strip()]


def web_url() -> str:
    """Where Lumen's pages are, for the links in emails."""
    return os.environ.get("WEB_URL", "http://localhost:3000").rstrip("/")


def mail() -> dict | None:
    """SMTP settings for the emails Lumen sends (A65); None when MAIL_SMTP_HOST is unset, and the
    emails are then only logged. Docker sends them to Mailpit, a local test inbox."""
    host = os.environ.get("MAIL_SMTP_HOST")
    if not host:
        return None
    return {
        "host": host,
        "port": int(os.environ.get("MAIL_SMTP_PORT", "587")),
        "user": os.environ.get("MAIL_SMTP_USER") or None,
        "password": os.environ.get("MAIL_SMTP_PASSWORD") or None,
        "starttls": os.environ.get("MAIL_STARTTLS", "").lower() in ("1", "true", "yes"),
        "sender": os.environ.get("MAIL_FROM", "Lumen <no-reply@lumen.local>"),
    }
