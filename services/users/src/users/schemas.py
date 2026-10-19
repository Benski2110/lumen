"""Pydantic API models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints

Role = Literal["student", "mentor"]
Bac = Literal["moroccan", "french", "international"]


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    role: Role = "student"
    invite_code: str | None = None  # required to register as a mentor


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    role: Role
    bac: Bac | None = None
    student_id: str | None = None


# An AUI student ID: digits only (entered by the student; never read from a transcript).
StudentId = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{4,10}$")]


class UserPatch(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    bac: Bac | None = None  # left as it is when omitted
    student_id: StudentId | None = None  # left as it is when omitted


class MentorOut(BaseModel):
    """What a student sees of a mentor when choosing one."""

    id: uuid.UUID
    name: str


class MentorChoice(BaseModel):
    mentor_id: uuid.UUID | None  # None removes the mentor


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut


class PlanIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    data: dict[str, Any]


class PlanSummary(BaseModel):
    id: uuid.UUID
    name: str
    updated_at: datetime


class PlanOut(PlanSummary):
    data: dict[str, Any]


class ApprovalOut(BaseModel):
    """A mentor's approval of what one exchange course counts as."""

    course_key: str
    counts_as: str
    mentor_name: str
    approved_at: datetime


class ApprovalIn(BaseModel):
    course_key: str = Field(min_length=1, max_length=80)
    counts_as: str = Field(min_length=1, max_length=20)
    approved: bool = True  # False withdraws the approval


class StudentOut(BaseModel):
    """One of a mentor's students, with the plan they saved most recently."""

    id: uuid.UUID
    name: str
    email: str
    student_id: str | None = None
    linked_at: datetime
    plan: PlanOut | None
    approvals: list[ApprovalOut] = Field(default_factory=list)


class ConcernMessage(BaseModel):
    role: Literal["student", "advisor"]
    content: str = Field(min_length=1, max_length=4000)


class ConcernIn(BaseModel):
    """A conversation with the advisor, shared with the student's mentor."""

    messages: list[ConcernMessage] = Field(min_length=1, max_length=40)
    note: str = Field(default="", max_length=1000)  # what the student adds for the mentor


class ConcernOut(BaseModel):
    id: uuid.UUID
    student_id: uuid.UUID
    student_name: str
    mentor_name: str
    note: str
    messages: list[ConcernMessage]
    created_at: datetime
    resolved_at: datetime | None


class ConcernPatch(BaseModel):
    resolved: bool
