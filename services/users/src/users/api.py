"""User Management service HTTP API."""

from __future__ import annotations

import hmac
import os
import uuid
from collections.abc import Iterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from users import config, forms, limits, mail, security, verification
from users.db import (
    Account,
    Advising,
    Clearance,
    Concern,
    ExchangeApproval,
    Meeting,
    Mentorship,
    PlanReview,
    SavedPlan,
    create_tables,
    make_engine,
)
from users.schemas import (
    AdviseeOut,
    AdvisorChoice,
    AdvisorOut,
    ApprovalIn,
    ApprovalOut,
    ClearanceIn,
    ClearanceOut,
    ConcernIn,
    ConcernOut,
    ConcernPatch,
    EmailCodeIn,
    FormCheckIn,
    FormCheckOut,
    FormOut,
    LoginIn,
    MeetingIn,
    MeetingOut,
    MentorChoice,
    MentorOut,
    PlanDecisionIn,
    PlanIn,
    PlanOut,
    PlanReviewOut,
    PlanSubmitIn,
    PlanSummary,
    RegisterIn,
    ResendOut,
    StudentOut,
    TokenOut,
    UserOut,
    UserPatch,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    config.check_secret()
    # Tests install their own engine before startup.
    if getattr(app.state, "engine", None) is None:
        app.state.engine = make_engine(config.database_url())
    if getattr(app.state, "mailer", None) is None:
        app.state.mailer = mail.SmtpMailer(config.mail())
    create_tables(app.state.engine)
    yield


app = FastAPI(title="Lumen User Management Service", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("LUMEN_CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)

bearer = HTTPBearer(auto_error=False)


def _engine() -> Engine:
    return app.state.engine


def get_session() -> Iterator[Session]:
    with Session(_engine()) as session:
        yield session


DB = Annotated[Session, Depends(get_session)]


def _signed_in(
    db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> Account:
    claims = security.decode_token(credentials.credentials) if credentials else None
    account = db.get(Account, uuid.UUID(claims["sub"])) if claims else None
    if account is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Not signed in",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return account


def current_account(account: Annotated[Account, Depends(_signed_in)]) -> Account:
    # Until the emailed code is entered, only /me and the verification routes answer (A68).
    if not account.email_verified:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Verify your email address first")
    return account


Me = Annotated[Account, Depends(current_account)]
AnyMe = Annotated[Account, Depends(_signed_in)]  # signed in, verified or not


def _user_out(account: Account) -> UserOut:
    return UserOut(
        id=account.id,
        email=account.email,
        name=account.name,
        role=account.role,
        bac=account.bac,
        student_id=account.student_id,
        setup_done=account.setup_done,
        email_verified=account.email_verified,
    )


def _token_out(account: Account) -> TokenOut:
    return TokenOut(
        access_token=security.issue_token(account.id, account.role), user=_user_out(account)
    )


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/auth/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: DB, tasks: BackgroundTasks, request: Request) -> TokenOut:
    limits.REGISTER_RATE.hit(limits.client_key(request))
    verifying = config.email_verification()
    domains = config.email_domains()
    if verifying and body.email.rsplit("@", 1)[-1].lower() not in domains:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Use your AUI email address ({' or '.join('@' + d for d in domains)}).",
        )
    if body.role in ("mentor", "advisor"):
        expected = (
            config.mentor_invite_code() if body.role == "mentor" else config.advisor_invite_code()
        )
        if expected is None or not hmac.compare_digest(body.invite_code or "", expected):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, f"A valid {body.role} invite code is required"
            )
    account = Account(
        email=body.email.lower(),
        name=body.name.strip(),
        password_hash=security.hash_password(body.password),
        role=body.role,
        # Students and mentors (who plan their own degree) fill in the setup page first.
        setup_done=body.role == "advisor",
        email_verified=not verifying,
    )
    db.add(account)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That email is already registered") from None
    if verifying:
        _send_code(db, account, tasks)
    return _token_out(account)


@app.post("/auth/login", response_model=TokenOut)
def login(body: LoginIn, db: DB, request: Request) -> TokenOut:
    limits.LOGIN_RATE.hit(limits.client_key(request))
    email = body.email.lower()
    limits.LOGIN_FAILURES.check(email)  # locked after 5 wrong passwords, even for a right one
    account = db.scalar(select(Account).where(Account.email == email))
    # Same error for an unknown email and a wrong password, so emails cannot be probed.
    if account is None or not security.verify_password(body.password, account.password_hash):
        limits.LOGIN_FAILURES.record(email)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    limits.LOGIN_FAILURES.clear(email)
    return _token_out(account)


def _send_code(db: Session, account: Account, tasks: BackgroundTasks) -> None:
    code = verification.issue(db, account)
    message = mail.email_code(account.email, account.name, code, verification.CODE_MINUTES)
    tasks.add_task(app.state.mailer.send, message)


@app.get("/me", response_model=UserOut)
def me(account: AnyMe) -> UserOut:
    return _user_out(account)


@app.post("/me/email/verify", response_model=UserOut)
def verify_email(body: EmailCodeIn, account: AnyMe, db: DB) -> UserOut:
    if not account.email_verified:
        verification.check(db, account, body.code)
    return _user_out(account)


@app.post("/me/email/resend", response_model=ResendOut)
def resend_email_code(account: AnyMe, db: DB, tasks: BackgroundTasks) -> ResendOut:
    if account.email_verified:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your email address is already verified")
    _send_code(db, account, tasks)
    return ResendOut(resend_after_seconds=verification.RESEND_SECONDS)


@app.patch("/me", response_model=UserOut)
def update_me(body: UserPatch, account: Me, db: DB) -> UserOut:
    account.name = body.name.strip()
    if "bac" in body.model_fields_set:
        account.bac = body.bac
    if "student_id" in body.model_fields_set:
        account.student_id = body.student_id
    if body.setup_done:
        account.setup_done = True
    db.commit()
    return _user_out(account)


def _own_plan(db: Session, account: Account, plan_id: uuid.UUID) -> SavedPlan:
    plan = db.get(SavedPlan, plan_id)
    # 404 rather than 403 for someone else's plan, so ids cannot be probed.
    if plan is None or plan.owner_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found")
    return plan


@app.get("/plans", response_model=list[PlanSummary])
def list_plans(account: Me, db: DB) -> list[SavedPlan]:
    stmt = (
        select(SavedPlan)
        .where(SavedPlan.owner_id == account.id)
        .order_by(SavedPlan.updated_at.desc())
    )
    return list(db.scalars(stmt))


@app.post("/plans", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
def create_plan(body: PlanIn, account: Me, db: DB) -> SavedPlan:
    plan = SavedPlan(owner_id=account.id, name=body.name.strip(), data=body.data)
    db.add(plan)
    db.commit()
    return plan


@app.get("/plans/{plan_id}", response_model=PlanOut)
def get_plan(plan_id: uuid.UUID, account: Me, db: DB) -> SavedPlan:
    return _own_plan(db, account, plan_id)


@app.put("/plans/{plan_id}", response_model=PlanOut)
def replace_plan(plan_id: uuid.UUID, body: PlanIn, account: Me, db: DB) -> SavedPlan:
    plan = _own_plan(db, account, plan_id)
    plan.name = body.name.strip()
    plan.data = body.data
    db.commit()
    return plan


@app.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(plan_id: uuid.UUID, account: Me, db: DB) -> Response:
    db.delete(_own_plan(db, account, plan_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- mentors and their students ----------


@app.get("/mentors", response_model=list[MentorOut])
def list_mentors(account: Me, db: DB) -> list[Account]:
    """Every mentor, by name, for a student choosing one (signed-in users only)."""
    stmt = select(Account).where(Account.role == "mentor").order_by(Account.name)
    return list(db.scalars(stmt))


@app.get("/me/mentor", response_model=MentorOut | None)
def my_mentor(account: Me, db: DB) -> Account | None:
    link = db.get(Mentorship, account.id)
    return db.get(Account, link.mentor_id) if link else None


@app.put("/me/mentor", response_model=MentorOut | None)
def choose_mentor(body: MentorChoice, account: Me, db: DB) -> Account | None:
    """A student picks their mentor (or none); the mentor can then read the student's plan."""
    if account.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students choose a mentor")
    mentor = db.get(Account, body.mentor_id) if body.mentor_id else None
    if body.mentor_id and (mentor is None or mentor.role != "mentor"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mentor not found")
    link = db.get(Mentorship, account.id)
    if mentor is None:
        if link:
            db.delete(link)
    elif link:
        link.mentor_id = mentor.id
    else:
        db.add(Mentorship(student_id=account.id, mentor_id=mentor.id))
    db.commit()
    return mentor


@app.get("/mentor/students", response_model=list[StudentOut])
def my_students(account: Me, db: DB) -> list[StudentOut]:
    """A mentor's students (those who chose them), each with their latest saved plan."""
    if account.role != "mentor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only mentors have students")
    rows = db.execute(
        select(Account, Mentorship.created_at)
        .join(Mentorship, Mentorship.student_id == Account.id)
        .where(Mentorship.mentor_id == account.id)
        .order_by(Account.name)
    ).all()
    students = []
    for student, linked_at in rows:
        plan = _latest_plan(db, student.id)
        students.append(
            StudentOut(
                id=student.id,
                name=student.name,
                student_id=student.student_id,
                email=student.email,
                linked_at=linked_at,
                plan=PlanOut.model_validate(plan, from_attributes=True) if plan else None,
                approvals=_approvals(db, student.id),
                review=_review(db, student.id),
                meeting=_meeting(db, student.id, "mentor"),
            )
        )
    return students


def _latest_plan(db: Session, student_id: uuid.UUID) -> SavedPlan | None:
    return db.scalars(
        select(SavedPlan)
        .where(SavedPlan.owner_id == student_id)
        .order_by(SavedPlan.updated_at.desc())
        .limit(1)
    ).first()


# ---------- exchange courses approved by the mentor ----------


def _approvals(db: Session, student_id: uuid.UUID) -> list[ApprovalOut]:
    stmt = select(ExchangeApproval).where(ExchangeApproval.student_id == student_id)
    return [ApprovalOut.model_validate(a, from_attributes=True) for a in db.scalars(stmt)]


@app.get("/me/exchange-approvals", response_model=list[ApprovalOut])
def my_approvals(account: Me, db: DB) -> list[ApprovalOut]:
    """What the student's mentor has approved of their exchange courses."""
    return _approvals(db, account.id)


@app.put("/mentor/students/{student_id}/exchange-approvals", response_model=list[ApprovalOut])
def approve_exchange(
    student_id: uuid.UUID, body: ApprovalIn, account: Me, db: DB
) -> list[ApprovalOut]:
    """Approve (or withdraw approval of) what one of a student's exchange courses counts as."""
    if account.role != "mentor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only mentors approve exchange courses")
    link = db.get(Mentorship, student_id)
    # 404 for someone else's student, as for plans, so ids cannot be probed.
    if link is None or link.mentor_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    approval = db.get(ExchangeApproval, (student_id, body.course_key))
    if not body.approved:
        if approval is not None:
            db.delete(approval)
    else:
        if approval is None:
            approval = ExchangeApproval(student_id=student_id, course_key=body.course_key)
            db.add(approval)
        approval.counts_as = body.counts_as
        approval.mentor_id = account.id
        approval.mentor_name = account.name
        approval.approved_at = datetime.now(UTC)
    db.commit()
    return _approvals(db, student_id)


# ---------- degree plans sent to the mentor ----------


def _review(db: Session, student_id: uuid.UUID) -> PlanReviewOut | None:
    review = db.get(PlanReview, student_id)
    return PlanReviewOut.model_validate(review, from_attributes=True) if review else None


@app.get("/me/plan-review", response_model=PlanReviewOut | None)
def my_review(account: Me, db: DB) -> PlanReviewOut | None:
    """The student's degree plan as last sent to their mentor, and the mentor's answer."""
    return _review(db, account.id)


@app.put("/me/plan-review", response_model=PlanReviewOut)
def submit_plan(body: PlanSubmitIn, account: Me, db: DB) -> PlanReviewOut:
    """Send the degree plan to the student's mentor; replaces any earlier review."""
    if account.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students send their plan")
    if db.get(Mentorship, account.id) is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Choose a mentor on your profile first")
    review = db.get(PlanReview, account.id)
    if review is None:
        review = PlanReview(student_id=account.id)
        db.add(review)
    review.status = "submitted"
    review.snapshot = body.snapshot
    review.comment = ""
    review.mentor_id = None
    review.mentor_name = None
    review.submitted_at = datetime.now(UTC)
    review.reviewed_at = None
    db.commit()
    return _review(db, account.id)


@app.delete("/me/plan-review", status_code=status.HTTP_204_NO_CONTENT)
def withdraw_plan(account: Me, db: DB) -> Response:
    """Take back a plan the mentor has not answered yet."""
    review = db.get(PlanReview, account.id)
    if review is not None and review.status == "submitted":
        db.delete(review)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- meetings called on a plan sent back or a form denied, and the emails (A65) ----------


def _send(tasks: BackgroundTasks, message: mail.Mail) -> None:
    """After the answer is saved: a slow or failing mail server never holds it up."""
    tasks.add_task(app.state.mailer.send, message)


def _call_meeting(
    db: Session, student_id: uuid.UUID, host: Account, about: str, m: MeetingIn
) -> Meeting:
    # A new meeting from the same kind of host replaces one the student has not confirmed yet.
    stale = select(Meeting).where(
        Meeting.student_id == student_id,
        Meeting.host_role == host.role,
        Meeting.status == "proposed",
    )
    for old in db.scalars(stale):
        db.delete(old)
    meeting = Meeting(
        student_id=student_id,
        host_id=host.id,
        host_name=host.name,
        host_role=host.role,
        about=about,
        starts_at=m.starts_at,
        place=m.place.strip(),
        note=m.note.strip(),
    )
    db.add(meeting)
    return meeting


def _meeting(db: Session, student_id: uuid.UUID, role: str) -> MeetingOut | None:
    stmt = (
        select(Meeting)
        .where(Meeting.student_id == student_id, Meeting.host_role == role)
        .order_by(Meeting.created_at.desc())
        .limit(1)
    )
    found = db.scalars(stmt).first()
    return MeetingOut.model_validate(found, from_attributes=True) if found else None


def _needs_meeting(m: MeetingIn | None) -> MeetingIn:
    if m is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Set a time and place to meet the student"
        )
    return m


@app.get("/me/meetings", response_model=list[MeetingOut])
def my_meetings(account: Me, db: DB) -> list[MeetingOut]:
    """The student's latest meeting with their mentor and with their advisor, if any."""
    found = [_meeting(db, account.id, role) for role in ("advisor", "mentor")]
    return [m for m in found if m is not None]


@app.post("/me/meetings/{meeting_id}/confirm", response_model=MeetingOut)
def confirm_meeting(
    meeting_id: uuid.UUID, account: Me, db: DB, tasks: BackgroundTasks
) -> MeetingOut:
    """The student says they will come; the host is told by email."""
    meeting = db.get(Meeting, meeting_id)
    if meeting is None or meeting.student_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Meeting not found")
    if meeting.status != "confirmed":
        meeting.status = "confirmed"
        meeting.confirmed_at = datetime.now(UTC)
        db.commit()
        host = db.get(Account, meeting.host_id) if meeting.host_id else None
        if host is not None:
            _send(
                tasks,
                mail.meeting_confirmed(
                    host.email, host.role, account.name, meeting.starts_at, meeting.place
                ),
            )
    return MeetingOut.model_validate(meeting, from_attributes=True)


@app.put("/mentor/students/{student_id}/plan-review", response_model=PlanReviewOut)
def review_plan(
    student_id: uuid.UUID, body: PlanDecisionIn, account: Me, db: DB, tasks: BackgroundTasks
) -> PlanReviewOut:
    """Approve a student's sent plan, or send it back with a comment and a meeting (A65). The
    student is told by email."""
    if account.role != "mentor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only mentors review plans")
    link = db.get(Mentorship, student_id)
    if link is None or link.mentor_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    review = db.get(PlanReview, student_id)
    if review is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The student has not sent a plan")
    meeting = _needs_meeting(body.meeting) if body.decision == "return" else None
    review.status = "approved" if body.decision == "approve" else "returned"
    review.comment = body.comment.strip()
    review.mentor_id = account.id
    review.mentor_name = account.name
    review.reviewed_at = datetime.now(UTC)
    if meeting is not None:
        _call_meeting(db, student_id, account, "plan", meeting)
    db.commit()
    student = db.get(Account, student_id)
    if meeting is None:
        _send(tasks, mail.plan_approved(student.email, student.name, account.name))
    else:
        _send(
            tasks,
            mail.plan_returned(
                student.email, student.name, account.name, review.comment, meeting.model_dump()
            ),
        )
    return _review(db, student_id)


# ---------- advisors: their students (chosen by the students) and semester clearances ----------


def _clearances(db: Session, student_id: uuid.UUID) -> list[ClearanceOut]:
    stmt = select(Clearance).where(Clearance.student_id == student_id)
    rows = sorted(
        db.scalars(stmt), key=lambda c: (c.year, {"spring": 0, "summer": 1, "fall": 2}[c.term])
    )
    return [ClearanceOut.model_validate(c, from_attributes=True) for c in rows]


def _advisee_out(db: Session, student: Account) -> AdviseeOut:
    link = db.get(Mentorship, student.id)
    mentor = db.get(Account, link.mentor_id) if link else None
    plan = _latest_plan(db, student.id)
    return AdviseeOut(
        id=student.id,
        name=student.name,
        email=student.email,
        student_id=student.student_id,
        mentor_name=mentor.name if mentor else None,
        plan=PlanOut.model_validate(plan, from_attributes=True) if plan else None,
        review=_review(db, student.id),
        clearances=_clearances(db, student.id),
        meeting=_meeting(db, student.id, "advisor"),
    )


def _advisor(account: Account) -> None:
    if account.role != "advisor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only advisors have advisees")


def _my_advisee(db: Session, account: Account, student_id: uuid.UUID) -> Account:
    _advisor(account)
    link = db.get(Advising, student_id)
    # 404 for someone else's student, as for plans, so ids cannot be probed.
    if link is None or link.advisor_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    return db.get(Account, student_id)


@app.get("/advisors", response_model=list[AdvisorOut])
def list_advisors(account: Me, db: DB) -> list[Account]:
    """Every advisor, for a student choosing the one AUI assigned them (signed-in users only)."""
    stmt = select(Account).where(Account.role == "advisor").order_by(Account.name)
    return list(db.scalars(stmt))


@app.get("/me/advisor", response_model=AdvisorOut | None)
def my_advisor(account: Me, db: DB) -> Account | None:
    link = db.get(Advising, account.id)
    return db.get(Account, link.advisor_id) if link else None


@app.put("/me/advisor", response_model=AdvisorOut | None)
def choose_advisor(body: AdvisorChoice, account: Me, db: DB) -> Account | None:
    """A student names the advisor AUI assigned them (or none); that advisor then sees them."""
    if account.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students choose an advisor")
    advisor = db.get(Account, body.advisor_id) if body.advisor_id else None
    if body.advisor_id and (advisor is None or advisor.role != "advisor"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Advisor not found")
    link = db.get(Advising, account.id)
    if advisor is None:
        if link:
            db.delete(link)
    elif link:
        link.advisor_id = advisor.id
    else:
        db.add(Advising(student_id=account.id, advisor_id=advisor.id))
    db.commit()
    return advisor


@app.get("/me/clearances", response_model=list[ClearanceOut])
def my_clearances(account: Me, db: DB) -> list[ClearanceOut]:
    """The semesters the student's advisor has cleared them to register for."""
    return _clearances(db, account.id)


@app.get("/advisor/students", response_model=list[AdviseeOut])
def advisees(account: Me, db: DB) -> list[AdviseeOut]:
    """An advisor's assigned students, each with their plan, review and clearances."""
    _advisor(account)
    stmt = (
        select(Account)
        .join(Advising, Advising.student_id == Account.id)
        .where(Advising.advisor_id == account.id)
        .order_by(Account.name)
    )
    return [_advisee_out(db, s) for s in db.scalars(stmt)]


@app.delete("/advisor/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_advisee(student_id: uuid.UUID, account: Me, db: DB) -> Response:
    _my_advisee(db, account, student_id)
    db.delete(db.get(Advising, student_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.put("/advisor/students/{student_id}/clearance", response_model=list[ClearanceOut])
def clear_semester(
    student_id: uuid.UUID, body: ClearanceIn, account: Me, db: DB, tasks: BackgroundTasks
) -> list[ClearanceOut]:
    """Answer a student's pre-registration form for one semester: approve it (the mentor approves
    the plan first) or deny it with the reason, or withdraw the answer. An approval records the
    form with a verification code and Lumen's signature (A63). That the plan has not changed
    since the mentor saw it is checked by the dashboard, which can read the plan. Denying calls
    a meeting; the student is told by email of an approval or a denial (A65).
    """
    student = _my_advisee(db, account, student_id)
    clearance = db.get(Clearance, (student_id, body.term, body.year))
    if not body.cleared:
        if clearance is not None:
            db.delete(clearance)
        db.commit()
        return _clearances(db, student_id)

    review = db.get(PlanReview, student_id)
    if body.decision == "deny":
        if not body.comment.strip():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Say why the form is denied")
        _needs_meeting(body.meeting)
    elif review is None or review.status != "approved":
        raise HTTPException(
            status.HTTP_409_CONFLICT, "The student's mentor has not approved the plan yet"
        )
    if clearance is None:
        clearance = Clearance(student_id=student_id, term=body.term, year=body.year)
        db.add(clearance)
    now = datetime.now(UTC)
    clearance.courses = body.courses
    clearance.alternates = body.alternates
    clearance.advisor_id = account.id
    clearance.advisor_name = account.name
    clearance.cleared_at = now
    clearance.status = "cleared" if body.decision == "approve" else "denied"
    clearance.comment = body.comment.strip() if body.decision == "deny" else ""
    clearance.code = clearance.payload = clearance.signature = None
    if body.decision == "approve":
        code = forms.new_code()
        while db.scalars(select(Clearance).where(Clearance.code == code)).first():
            code = forms.new_code()
        payload = {
            "v": 1,
            "form": "AUI pre-registration form",
            "code": code,
            "student": {"name": student.name, "student_id": student.student_id},
            "school": body.form.school,
            "program": body.form.program,
            "degree": body.form.degree,
            "term": body.term,
            "year": body.year,
            "courses": body.courses,
            "alternates": body.alternates,
            "mentor": {
                "name": review.mentor_name,
                "approved_at": review.reviewed_at.isoformat() if review.reviewed_at else None,
            },
            "advisor": {"name": account.name, "cleared_at": now.isoformat()},
        }
        clearance.code, clearance.payload = code, payload
        clearance.signature = forms.sign(payload)
    else:
        _call_meeting(db, student_id, account, "form", body.meeting)
    db.commit()
    semester = f"{body.term.capitalize()} {body.year}"
    if body.decision == "approve":
        _send(
            tasks,
            mail.form_approved(student.email, student.name, account.name, semester, clearance.code),
        )
    else:
        _send(
            tasks,
            mail.form_denied(
                student.email,
                student.name,
                account.name,
                semester,
                clearance.comment,
                body.meeting.model_dump(),
            ),
        )
    return _clearances(db, student_id)


# ---------- verifying a pre-registration form (public: the code is the key) ----------


def _form(db: Session, code: str) -> Clearance | None:
    stmt = select(Clearance).where(Clearance.code == code.strip().upper())
    found = db.scalars(stmt).first()
    return found if found is not None and found.status == "cleared" else None


@app.get("/forms/{code}", response_model=FormOut)
def get_form(code: str, db: DB, request: Request) -> FormOut:
    """The approved form Lumen holds for a verification code (no sign-in: the registrar checks)."""
    limits.FORM_RATE.hit(limits.client_key(request))
    form = _form(db, code)
    if form is None or form.payload is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No approved form has this code")
    return FormOut(
        code=form.code,
        payload=form.payload,
        signature_valid=forms.is_authentic(form.payload, form.signature or ""),
    )


@app.post("/forms/verify", response_model=FormCheckOut)
def verify_form(body: FormCheckIn, db: DB, request: Request) -> FormCheckOut:
    """Check the payload and signature read from a form's PDF: signed by Lumen and unedited, and
    still the form Lumen holds for its code (a withdrawn or replaced approval no longer matches)."""
    limits.FORM_RATE.hit(limits.client_key(request))
    authentic = forms.is_authentic(body.payload, body.signature)
    record = _form(db, str(body.payload.get("code", "")))
    matches = (
        authentic
        and record is not None
        and record.payload is not None
        and forms.canonical(record.payload) == forms.canonical(body.payload)
    )
    return FormCheckOut(
        authentic=authentic, matches_record=matches, record=record.payload if record else None
    )


# ---------- concerns shared with the mentor ----------


def _concern_out(db: Session, concern: Concern) -> ConcernOut:
    student, mentor = db.get(Account, concern.student_id), db.get(Account, concern.mentor_id)
    return ConcernOut(
        id=concern.id,
        student_id=concern.student_id,
        student_name=student.name if student else "",
        mentor_name=mentor.name if mentor else "",
        note=concern.note,
        messages=concern.messages,
        created_at=concern.created_at,
        resolved_at=concern.resolved_at,
    )


@app.post("/concerns", response_model=ConcernOut, status_code=status.HTTP_201_CREATED)
def share_concern(body: ConcernIn, account: Me, db: DB) -> ConcernOut:
    """A student shares an advisor conversation with their current mentor."""
    if account.role != "student":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only students share concerns")
    link = db.get(Mentorship, account.id)
    if link is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Choose your mentor on your profile first")
    concern = Concern(
        student_id=account.id,
        mentor_id=link.mentor_id,
        note=body.note.strip(),
        messages=[m.model_dump() for m in body.messages],
    )
    db.add(concern)
    db.commit()
    return _concern_out(db, concern)


@app.get("/concerns", response_model=list[ConcernOut])
def my_concerns(account: Me, db: DB) -> list[ConcernOut]:
    """What this student has shared, newest first."""
    stmt = (
        select(Concern).where(Concern.student_id == account.id).order_by(Concern.created_at.desc())
    )
    return [_concern_out(db, c) for c in db.scalars(stmt)]


@app.get("/mentor/concerns", response_model=list[ConcernOut])
def mentor_concerns(account: Me, db: DB) -> list[ConcernOut]:
    """Concerns shared with this mentor: open ones first, newest first."""
    if account.role != "mentor":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only mentors receive concerns")
    stmt = select(Concern).where(Concern.mentor_id == account.id)
    concerns = sorted(
        db.scalars(stmt), key=lambda c: (c.resolved_at is not None, -c.created_at.timestamp())
    )
    return [_concern_out(db, c) for c in concerns]


@app.patch("/mentor/concerns/{concern_id}", response_model=ConcernOut)
def resolve_concern(concern_id: uuid.UUID, body: ConcernPatch, account: Me, db: DB) -> ConcernOut:
    concern = db.get(Concern, concern_id)
    # 404 for someone else's, as for plans, so ids cannot be probed.
    if concern is None or concern.mentor_id != account.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Concern not found")
    concern.resolved_at = datetime.now(UTC) if body.resolved else None
    db.commit()
    return _concern_out(db, concern)
