"""Pydantic API models."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator

# Sizes of the JSON a client may send (serialized). Measured 2026-11-21: the largest saved plan is
# 5.5 KB (a generous four-year plan with every detail 7.7 KB), the largest form payload 539 bytes,
# the largest review snapshot 2.5 KB. The caps are about ten times that.
MAX_PLAN_BYTES = 100_000
MAX_FORM_BYTES = 8_000


def _within(value: dict, limit: int, what: str) -> dict:
    if len(json.dumps(value, separators=(",", ":"))) > limit:
        raise ValueError(f"{what} is too large (over {limit // 1000} KB)")
    return value


Role = Literal["student", "mentor", "advisor"]
Bac = Literal["moroccan", "french", "international"]


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)
    role: Role = "student"
    invite_code: str | None = None  # required to register as a mentor or an advisor


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    role: Role
    bac: Bac | None = None
    student_id: str | None = None
    setup_done: bool = True
    email_verified: bool = True  # false until the emailed code is entered (A68)


# An AUI student ID: digits only (entered by the student; never read from a transcript).
StudentId = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{4,10}$")]


class EmailCodeIn(BaseModel):
    code: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]


class ResendOut(BaseModel):
    resend_after_seconds: int


class UserPatch(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    bac: Bac | None = None  # left as it is when omitted
    student_id: StudentId | None = None  # left as it is when omitted
    setup_done: Literal[True] | None = None  # the setup page was finished; it cannot be undone


class MentorOut(BaseModel):
    """What a student sees of a mentor when choosing one."""

    id: uuid.UUID
    name: str


class AdvisorOut(BaseModel):
    """What a student sees of the advisor they are assigned to."""

    id: uuid.UUID
    name: str
    email: str


class AdvisorChoice(BaseModel):
    advisor_id: uuid.UUID | None  # None removes the advisor


class ClearanceOut(BaseModel):
    """An advisor's answer to a pre-registration form for one semester: cleared, with the form's
    verification code and signed payload, or denied with the reason (A63)."""

    term: Literal["fall", "spring", "summer"]
    year: int
    courses: list[str]
    alternates: list[str] = Field(default_factory=list)
    advisor_name: str
    cleared_at: datetime  # when the advisor answered
    status: Literal["cleared", "denied"] = "cleared"
    comment: str = ""
    code: str | None = None
    payload: dict | None = None
    signature: str | None = None


class FormDetails(BaseModel):
    """What the form names the student's program by, as the dashboard shows it."""

    school: str = Field("", max_length=40)
    program: str = Field("", max_length=160)
    degree: str = Field("", max_length=160)  # the specialization or concentration


class MeetingIn(BaseModel):
    """A meeting the mentor or advisor calls (A65): local AUI time, a place, a note."""

    starts_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$")  # "2026-10-27T10:00"
    place: str = Field(min_length=1, max_length=200)  # an office, or an online meeting link
    note: str = Field("", max_length=1000)


class MeetingOut(BaseModel):
    id: uuid.UUID
    host_name: str
    host_role: Literal["mentor", "advisor"]
    about: Literal["plan", "form"]
    starts_at: str
    place: str
    note: str = ""
    status: Literal["proposed", "confirmed"]
    created_at: datetime
    confirmed_at: datetime | None = None


class ClearanceIn(BaseModel):
    term: Literal["fall", "spring", "summer"]
    year: int = Field(ge=2000, le=2100)
    courses: list[str] = Field(default_factory=list, max_length=20)
    alternates: list[str] = Field(default_factory=list, max_length=2)
    decision: Literal["approve", "deny"] = "approve"
    comment: str = Field("", max_length=1000)  # why, when denying
    form: FormDetails = Field(default_factory=FormDetails)
    cleared: bool = True  # False withdraws the answer
    meeting: MeetingIn | None = None  # required when denying (A65)


class FormOut(BaseModel):
    """A pre-registration form as Lumen recorded it, for anyone holding its code."""

    code: str
    payload: dict
    signature_valid: bool


class FormCheckIn(BaseModel):
    payload: dict  # as read from the PDF's metadata
    signature: str = Field(max_length=128)

    @field_validator("payload")
    @classmethod
    def _small_enough(cls, v: dict) -> dict:
        return _within(v, MAX_FORM_BYTES, "The form")


class FormCheckOut(BaseModel):
    authentic: bool  # signed by Lumen and not edited since
    matches_record: bool  # and the same as the form Lumen holds for its code (not withdrawn)
    record: dict | None = None


class MentorChoice(BaseModel):
    mentor_id: uuid.UUID | None  # None removes the mentor


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserOut


class PlanIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    data: dict[str, Any]

    @field_validator("data")
    @classmethod
    def _small_enough(cls, v: dict) -> dict:
        return _within(v, MAX_PLAN_BYTES, "The plan")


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


class PlanReviewOut(BaseModel):
    """A degree plan sent to the mentor: what was sent and the mentor's answer."""

    status: Literal["submitted", "approved", "returned"]
    snapshot: dict
    comment: str = ""
    mentor_name: str | None = None
    submitted_at: datetime
    reviewed_at: datetime | None = None


class PlanSubmitIn(BaseModel):
    snapshot: dict  # the plan as the student sends it

    @field_validator("snapshot")
    @classmethod
    def _small_enough(cls, v: dict) -> dict:
        return _within(v, MAX_PLAN_BYTES, "The plan")


class PlanDecisionIn(BaseModel):
    decision: Literal["approve", "return"]
    comment: str = Field("", max_length=1000)  # what to fix, when sending it back
    meeting: MeetingIn | None = None  # required when sending it back (A65)


class StudentOut(BaseModel):
    """One of a mentor's students, with the plan they saved most recently."""

    id: uuid.UUID
    name: str
    email: str
    student_id: str | None = None
    linked_at: datetime
    plan: PlanOut | None
    approvals: list[ApprovalOut] = Field(default_factory=list)
    review: PlanReviewOut | None = None
    meeting: MeetingOut | None = None  # the latest one this mentor called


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


class AdviseeOut(BaseModel):
    """One of an advisor's students: the latest plan, the mentor's review and the clearances."""

    id: uuid.UUID
    name: str
    email: str
    student_id: str | None = None
    mentor_name: str | None = None
    plan: PlanOut | None
    review: PlanReviewOut | None = None
    clearances: list[ClearanceOut] = Field(default_factory=list)
    meeting: MeetingOut | None = None  # the latest one this advisor called
