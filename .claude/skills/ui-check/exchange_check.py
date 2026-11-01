"""Exchange courses (A56): a student adds them on Profile, the mentor approves on /mentor.

Usage: MENTOR_INVITE_CODE=... exchange_check.py OUT_DIR
The users service must run with the same MENTOR_INVITE_CODE. Leaves check*@example.com
accounts behind; see SKILL.md for the cleanup.
"""

import json
import os
import re
import sys
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright
from session import skip_setup  # noqa: E402

out = sys.argv[1]
code = os.environ["MENTOR_INVITE_CODE"]
stamp = time.time_ns()
USERS, WEB = "http://localhost:8002", "http://localhost:3000"
PASSWORD = "longenough1"
mentor_email, mentor_name = f"check-mentor{stamp}@example.com", f"Check Mentor {stamp}"
errors = []


def step(name):
    print(f"ok  {name}")


def api(path, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{USERS}{path}", data, headers, method=method)
    return json.load(urllib.request.urlopen(req))


mentor = api("/auth/register", {"email": mentor_email, "password": PASSWORD, "name": mentor_name, "role": "mentor", "invite_code": code})
skip_setup(mentor["access_token"])
student = api("/auth/register", {"email": f"check-student{stamp}@example.com", "password": PASSWORD, "name": "Check Student"})
token = student["access_token"]
skip_setup(token)
mentor_id = [m for m in api("/mentors", token=token) if m["name"] == mentor_name][0]["id"]
api("/me/mentor", {"mentor_id": mentor_id}, token, "PUT")
saved = {
    "plan": {"program": "BSCSC", "specialization": "CSYS", "placements": [], "terms": [{"term": "fall", "year": 2026, "courses": ["CSC3374"]}]},
    "start": {"term": "fall", "year": 2023},
    "allowSummer": True,
}
api("/plans", {"name": "My plan", "data": saved}, token)
step("student with a plan and a mentor (API)")

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    st = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    st.on("pageerror", lambda e: errors.append(str(e)))
    st.goto(f"{WEB}/")
    st.evaluate("t => localStorage.setItem('lumen.token.v1', t)", token)
    st.goto(f"{WEB}/profile")
    card = st.locator("section[aria-labelledby='exchange-h']")

    def add(code_, title, counts, aui=None):
        card.get_by_role("button", name="Add an exchange course").click()
        form = card.get_by_role("form", name="Exchange course")
        form.get_by_label("Course code").fill(code_)
        form.get_by_label("Title").fill(title)
        form.get_by_label("Partner university").fill("Northwind University")
        form.get_by_label("Semester").select_option("spring")
        form.get_by_label("Year").fill("2025")
        form.get_by_label(re.compile("^Counts as")).select_option(counts)
        if aui:
            form.get_by_label("AUI course", exact=True).fill(aui)
        form.get_by_role("button", name="Add course").click()
        card.get_by_text(code_.replace(" ", "")).wait_for()

    add("ABC 1459", "Invented Fiction", "free")
    add("XYZ 2000", "Invented Systems", "course", "CSC 3374")
    expect(card.get_by_text("Pending mentor check")).to_have_count(2)
    assert "CSC3374" in card.inner_text()
    st.screenshot(path=f"{out}/exchange_profile_pending.png", full_page=True)
    step("student added two exchange courses by hand, both pending")

    mt = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    mt.on("pageerror", lambda e: errors.append(str(e)))
    mt.goto(f"{WEB}/login?next=%2Fplanner")
    mt.get_by_label("Email").fill(mentor_email)
    mt.get_by_label("Password", exact=True).fill(PASSWORD)
    mt.get_by_role("button", name="Sign in").last.click()
    mt.wait_for_url("**/planner")
    mt.goto(f"{WEB}/mentor")
    row = mt.locator("[aria-label='Students'] li").filter(has_text="Check Student")
    row.get_by_text("2 exchange courses to check").wait_for(timeout=20000)
    row.get_by_role("button", name="View plan").click()
    review = mt.get_by_role("region", name="Check Student's plan").locator("section[aria-label='Exchange courses']")
    review.get_by_role("button", name="Approve all").click()
    review.get_by_text("all approved").wait_for()
    mt.screenshot(path=f"{out}/exchange_mentor.png", full_page=True)
    step("mentor saw two to check and approved all")

    st.reload()
    expect(card.get_by_text(f"Approved by {mentor_name}", exact=False)).to_have_count(2)
    # Changing what a course counts as sends it back to the mentor.
    card.locator("li").filter(has_text="ABC1459").get_by_role("button", name="Change").click()
    card.get_by_role("form", name="Exchange course").get_by_label(re.compile("^Counts as")).select_option("minor")
    card.get_by_role("button", name="Save changes").click()
    # The row's own words, not the closing form's "Minor course" options (a race otherwise).
    expect(card.locator("li").filter(has_text="ABC1459")).to_contain_text("Counts as Minor course")
    expect(card.get_by_text("Pending mentor check")).to_have_count(1)
    st.screenshot(path=f"{out}/exchange_profile_changed.png", full_page=True)
    step("approved on Profile; a changed match is pending again")

    # The planner still opens and counts the courses.
    st.goto(f"{WEB}/planner")
    st.wait_for_selector("text=Saved to your account", timeout=20000)
    step("planner opens with the exchange courses")
    b.close()

print("page errors:", errors or "none")
