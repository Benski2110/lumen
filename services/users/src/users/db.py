"""Tables (own `users` schema) and engine setup."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Uuid,
    create_engine,
    text,
)
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

SCHEMA = "users"


def _now() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)


class Account(Base):
    __tablename__ = "account"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16))  # "student" | "mentor" | "advisor"
    # Baccalaureate: "moroccan" | "french" | "international"; None until the student says.
    bac: Mapped[str | None] = mapped_column(String(16), nullable=True)
    student_id: Mapped[str | None] = mapped_column(String(10), nullable=True)
    # The first-time setup page (student ID, degree, transcript) has been filled in. New students
    # and mentors start without it; accounts made before the page existed count as set up.
    setup_done: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # The emailed code was entered (A68). Accounts made before it existed count as verified.
    email_verified: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class EmailCode(Base):
    """The code last emailed to an account, kept as a keyed hash (A68)."""

    __tablename__ = "email_code"

    account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    code_hash: Mapped[str] = mapped_column(String(64))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, default=0)


class SavedPlan(Base):
    __tablename__ = "plan"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    # The planner's state, opaque to this service (the audit service defines its shape).
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now
    )


class Mentorship(Base):
    """A student's chosen peer mentor; one mentor per student, set by the student.

    A separate table rather than a column on `account`, because tables are created at
    startup without migrations and an existing table would not gain a new column.
    """

    __tablename__ = "mentorship"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    mentor_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Concern(Base):
    """An advisor conversation a student shared with their mentor."""

    __tablename__ = "concern"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    # The mentor at the time of sharing; a later change of mentor does not move it.
    mentor_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    note: Mapped[str] = mapped_column(String(1000), default="")
    messages: Mapped[list] = mapped_column(JSON)  # [{"role": "student"|"advisor", "content"}]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ExchangeApproval(Base):
    """A mentor's approval of what one exchange course counts as in a student's plan.

    The course and its match live in the plan (opaque here); `course_key` names the course and
    `counts_as` the match approved, so a student who changes the match needs a new approval.
    """

    __tablename__ = "exchange_approval"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    course_key: Mapped[str] = mapped_column(String(80), primary_key=True)
    counts_as: Mapped[str] = mapped_column(String(20))
    # Kept by name too, so an approval outlives a change of mentor.
    mentor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="SET NULL"), nullable=True
    )
    mentor_name: Mapped[str] = mapped_column(String(120))
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class PlanReview(Base):
    """A student's degree plan sent to their mentor, and the mentor's answer.

    `snapshot` is the plan as sent (opaque here, like `plan.data`), so a later edit can be told
    apart from what the mentor approved. One review per student; sending again replaces it.
    """

    __tablename__ = "plan_review"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    status: Mapped[str] = mapped_column(String(16))  # "submitted" | "approved" | "returned"
    snapshot: Mapped[dict] = mapped_column(JSON)
    comment: Mapped[str] = mapped_column(String(1000), default="")
    # The reviewing mentor, kept by name too so a review outlives a change of mentor.
    mentor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="SET NULL"), nullable=True
    )
    mentor_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Advising(Base):
    """A student's AUI advisor, named by the student (one advisor per student)."""

    __tablename__ = "advising"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    advisor_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Clearance(Base):
    """An advisor's answer to a student's pre-registration form for one semester: cleared or
    denied (with the reason).

    `courses` are the semester's courses when answered, so a later change can be told apart. A
    clearance carries the form's verification code, its signed payload and the signature (A63).
    """

    __tablename__ = "clearance"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), primary_key=True
    )
    term: Mapped[str] = mapped_column(String(8), primary_key=True)
    year: Mapped[int] = mapped_column(primary_key=True)
    courses: Mapped[list] = mapped_column(JSON)
    advisor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="SET NULL"), nullable=True
    )
    advisor_name: Mapped[str] = mapped_column(String(120))
    cleared_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    status: Mapped[str] = mapped_column(String(16), default="cleared")  # "cleared" | "denied"
    comment: Mapped[str] = mapped_column(String(1000), default="")
    alternates: Mapped[list] = mapped_column(JSON, default=list)
    code: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    signature: Mapped[str | None] = mapped_column(String(128), nullable=True)


class Meeting(Base):
    """A meeting a mentor calls when sending a plan back, or an advisor when denying a form (A65).

    `starts_at` is the local time as the host typed it ("2026-10-27T10:00", AUI's time): one
    campus, one time zone. The student confirms it; a new meeting from the same host replaces an
    unconfirmed one.
    """

    __tablename__ = "meeting"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="CASCADE"), index=True
    )
    host_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey(f"{SCHEMA}.account.id", ondelete="SET NULL"), nullable=True
    )
    host_name: Mapped[str] = mapped_column(String(120))
    host_role: Mapped[str] = mapped_column(String(16))  # "mentor" | "advisor"
    about: Mapped[str] = mapped_column(String(16))  # "plan" (sent back) | "form" (denied)
    starts_at: Mapped[str] = mapped_column(String(16))
    place: Mapped[str] = mapped_column(String(200))
    note: Mapped[str] = mapped_column(String(1000), default="")
    status: Mapped[str] = mapped_column(String(16), default="proposed")  # | "confirmed"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        # SQLite has no schemas; tests map `users` away.
        return create_engine(url, execution_options={"schema_translate_map": {SCHEMA: None}})
    return create_engine(url, pool_pre_ping=True)


def create_tables(engine: Engine) -> None:
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(text(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}"))
    Base.metadata.create_all(engine)
    if engine.dialect.name == "postgresql":
        # create_all leaves existing tables alone, so a column added later is added here.
        with engine.begin() as conn:
            conn.execute(
                text(f"ALTER TABLE {SCHEMA}.account ADD COLUMN IF NOT EXISTS bac VARCHAR(16)")
            )
            conn.execute(
                text(
                    f"ALTER TABLE {SCHEMA}.account ADD COLUMN IF NOT EXISTS student_id VARCHAR(10)"
                )
            )
            conn.execute(
                text(
                    f"ALTER TABLE {SCHEMA}.account"
                    " ADD COLUMN IF NOT EXISTS setup_done BOOLEAN NOT NULL DEFAULT true"
                )
            )
            conn.execute(
                text(
                    f"ALTER TABLE {SCHEMA}.account"
                    " ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true"
                )
            )
            # Pre-registration forms (A63) on clearances made before they existed.
            for column in (
                "status VARCHAR(16) NOT NULL DEFAULT 'cleared'",
                "comment VARCHAR(1000) NOT NULL DEFAULT ''",
                "alternates JSON NOT NULL DEFAULT '[]'",
                "code VARCHAR(16)",
                "payload JSON",
                "signature VARCHAR(128)",
            ):
                conn.execute(
                    text(f"ALTER TABLE {SCHEMA}.clearance ADD COLUMN IF NOT EXISTS {column}")
                )
