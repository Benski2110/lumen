"""Sending a plan back or denying a form calls a meeting the student confirms; the student is
emailed every answer, and the host the confirmation (A65)."""

from test_advising import advisor, approved, choose
from test_api import auth
from test_exchange import student_id_of
from test_forms import FORM
from test_plan_review import PLAN

from users import mail

MEETING = {
    "starts_at": "2026-10-27T10:00",
    "place": "Building 8, office 204",
    "note": "Bring your plan.",
}


def advisor_setup(client):
    _, student = approved(client)
    adv = advisor(client)
    return student, adv, f"/advisor/students/{choose(client, student, adv)}/clearance"


def test_denying_calls_a_meeting_and_emails_the_student(client, outbox):
    student, adv, url = advisor_setup(client)
    deny = {**FORM, "decision": "deny", "comment": "Take MTH 2301 first."}
    r = client.put(url, json=deny, headers=auth(adv))
    assert r.status_code == 422 and "time and place" in r.json()["detail"]
    assert client.put(url, json={**deny, "meeting": MEETING}, headers=auth(adv)).status_code == 200

    [m] = client.get("/me/meetings", headers=auth(student)).json()
    assert (m["host_name"], m["host_role"], m["about"], m["status"]) == (
        "Dr. Idrissi",
        "advisor",
        "form",
        "proposed",
    )
    assert (m["starts_at"], m["place"], m["note"]) == tuple(MEETING.values())
    assert client.get("/advisor/students", headers=auth(adv)).json()[0]["meeting"]["id"] == m["id"]

    [sent] = outbox.sent[-1:]
    assert sent.to == "sara@example.com"
    assert (
        sent.subject
        == "Your Fall 2026 form needs changes: meet your advisor, Tuesday 27 October 2026 at 10:00"
    )
    assert "Take MTH 2301 first." in sent.text and "Building 8, office 204" in sent.text
    assert "Bring your plan." in sent.text and "/planner" in sent.text


def test_approving_emails_the_verification_code(client, outbox):
    _, adv, url = advisor_setup(client)
    [c] = client.put(url, json=FORM, headers=auth(adv)).json()
    sent = outbox.sent[-1]
    assert sent.subject == "Your Fall 2026 pre-registration form is approved"
    assert c["code"] in sent.text and f"/verify?code={c['code']}" in sent.text


def test_withdrawing_an_answer_sends_nothing(client, outbox):
    _, adv, url = advisor_setup(client)
    client.put(url, json=FORM, headers=auth(adv))
    before = len(outbox.sent)
    client.put(url, json={**FORM, "cleared": False}, headers=auth(adv))
    assert len(outbox.sent) == before


def test_the_mentor_sends_back_with_a_meeting_and_approves_with_an_email(client, outbox):
    from test_concerns import linked

    mentor, student = linked(client)
    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    url = f"/mentor/students/{student_id_of(client, mentor)}/plan-review"
    back = {"decision": "return", "comment": "Move MTH 2301 earlier."}
    assert client.put(url, json=back, headers=auth(mentor)).status_code == 422
    client.put(url, json={**back, "meeting": MEETING}, headers=auth(mentor))
    [m] = client.get("/me/meetings", headers=auth(student)).json()
    assert (m["host_role"], m["about"]) == ("mentor", "plan")
    assert (
        client.get("/mentor/students", headers=auth(mentor)).json()[0]["meeting"]["id"] == m["id"]
    )
    assert outbox.sent[-1].subject.startswith("Your mentor sent your plan back: please meet them,")
    assert "Move MTH 2301 earlier." in outbox.sent[-1].text

    client.put("/me/plan-review", json={"snapshot": PLAN}, headers=auth(student))
    client.put(url, json={"decision": "approve"}, headers=auth(mentor))
    assert outbox.sent[-1].subject == "Your mentor approved your degree plan"


def test_the_student_confirms_and_the_host_is_told(client, outbox):
    student, adv, url = advisor_setup(client)
    deny = {**FORM, "decision": "deny", "comment": "Not yet.", "meeting": MEETING}
    client.put(url, json=deny, headers=auth(adv))
    [m] = client.get("/me/meetings", headers=auth(student)).json()

    # Only the student it is for can confirm it.
    other = client.post(
        "/auth/register",
        json={"email": "nour@example.com", "password": "correct horse", "name": "Nour"},
    ).json()["access_token"]
    assert client.post(f"/me/meetings/{m['id']}/confirm", headers=auth(other)).status_code == 404

    done = client.post(f"/me/meetings/{m['id']}/confirm", headers=auth(student)).json()
    assert done["status"] == "confirmed" and done["confirmed_at"]
    assert outbox.sent[-1].to == "dr.idrissi@example.com"
    assert (
        outbox.sent[-1].subject == "Sara confirmed your meeting (Tuesday 27 October 2026 at 10:00)"
    )
    advisee = client.get("/advisor/students", headers=auth(adv)).json()[0]
    assert advisee["meeting"]["status"] == "confirmed"


def test_a_new_meeting_replaces_an_unconfirmed_one(client):
    student, adv, url = advisor_setup(client)
    deny = {**FORM, "decision": "deny", "comment": "Not yet.", "meeting": MEETING}
    client.put(url, json=deny, headers=auth(adv))
    later = {**MEETING, "starts_at": "2026-10-28T14:30"}
    client.put(url, json={**deny, "meeting": later}, headers=auth(adv))
    [m] = client.get("/me/meetings", headers=auth(student)).json()
    assert m["starts_at"] == "2026-10-28T14:30"


def test_a_bad_time_or_an_empty_place_is_refused(client):
    _, adv, url = advisor_setup(client)
    deny = {**FORM, "decision": "deny", "comment": "Not yet."}
    for bad in ({**MEETING, "starts_at": "next Tuesday"}, {**MEETING, "place": ""}):
        assert client.put(url, json={**deny, "meeting": bad}, headers=auth(adv)).status_code == 422


def test_without_a_mail_server_emails_are_only_logged(caplog):
    caplog.set_level("INFO")
    mail.SmtpMailer(None).send(mail.Mail("a@example.com", "Hi", "Text"))
    assert "Email not sent" in caplog.text


def test_dates_read_as_people_write_them():
    assert mail.when("2026-11-02T09:05") == "Monday 2 November 2026 at 09:05"
