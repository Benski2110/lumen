"""Pre-registration form (A63): the student adds an alternate and sends the plan; the mentor
approves (API); the advisor reviews the form, denies it with a reason (the student sees it),
then approves it and downloads the PDF; the verification page accepts the PDF, rejects an
edited copy, and no longer accepts the code once the approval is withdrawn.

Usage: MENTOR_INVITE_CODE=... ADVISOR_INVITE_CODE=... prereg_check.py OUT_DIR
The users service must run with the same codes. Leaves check*@example.com accounts behind;
see SKILL.md. Needs pypdf (uv run --with playwright --with pypdf).
"""

import base64
import datetime
import json
import os
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright
from session import launch, skip_setup  # noqa: E402
from pypdf import PdfReader, PdfWriter

out = sys.argv[1]
mentor_code, advisor_code = os.environ["MENTOR_INVITE_CODE"], os.environ["ADVISOR_INVITE_CODE"]
stamp = int(time.time())
PASSWORD = "longenough1"
USERS, AUDIT, WEB = "http://localhost:8002", "http://localhost:8001", "http://localhost:3000"
student_email, advisor_email = f"check-student{stamp}@example.com", f"check-advisor{stamp}@example.com"
errors = []


def step(name):
    print(f"ok  {name}")

def inbox(to):
    """The subjects Mailpit (the local test inbox, A65) holds for an address, newest first."""
    with urllib.request.urlopen("http://localhost:8025/api/v1/messages?limit=200", timeout=10) as r:
        found = json.loads(r.read())["messages"]
    return [m["Subject"] for m in found if any(t["Address"] == to for t in m["To"])]


def wait_mail(to, words, tries=20):
    for _ in range(tries):
        if any(words in s for s in inbox(to)):
            return
        time.sleep(0.5)
    raise AssertionError(f"no email to {to} with {words!r}: {inbox(to)}")


# A meeting a week from now, in the form's own format.
MEETING_AT = (datetime.date.today() + datetime.timedelta(days=7)).strftime("%Y-%m-%dT10:00")


def call(url, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data, headers, method=method or ("POST" if data else "GET"))
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or "null")


def register(email, name, role, code=None):
    body = {"email": email, "password": PASSWORD, "name": name, "role": role}
    account = call(f"{USERS}/auth/register", {**body, "invite_code": code} if code else body)
    skip_setup(account["access_token"])  # setup_check.py covers the setup page
    return account


mentor = register(f"check-mentor{stamp}@example.com", "Check Mentor", "mentor", mentor_code)
advisor = register(advisor_email, "Dr. Check", "advisor", advisor_code)
student = register(student_email, "Check Student", "student")
token = student["access_token"]
call(f"{USERS}/me", {"name": "Check Student", "student_id": "998877"}, token, "PATCH")
call(f"{USERS}/me/mentor", {"mentor_id": mentor["user"]["id"]}, token, "PUT")
call(f"{USERS}/me/advisor", {"advisor_id": advisor["user"]["id"]}, token, "PUT")
# The first semester must still be ahead: a semester under way is not the one to register for.
import datetime as _dt

start = {"term": "fall", "year": _dt.date.today().year + (0 if _dt.date.today().month < 6 else 1)}
plan = {"program": "BSCSC", "catalog_year": "2025-2026", "specialization": "CSYS", "placements": ["FRN3210_ELIGIBLE"]}
plan = call(f"{AUDIT}/plan/generate", {"plan": plan, "options": {"start": start}}, token)["plan"]
call(f"{USERS}/plans", {"name": "My plan", "data": {"plan": plan, "start": start, "allowSummer": True}}, token)
first = sorted((t for t in plan["terms"] if t["courses"]), key=lambda t: (t["year"], {"spring": 0, "summer": 1, "fall": 2}[t["term"]]))[0]
label = f"{first['term'].capitalize()} {first['year']}"
planned = {c for t in plan["terms"] for c in t["courses"]}
alternate = next(c for c in ["ART1301", "ART1302", "ART1303", "PHI2301", "HIS1301"] if c not in planned)
step(f"student 998877 with a complete plan, mentor and advisor; next semester {label}")


def page(b):
    pg = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    return pg


def sign_in(b, email, lands="/planner"):
    pg = page(b)
    pg.goto(f"{WEB}/login?next={lands.replace('/', '%2F')}")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url(f"**{lands}")
    return pg


def mentor_approves():
    sid = call(f"{USERS}/mentor/students", token=mentor["access_token"])[0]["id"]
    call(f"{USERS}/mentor/students/{sid}/plan-review", {"decision": "approve"}, mentor["access_token"], "PUT")


def form_row(ad):
    ad.goto(f"{WEB}/advising")
    row = ad.locator("li[id^='student-']").filter(has_text="Check Student")
    row.wait_for(timeout=20000)
    return row


with sync_playwright() as p:
    b = launch(p)

    st = sign_in(b, student_email)
    box = st.get_by_label(f"Alternate courses, {label}")
    box.get_by_label(f"Add an alternate course for {label}").fill(alternate)
    box.get_by_label(f"Add an alternate course for {label}").press("Enter")
    box.get_by_text(alternate).wait_for()
    st.wait_for_timeout(1500)  # autosave
    st.get_by_label("Mentor approval").get_by_role("button", name="Send to Check Mentor").click(timeout=20000)
    st.get_by_label("Mentor approval").get_by_text("waiting for approval").wait_for()
    step(f"student adds {alternate} as an alternate for {label} and sends the plan")
    mentor_approves()

    ad = sign_in(b, advisor_email, "/advising")
    row = form_row(ad)
    row.get_by_role("button", name="Review form").click()
    # The form opens beside the list, not inside the student's row.
    form = ad.get_by_label(f"Pre-registration form, {label}")
    for text in ["Check Student", "998877", alternate, "Check Mentor"]:
        form.get_by_text(text).first.wait_for()
    ad.screenshot(path=f"{out}/prereg-form.png", full_page=True)
    step("advisor reviews the form: student, ID, selected courses, the alternate, the mentor's approval")

    form.get_by_role("button", name="Deny…").click()
    form.get_by_label("Why is the form denied? The student sees this.").fill("Take MTH 2301 before CSC 3323.")
    form.get_by_label("When").fill(MEETING_AT)
    form.get_by_label("Where").fill("Building 8, office 204")
    form.get_by_role("button", name="Deny and call a meeting").click()
    form.get_by_text("Denied", exact=True).wait_for()
    form.get_by_text("Waiting for the student", exact=True).wait_for()  # the meeting's chip
    wait_mail(student_email, "form needs changes: meet your advisor")
    st.reload()
    st.get_by_label("Mentor approval").get_by_text("Take MTH 2301 before CSC 3323.").wait_for(timeout=20000)
    st.get_by_label("Meeting with your advisor").get_by_role("button", name="Confirm I’ll come").click()
    st.get_by_label("Meeting with your advisor").get_by_text("You confirmed").wait_for()
    wait_mail(advisor_email, "confirmed your meeting")
    step("advisor denies with a reason and a meeting; the student is emailed, sees it and confirms")

    form.get_by_role("button", name="Undo").click()
    form.get_by_role("button", name="Approve form").click()
    form.get_by_text("Approved", exact=True).wait_for()
    wait_mail(student_email, "pre-registration form is approved")
    with ad.expect_download() as dl:
        form.get_by_role("button", name="Download form").click()
    pdf = f"{out}/prereg-form.pdf"
    dl.value.save_as(pdf)
    keywords = PdfReader(pdf).metadata.get("/Keywords", "")
    mark, b64, signature = keywords.split()
    payload = json.loads(base64.b64decode(b64))
    code = payload["code"]
    assert mark == "lumen-form" and payload["alternates"] == [alternate] and payload["student"]["student_id"] == "998877"
    step(f"advisor approves; the PDF carries code {code} and the signed form in its metadata")

    st.reload()
    st.get_by_label("Mentor approval").get_by_text(f"approved your {label} form").wait_for(timeout=20000)
    step("the student sees the approval and can download the form too")

    vp = page(b)
    vp.goto(f"{WEB}/verify?code={code}")
    vp.get_by_text(f"Approved in Lumen · {code}").wait_for(timeout=20000)
    vp.get_by_label("Form PDF to check").set_input_files(pdf)
    vp.get_by_text("Authentic: signed by Lumen, unedited, and still approved.").wait_for(timeout=20000)
    vp.screenshot(path=f"{out}/prereg-verify.png", full_page=True)
    step("the public verification page (no sign-in) shows the record and accepts the PDF")

    forged = dict(payload, courses=payload["courses"] + ["CSC3374"])
    w = PdfWriter(clone_from=pdf)
    w.add_metadata({"/Keywords": f"lumen-form {base64.b64encode(json.dumps(forged).encode()).decode()} {signature}"})
    edited = f"{out}/prereg-form-edited.pdf"
    w.write(edited)
    vp.get_by_label("Form PDF to check").set_input_files(edited)
    vp.get_by_text("This PDF has been edited.").wait_for(timeout=20000)
    step("a copy with an added course is reported as edited")

    form.get_by_role("button", name="Withdraw approval").click()
    form.get_by_role("button", name="Approve form").wait_for()
    vp.goto(f"{WEB}/verify?code={code}")
    vp.get_by_text("No approved form has this code.").wait_for(timeout=20000)
    vp.get_by_label("Form PDF to check").set_input_files(pdf)
    vp.get_by_text("Signed by Lumen, but no longer valid.").wait_for(timeout=20000)
    step("after the approval is withdrawn, the code and the PDF no longer verify")
    b.close()

print("page errors:", errors or "none")
