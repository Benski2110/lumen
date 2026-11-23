"""Advisor clearance: an advisor signs up with the advisor code; a student with a mentor-approved
plan chooses them on Profile; the advisor sees the student, clears the next semester, and the
student sees the clearance in the planner header.

Usage: MENTOR_INVITE_CODE=... ADVISOR_INVITE_CODE=... advising_check.py OUT_DIR
The users service must run with the same codes. The mentor, the student and a mentor-approved
complete plan are made through the APIs. Leaves check*@example.com accounts behind; see SKILL.md.
"""

import json
import os
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright
from session import launch, skip_setup  # noqa: E402

out = sys.argv[1]
mentor_code, advisor_code = os.environ["MENTOR_INVITE_CODE"], os.environ["ADVISOR_INVITE_CODE"]
stamp = int(time.time())
sid = str(stamp)[-8:]
PASSWORD = "longenough1"
USERS, AUDIT, WEB = "http://localhost:8002", "http://localhost:8001", "http://localhost:3000"
advisor_email, advisor_name = f"check-advisor{stamp}@example.com", f"Dr. Check {stamp}"
student_email = f"check-student{stamp}@example.com"
errors = []


def step(name):
    print(f"ok  {name}")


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


mentor = register(f"check-mentor{stamp}@example.com", f"Check Mentor {stamp}", "mentor", mentor_code)
student = register(student_email, "Check Student", "student")
token = student["access_token"]
call(f"{USERS}/me", {"name": "Check Student", "student_id": sid}, token, "PATCH")
call(f"{USERS}/me/mentor", {"mentor_id": mentor["user"]["id"]}, token, "PUT")
start = {"term": "fall", "year": 2025}
plan = {"program": "BSCSC", "catalog_year": "2025-2026", "specialization": "CSYS", "placements": ["FRN3210_ELIGIBLE"]}
plan = call(f"{AUDIT}/plan/generate", {"plan": plan, "options": {"start": start}}, token)["plan"]
# The first semester is taken, all B-: the advisor sees the GPA and the load it allows (A74).
ORDER = {"spring": 0, "summer": 1, "fall": 2}
done = min((t for t in plan["terms"] if t["courses"]), key=lambda t: (t["year"], ORDER[t["term"]]))
plan["terms"].remove(done)
plan["completed"] = [{"course": c, "grade": "B-", "term": done["term"], "year": done["year"]} for c in done["courses"]]
state = {"plan": plan, "start": start, "allowSummer": True}
saved = call(f"{USERS}/plans", {"name": "My plan", "data": state}, token)
call(f"{USERS}/me/plan-review", {"snapshot": state}, token, "PUT")
mid = call(f"{USERS}/mentor/students", token=mentor["access_token"])[0]["id"]
call(f"{USERS}/mentor/students/{mid}/plan-review", {"decision": "approve"}, mentor["access_token"], "PUT")
# The next semester as the app picks it (`nextSemester`): the earliest planned one after the semester under way.
today = time.localtime()
now = (today.tm_year, 2 if today.tm_mon >= 8 else 1 if today.tm_mon >= 6 else 0)
planned = sorted(((t["year"], ORDER[t["term"]]), t) for t in plan["terms"] if t["courses"])
first = next((t for key, t in planned if key > now), planned[0][1])
label = f"{first['term'].capitalize()} {first['year']}"
step(f"student {sid} with a mentor-approved plan; next semester {label}")


def page(b):
    pg = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    return pg


def sign_in(b, email):
    pg = page(b)
    pg.goto(f"{WEB}/login?next=%2Fplanner")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/planner")
    return pg


with sync_playwright() as p:
    b = launch(p)

    # The advisor signs up through the form, with the advisor code.
    ad = page(b)
    ad.goto(f"{WEB}/login")
    ad.get_by_role("tab", name="Create account").click()
    ad.get_by_label("Name").fill(advisor_name)
    ad.get_by_label("Email").fill(advisor_email)
    ad.get_by_label("Password", exact=True).fill(PASSWORD)
    ad.locator("form label", has_text="AUI advisor").click()
    ad.get_by_label("Advisor invite code").fill(advisor_code)
    ad.get_by_role("button", name="Create account").last.click()
    ad.wait_for_url(f"{WEB}/")  # signing in lands on Home, for advisors too
    quick = ad.get_by_label("Quick links")
    assert quick.get_by_role("link", name="Advisor dashboard").count() == 1
    assert quick.get_by_role("link", name="Planner").count() == 0
    assert ad.get_by_label("Open menu").count() == 0  # the slide-in menu is gone (2026-11-06)
    step("advisor signs up with the advisor code and lands on their Home, without the student tools")

    ad.goto(f"{WEB}/advising")
    assert ad.get_by_placeholder("Student ID or email").count() == 0
    ad.get_by_text("No students yet").wait_for()

    # The student chooses this advisor on Profile; the advisor then sees them.
    st = sign_in(b, student_email)
    st.goto(f"{WEB}/profile")
    picker = st.get_by_label("Choose your advisor")
    st.wait_for_function("document.querySelector('[aria-label=\"Choose your advisor\"]')?.options.length > 1")
    picker.select_option(label=advisor_name)
    st.wait_for_selector("text=Your advisor can now see your plan")
    step("student chooses the advisor on Profile")

    ad.reload()
    row = ad.locator("ul[aria-label='Ready to clear'] > li").filter(has_text="Check Student")
    row.wait_for(timeout=20000)
    row.get_by_text("Approved by the mentor").wait_for(timeout=20000)
    step("the advisor sees the student without adding them; they are under Ready to clear")

    ad.goto(f"{WEB}/")
    home = ad.get_by_label("Ready to clear")
    ad.get_by_text("1 student is ready for you to clear").wait_for(timeout=20000)
    assert home.get_by_role("link", name="Review form").count() == 1
    assert ad.get_by_role("link", name="Open the planner").count() == 0
    ad.screenshot(path=f"{out}/advising-home.png")
    # Home's Review form opens that student's form on the dashboard (it opened nobody once).
    home.get_by_role("link", name="Review form").click()
    ad.get_by_role("region", name="Check Student's form and plan").wait_for(timeout=20000)
    ad.goto(f"{WEB}/advising")
    row = ad.locator("ul[aria-label='Ready to clear'] > li").filter(has_text="Check Student")
    row.wait_for(timeout=20000)
    step("Home shows the advisor the students ready to clear, not the student landing page")

    ad.goto(f"{WEB}/profile")
    ad.locator("main").get_by_text("AUI advisor").first.wait_for()  # not the hidden account card
    ad.get_by_role("heading", name="Your students").wait_for()
    assert ad.get_by_role("heading", name="Saved plan").count() == 0
    assert ad.get_by_role("link", name="Open planner").count() == 0
    ad.screenshot(path=f"{out}/advising-profile.png", full_page=True)
    ad.goto(f"{WEB}/advising")
    step("the advisor's Profile shows their students, not a student's saved plan")

    row.get_by_role("button", name="Review form").click()
    # The form and plan open beside the list (a side panel on narrow screens).
    detail = ad.get_by_role("region", name="Check Student's form and plan")
    detail.get_by_text(f"{label} · next").wait_for()
    gpa = detail.get_by_role("region", name="GPA and course load")
    gpa.get_by_text("2.67").first.wait_for()
    gpa.get_by_text("Good standing").wait_for()
    gpa.get_by_text(f"{label}: up to 6 courses, 19 credits.").wait_for()
    ad.screenshot(path=f"{out}/advising-plan.png", full_page=True)
    step("Review form opens the pre-registration form and the whole plan, the next semester marked")

    detail.get_by_role("button", name="Approve form").click()
    ad.locator("ul[aria-label='Cleared'] > li").filter(has_text="Check Student").wait_for()
    ad.screenshot(path=f"{out}/advising.png", full_page=True)
    step(f"advisor approves the {label} form; the student moves to Cleared")

    st.goto(f"{WEB}/planner")
    st.get_by_label("Mentor approval").get_by_text(f"{advisor_name} approved your {label} form").wait_for(timeout=20000)
    st.screenshot(path=f"{out}/advising-student.png")
    step("student sees the approval in the planner header")
    st.goto(f"{WEB}/profile")
    st.get_by_label("Account: Check Student").click()
    st.locator("#account-menu").get_by_role("button", name="Sign out").click()
    st.wait_for_url(f"{WEB}/login")  # signing out goes to the sign-in page
    st.get_by_label("Account: Check Student").wait_for(state="detached")
    step("Sign out from the account button in the top bar")
    st.close()

    # A change to the cleared semester shows on the advisor's dashboard.
    first_term = next(t for t in plan["terms"] if t["term"] == first["term"] and t["year"] == first["year"])
    first_term["courses"].pop()
    call(f"{USERS}/plans/{saved['id']}", {"name": "My plan", "data": state}, token, "PUT")
    ad.reload()
    row = ad.locator("ul[aria-label='Not ready yet'] > li").filter(has_text="Check Student")
    row.get_by_text("Changed since you answered").wait_for(timeout=20000)
    row.get_by_text("Changed since the mentor saw it").wait_for()
    step("a change to the cleared semester shows as changed, and the mentor must approve again")

    b.close()

print("page errors:", errors or "none")
