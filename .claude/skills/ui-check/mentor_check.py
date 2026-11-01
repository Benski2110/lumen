"""Mentor flow: a student picks a mentor on Profile, the mentor sees the plan on /mentor.

Usage: MENTOR_INVITE_CODE=... mentor_check.py OUT_DIR
The users service must run with the same MENTOR_INVITE_CODE (mentor sign-up is closed
without one). Leaves check*@example.com accounts behind; see SKILL.md for the cleanup.
"""

import json
import os
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright
from session import finish_setup_ui, skip_setup  # noqa: E402

out = sys.argv[1]
code = os.environ["MENTOR_INVITE_CODE"]
stamp = int(time.time())
mentor_email, mentor_name = f"check-mentor{stamp}@example.com", f"Check Mentor {stamp}"
student_email = f"check-student{stamp}@example.com"
PASSWORD = "longenough1"
errors = []


def step(name):
    print(f"ok  {name}")


# The mentor account is made through the API (the sign-up form needs the same code).
body = json.dumps(
    {"email": mentor_email, "password": PASSWORD, "name": mentor_name, "role": "mentor", "invite_code": code}
).encode()
req = urllib.request.Request(
    "http://localhost:8002/auth/register", body, {"Content-Type": "application/json"}
)
skip_setup(json.load(urllib.request.urlopen(req))["access_token"])
step(f"mentor account {mentor_name}")

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")

    # Student: register, build a small plan (autosaved to the account), pick the mentor.
    st = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    st.on("pageerror", lambda e: errors.append(str(e)))
    st.goto("http://localhost:3000/planner")
    st.evaluate("localStorage.clear()")
    st.goto("http://localhost:3000/login?next=%2Fplanner")
    st.get_by_role("tab", name="Create account").click()
    st.get_by_label("Name").fill("Check Student")
    st.get_by_label("Email").fill(student_email)
    st.get_by_label("Password", exact=True).fill(PASSWORD)
    st.get_by_role("button", name="Create account").last.click()
    finish_setup_ui(st)
    st.get_by_role("button", name="Add semester").first.click()
    st.wait_for_timeout(1500)
    st.wait_for_selector("text=Saved to your account")
    step("student registered and saved a plan")

    st.goto("http://localhost:3000/mentor")
    st.wait_for_selector("text=This dashboard is for peer mentors")
    step("a student on /mentor is sent to choose a mentor")

    st.goto("http://localhost:3000/profile")
    picker = st.get_by_label("Choose your mentor")
    picker.wait_for()
    st.wait_for_function("document.querySelector('[aria-label=\"Choose your mentor\"]')?.options.length > 1")
    picker.select_option(label=mentor_name)
    st.wait_for_selector("text=Your mentor can now see your plan")
    st.screenshot(path=f"{out}/profile_mentor.png", full_page=True)
    st.reload()
    st.wait_for_function("document.querySelector('[aria-label=\"Choose your mentor\"]')?.options.length > 1")
    selected = st.evaluate(
        "(() => { const s = document.querySelector('[aria-label=\"Choose your mentor\"]'); return s.options[s.selectedIndex].text })()"
    )
    assert selected == mentor_name, selected
    step("student picked the mentor on Profile, and it persists")

    # Mentor: sign in, open the dashboard from the menu, see the student and the plan.
    mt = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    mt.on("pageerror", lambda e: errors.append(str(e)))
    mt.goto("http://localhost:3000/login?next=%2Fplanner")
    mt.get_by_label("Email").fill(mentor_email)
    mt.get_by_label("Password", exact=True).fill(PASSWORD)
    mt.get_by_role("button", name="Sign in").last.click()
    mt.wait_for_url("**/planner")
    mt.get_by_label("Open menu").click()
    mt.get_by_role("link", name="Mentor dashboard", exact=True).click()
    mt.wait_for_url("**/mentor")
    row = mt.locator("[aria-label='Students'] li").filter(has_text="Check Student")
    row.wait_for(timeout=20000)
    assert mt.locator("[aria-label='Students'] li").count() == 1
    row.get_by_text("Valid").wait_for(timeout=20000)
    step("mentor sees the student, checked as valid")
    row.get_by_role("button", name="View plan").click()
    # The plan opens beside the list (a side panel on narrow screens).
    plan = mt.get_by_role("region", name="Check Student's plan")
    plan.get_by_text("Fall").first.wait_for()
    assert "CSYS" in plan.inner_text()
    mt.screenshot(path=f"{out}/mentor_dashboard.png", full_page=True)
    step("View plan shows the semesters read-only")

    b.close()

print("page errors:", errors or "none")
