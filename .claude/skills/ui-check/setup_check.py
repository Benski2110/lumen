"""The setup page a new student or mentor fills in before anything else.

Usage: setup_check.py OUT_DIR INVENTED_TRANSCRIPT.pdf
Needs the audit and users services and the web app on :3000. Make the PDF with make_transcript.py
(invented data only). Leaves check*@example.com accounts behind, see SKILL.md.
Checks: a new account is sent to /setup from the planner and from Home; "Start planning" stays off
until the ID, bac, the three cards and the transcript are done; importing fills the plan; finishing
lands on the planner with the plan saved and the account marked as set up; "first semester, no
transcript" also finishes; a finished account opening /setup goes to the planner.
"""

import json
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from session import USERS, WEB  # noqa: E402

out, pdf = sys.argv[1], sys.argv[2]
errors = []


def step(name):
    print(f"ok  {name}")


def call(path, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(f"{USERS}{path}", data, headers, method=method)
    return json.load(urllib.request.urlopen(req))


def new_student(pg, tag):
    token = call("/auth/register", {"email": f"check-setup-{tag}{time.time_ns()}@example.com",
                                    "password": "longenough1", "name": "Check Setup"})["access_token"]
    pg.goto(f"{WEB}/")
    pg.evaluate("localStorage.clear()")
    pg.evaluate("t => localStorage.setItem('lumen.token.v1', t)", token)
    return token


def fill_settings(pg):
    pg.get_by_label("Student ID").fill("112233")
    pg.get_by_text("Moroccan bac", exact=True).click()
    pg.wait_for_selector("text=Saved.")
    spec = pg.locator("select[aria-label='Specialization']")
    spec.select_option(index=1)
    minor = pg.locator("select[aria-label='Minor']")
    if minor.count():
        minor.select_option(index=1)
    pg.get_by_text("None of these apply").click()


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1400, "height": 1000})
    pg.on("pageerror", lambda e: errors.append(str(e)))
    start = pg.get_by_role("button", name="Start planning")

    # 1. Import path.
    token = new_student(pg, "import")
    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_url("**/setup")
    step("new account opening the planner is sent to /setup")
    pg.goto(f"{WEB}/?intro=0")
    pg.wait_for_url("**/setup")
    step("and from Home")
    pg.wait_for_selector("select[aria-label='Specialization']")
    assert start.is_disabled()
    assert "Still needed" in pg.locator("main", has_text="A few things").inner_text()
    pg.screenshot(path=f"{out}/setup_empty.png", full_page=True)
    step("Start planning is off on an empty page")

    fill_settings(pg)
    assert start.is_disabled(), "transcript not done yet"
    assert "your transcript" in pg.locator("main", has_text="A few things").inner_text()
    step("still off with everything but the transcript")

    pg.get_by_label("Transcript PDF").set_input_files(pdf)
    dialog = pg.locator("dialog[open]")
    dialog.wait_for(timeout=30000)
    dialog.get_by_role("button", name="Add to plan").click()
    dialog.wait_for(state="detached", timeout=60000)
    pg.wait_for_selector("text=Imported 4 courses")
    assert not start.is_disabled()
    pg.screenshot(path=f"{out}/setup_filled.png", full_page=True)
    step("transcript imported; Start planning is on")

    start.click()
    pg.wait_for_url("**/planner", timeout=15000)
    pg.locator("text=CSC1401").first.wait_for(timeout=15000)
    me = call("/me", token=token)
    assert me["setup_done"] is True and me["student_id"] == "112233", me
    plans = call("/plans", token=token)
    data = call(f"/plans/{plans[0]['id']}", token=token)["data"]
    assert data["plan"]["specialization"] and len(data["plan"]["completed"]) == 4, data["plan"]
    assert data["start"] == {"term": "fall", "year": 2025}, data["start"]
    pg.screenshot(path=f"{out}/setup_planner.png")
    step("lands on the planner; ID, plan, courses and first semester saved")

    pg.goto(f"{WEB}/setup")
    pg.wait_for_url("**/planner")
    step("a finished account opening /setup goes to the planner")

    # Profile > Academic information: change the major afterwards.
    pg.goto(f"{WEB}/profile?intro=0")
    program = pg.locator("select[aria-label='Program']")
    program.wait_for()
    save = pg.get_by_role("button", name="Save academic information")
    assert save.is_disabled(), "nothing changed yet"
    before = data["plan"]["program"]
    assert before == "BSCSC", before
    program.select_option("BSEMS")  # a major with a "Thematic area" instead of a specialization
    pg.locator("select[aria-label='Thematic area']").select_option(index=1)
    minor = pg.locator("select[aria-label='Minor']")
    if minor.count():
        minor.select_option(index=1)
    assert not save.is_disabled(), "all three cards are filled"
    pg.screenshot(path=f"{out}/profile_academic.png", full_page=True)
    save.click()
    pg.wait_for_selector("text=Saved. The planner now uses it.")
    data = call(f"/plans/{plans[0]['id']}", token=token)["data"]
    assert data["plan"]["program"] != before and len(data["plan"]["completed"]) == 4, data["plan"]
    assert data["start"] == {"term": "fall", "year": 2025}, data["start"]
    step(f"Profile: major changed {before} -> {data['plan']['program']} and saved; completed courses kept")

    # 2. "I am a new student": the first semester's courses instead of a transcript.
    token = new_student(pg, "first")
    pg.goto(f"{WEB}/setup?intro=0")
    pg.wait_for_selector("select[aria-label='Specialization']")
    fill_settings(pg)
    pg.get_by_label("I am a new student").check()
    pg.get_by_label("Add a course").fill("CSC1401")
    pg.get_by_role("button", name="Add", exact=True).click()
    assert not start.is_disabled()
    start.click()
    pg.wait_for_url("**/planner", timeout=15000)
    assert call("/me", token=token)["setup_done"] is True
    data = call(f"/plans/{call('/plans', token=token)[0]['id']}", token=token)["data"]
    assert data["plan"]["terms"][0]["courses"] == ["CSC1401"], data["plan"]["terms"]
    step("a new student adds the first semester's courses and finishes")

    b.close()

if errors:
    print("page errors:", errors)
    sys.exit(1)
