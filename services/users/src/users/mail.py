"""The emails Lumen sends when a mentor or advisor answers a student, and when a student confirms
a meeting (A65). Plain text, short, each with a link back to Lumen.

A `Mailer` sends them: over SMTP when MAIL_SMTP_HOST is set (Docker points it at Mailpit, a local
test inbox), else they are only logged. Sending happens after the answer is saved, so a mail
server that is down never loses an answer; the failure is logged.
"""

from __future__ import annotations

import logging
import smtplib
from dataclasses import dataclass
from datetime import datetime
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from typing import Protocol

from users import config

log = logging.getLogger("users.mail")


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    text: str


class Mailer(Protocol):
    def send(self, mail: Mail) -> None: ...


class SmtpMailer:
    def __init__(self, settings: dict | None):
        self.settings = settings

    def send(self, mail: Mail) -> None:
        s = self.settings
        if s is None:
            log.info("Email not sent (no MAIL_SMTP_HOST) to %s: %s", mail.to, mail.subject)
            return
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = s["sender"], mail.to, mail.subject
        # Real mail servers expect both; without them messages tend to land in spam.
        msg["Date"] = formatdate(localtime=True)
        msg["Message-ID"] = make_msgid(domain="lumen.local")
        msg.set_content(mail.text)
        try:
            with smtplib.SMTP(s["host"], s["port"], timeout=10) as smtp:
                if s["starttls"]:
                    smtp.starttls()
                if s["user"]:
                    smtp.login(s["user"], s["password"] or "")
                smtp.send_message(msg)
        except (OSError, smtplib.SMTPException) as e:
            log.warning("Email to %s failed (%s): %s", mail.to, mail.subject, e)


def when(starts_at: str) -> str:
    """'2026-10-27T10:00' as 'Tuesday 27 October 2026 at 10:00'."""
    t = datetime.fromisoformat(starts_at)
    return f"{t:%A} {t.day} {t:%B %Y} at {t:%H:%M}"


def _first(name: str) -> str:
    return name.split()[0] if name.strip() else name


def _meeting_lines(starts_at: str, place: str, note: str) -> str:
    lines = f"When: {when(starts_at)}\nWhere: {place}"
    return lines + (f"\nNote: {note}" if note else "")


FOOTER = "\n\nLumen, the degree planner of AUI's Center for Learning Excellence."


def email_code(to: str, name: str, code: str, minutes: int) -> Mail:
    return Mail(
        to,
        f"Your Lumen verification code is {code}",
        f"Hello {_first(name)},\n\nYour Lumen verification code is {code}\n\nType it on the page "
        f"Lumen shows you ({config.web_url()}/confirm-email). It works for {minutes} minutes.\n\n"
        "If you did not create a Lumen account, you can ignore this email." + FOOTER,
    )


def plan_approved(to: str, student: str, mentor: str) -> Mail:
    return Mail(
        to,
        "Your mentor approved your degree plan",
        f"Hello {_first(student)},\n\n{mentor} approved the degree plan you sent. Next, your AUI "
        "advisor reviews your pre-registration form for the coming semester.\n\n"
        f"Your plan: {config.web_url()}/planner" + FOOTER,
    )


def plan_returned(to: str, student: str, mentor: str, comment: str, meeting: dict) -> Mail:
    return Mail(
        to,
        f"Your mentor sent your plan back: please meet them, {when(meeting['starts_at'])}",
        f"Hello {_first(student)},\n\n{mentor} sent your degree plan back"
        + (f":\n\n“{comment}”" if comment else ".")
        + "\n\nThey would like to meet with you:\n\n"
        + _meeting_lines(meeting["starts_at"], meeting["place"], meeting["note"])
        + f"\n\nPlease confirm you will come: {config.web_url()}/planner"
        + FOOTER,
    )


def form_approved(to: str, student: str, advisor: str, semester: str, code: str) -> Mail:
    return Mail(
        to,
        f"Your {semester} pre-registration form is approved",
        f"Hello {_first(student)},\n\n{advisor} approved your pre-registration form for "
        f"{semester}. You are cleared to register for that semester.\n\nVerification code: {code}"
        f"\nAnyone can check the form at {config.web_url()}/verify?code={code}\n\n"
        f"Download the signed form from your planner: {config.web_url()}/planner" + FOOTER,
    )


def form_denied(
    to: str, student: str, advisor: str, semester: str, reason: str, meeting: dict
) -> Mail:
    return Mail(
        to,
        f"Your {semester} form needs changes: meet your advisor, {when(meeting['starts_at'])}",
        f"Hello {_first(student)},\n\n{advisor} did not approve your pre-registration form for "
        f"{semester}:\n\n“{reason}”\n\nThey would like to meet with you:\n\n"
        + _meeting_lines(meeting["starts_at"], meeting["place"], meeting["note"])
        + f"\n\nPlease confirm you will come: {config.web_url()}/planner"
        + FOOTER,
    )


def meeting_confirmed(to: str, host: str, student: str, starts_at: str, place: str) -> Mail:
    path = "/advising" if host == "advisor" else "/mentor"
    return Mail(
        to,
        f"{student} confirmed your meeting ({when(starts_at)})",
        f"{student} confirmed they will come to the meeting on {when(starts_at)}, {place}.\n\n"
        f"Your dashboard: {config.web_url()}{path}" + FOOTER,
    )
