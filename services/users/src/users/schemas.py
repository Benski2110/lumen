"""Pydantic API models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field

Role = Literal["student", "mentor"]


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


class UserPatch(BaseModel):
    name: str = Field(min_length=1, max_length=120)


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


class StudentOut(BaseModel):
    """One of a mentor's students, with the plan they saved most recently."""

    id: uuid.UUID
    name: str
    email: str
    linked_at: datetime
    plan: PlanOut | None
