"""Planner category bar: pick a category and its courses light up in every semester (planned and
already taken) while the rest fade; pick it again to clear.

Usage: category_check.py OUT_DIR
Needs the audit and users services and `make web-dev`. Uses an invented plan from the accuracy set
(some courses dated as taken, so the page has taken semesters). Leaves a check*@example.com account
behind; see SKILL.md.
"""

import json
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright
from session import skip_setup  # noqa: E402

out = sys.argv[1]
ROOT = Path(__file__).resolve().parents[3]
WEB, USERS = "http://localhost:3000", "http://localhost:8002"
errors = []


def step(name):
    print(f"ok  {name}")


def api(path, body, token=None):
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
    return json.load(urllib.request.urlopen(urllib.request.Request(USERS + path, json.dumps(body).encode(), headers)))


plan = json.loads((ROOT / "services/recommendations/eval/plans.json").read_text())["cs_freshman_new"]
for i, c in enumerate(plan["completed"]):  # dated, so they show as taken semesters
    c["term"], c["year"] = ("fall", 2025) if i < 7 else ("spring", 2026)
token = api("/auth/register", {"email": f"check-category{time.time_ns()}@example.com",
                               "password": "longenough1", "name": "Check Category"})["access_token"]
skip_setup(token)
api("/plans", {"name": "My plan", "data": {"plan": plan, "start": {"term": "fall", "year": 2026},
                                           "allowSummer": True}}, token)

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    pg = browser.new_page(viewport={"width": 1440, "height": 1000})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{WEB}/")
    pg.evaluate("t => localStorage.setItem('lumen.token.v1', t)", token)
    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_selector("text=Saved to your account", timeout=30000)
    pg.wait_for_timeout(1500)

    bar = pg.locator("[role=group][aria-label='Show courses by category']")
    chips = bar.locator("button")
    assert chips.count() >= 4, chips.count()
    step(f"category bar shows {chips.count()} chips: " + "; ".join(t.strip() for t in chips.all_inner_texts()))
    assert pg.locator("main li.opacity-30").count() == 0
    step("nothing is faded until a category is picked")

    pg.wait_for_selector("main article[aria-label$=', taken']")
    ge = bar.locator("button:has-text('General Education')")
    ge.click()
    pg.wait_for_timeout(400)
    assert ge.get_attribute("aria-pressed") == "true"
    planned = pg.locator("main article:not([aria-label$=', taken']) li")
    taken = pg.locator("main article[aria-label$=', taken'] li")
    assert planned.locator("xpath=self::*[contains(@class,'bg-tint')]").count() > 0
    assert planned.locator("xpath=self::*[contains(@class,'opacity-30')]").count() > 0
    assert taken.locator("xpath=self::*[contains(@class,'bg-tint')]").count() > 0, "no taken row lit"
    assert taken.locator("xpath=self::*[contains(@class,'opacity-30')]").count() > 0, "no taken row faded"
    step("General Education lights its courses in planned and taken semesters, fades the others")
    assert "in General Education" in pg.locator("main").inner_text()
    step("the Taken line says how many of its courses are in the picked category")
    pg.screenshot(path=f"{out}/category.png", full_page=True)

    lit_tags = {t.strip() for t in pg.locator("main article li.bg-tint span.rounded-\\[5px\\]").all_inner_texts()}
    assert lit_tags <= {"GE"}, lit_tags
    step("every lit planned course carries the GE tag")

    ge.click()
    pg.wait_for_timeout(400)
    assert ge.get_attribute("aria-pressed") == "false"
    assert pg.locator("main li.opacity-30").count() == 0
    step("picking it again clears the fading")

    none = bar.locator("button:has-text('Counts toward nothing')")
    none.click()
    pg.wait_for_timeout(400)
    lit = {t.strip() for t in pg.locator("main article li.bg-tint span.rounded-\\[5px\\]").all_inner_texts()}
    assert lit == {"—"}, lit
    step("'Counts toward nothing' lights only the courses with no category")
    browser.close()

print("page errors:", errors or "none")
sys.exit(1 if errors else 0)
