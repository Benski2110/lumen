"""Tables (own `users` schema) and engine setup."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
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
    role: Mapped[str] = mapped_column(String(16))  # "student" | "mentor"
    # Baccalaureate: "moroccan" | "french" | "international"; None until the student says.
    bac: Mapped[str | None] = mapped_column(String(16), nullable=True)
    student_id: Mapped[str | None] = mapped_column(String(10), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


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
