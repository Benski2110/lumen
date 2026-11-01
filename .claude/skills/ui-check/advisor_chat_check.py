"""Advisor page: a student talks about a worry, shares it, and the mentor resolves it.

Usage: advisor_chat_check.py OUT_DIR
Needs the full stack, with LLM_API_KEY set for the hosted model (without it the reply says
the AI is unavailable, which the check accepts), and MENTOR_INVITE_CODE in the
environment or in the project's .env. Leaves check*@example.com accounts behind; see SKILL.md.
"""

import json
import os
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright
from session import skip_setup  # noqa: E402

out = sys.argv[1]
ROOT = Path(__file__).resolve().parents[3]
code = os.environ.get("MENTOR_INVITE_CODE") or next(
    line.split("=", 1)[1].strip()
    for line in (ROOT / ".env").read_text().splitlines()
    if line.startswith("MENTOR_INVITE_CODE=")
)
stamp = int(time.time())
PASSWORD = "longenough1"
mentor_email, student_email = f"check-mentor{stamp}@example.com", f"check-student{stamp}@example.com"
errors = []


def step(name):
    print(f"ok  {name}")


def api(path, body=None, token=None, method=None):
    req = urllib.request.Request(
        f"http://localhost:8002{path}",
        json.dumps(body).encode() if body is not None else None,
        {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})},
        method=method,
    )
    return json.load(urllib.request.urlopen(req))


# Accounts and a real plan through the API; the conversation goes through the page.
mentor = api("/auth/register", {"email": mentor_email, "password": PASSWORD, "name": "Check Mentor",
                                "role": "mentor", "invite_code": code})
student = api("/auth/register", {"email": student_email, "password": PASSWORD, "name": "Check Student"})
skip_setup(mentor["access_token"])
skip_setup(student["access_token"])
seeds = json.loads((ROOT / "loadtests/results/seed_plans.json").read_text())
plan = next(p for p in seeds if p["program"] == "BSCSC" and p.get("specialization") == "CSYS")
plan = {**plan, "terms": plan["terms"][:4]}
saved = {"plan": plan, "start": {"term": "fall", "year": 2026}, "allowSummer": True}
api("/plans", {"name": "My plan", "data": saved}, student["access_token"])
api("/me/mentor", {"mentor_id": mentor["user"]["id"]}, student["access_token"], "PUT")
step("mentor, student with a four-semester plan, linked")


def sign_in(pg, email):
    pg.goto("http://localhost:3000/login?next=%2Fplanner")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/planner")


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    st = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    st.on("pageerror", lambda e: errors.append(str(e)))
    sign_in(st, student_email)
    st.get_by_label("Open menu").click()
    st.locator("#site-menu").get_by_role("link", name="Ask Lumen", exact=True).click()
    st.wait_for_url("**/advisor")
    st.get_by_text("Specialization: Computer Systems").wait_for(timeout=20000)  # the plan card
    step("menu opens the Advisor page, which uses the student's plan")

    st.get_by_label("Your message").fill("I'm scared I'll fail CSC2302. What happens to my graduation?")
    st.get_by_role("button", name="Send").click()
    answer = st.get_by_label("Lumen's answer").first
    answer.wait_for(timeout=180000)
    text = answer.inner_text()
    assert "Checked by Lumen" in text and "CSC2305" in text, text
    step("answer arrives with the checked fact (CSC2305 would move)")
    st.screenshot(path=f"{out}/advisor_chat.png", full_page=True)

    st.get_by_role("button", name="Share with my mentor").click()
    st.get_by_label("Anything to add for your mentor? (optional)").fill("Can we meet this week?")
    st.get_by_role("button", name="Share", exact=True).click()
    st.get_by_text("Shared with Check Mentor").wait_for()
    step("shared with the mentor")

    mt = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    mt.on("pageerror", lambda e: errors.append(str(e)))
    sign_in(mt, mentor_email)
    mt.goto("http://localhost:3000/mentor")
    card = mt.locator("ul[aria-label='Open concerns'] > li").first
    card.wait_for(timeout=20000)
    assert "Can we meet this week?" in card.inner_text()
    card.get_by_role("button", name="Read conversation").click()
    card.get_by_text("CSC2302").first.wait_for()
    mt.screenshot(path=f"{out}/mentor_concerns.png", full_page=True)
    card.get_by_role("button", name="Mark resolved").click()
    mt.get_by_text("Nothing open").wait_for()
    step("mentor reads the conversation and marks it resolved")
    b.close()

print("page errors:", errors or "none")
