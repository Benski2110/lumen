"""GPA: the cumulative GPA in the planner header, each taken semester's GPA, and the GPA tab's
calculator (expected grades, new CGPA, the semester GPA needed for a target).

Usage: gpa_check.py OUT_DIR
A student with two taken semesters (invented grades) and a generated plan is made through the
APIs; the expected values are worked out here from the catalog's grade points (A62). Leaves a
check*@example.com account behind; see SKILL.md for the cleanup.
"""

import json
import math
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright
from session import skip_setup  # noqa: E402

out = sys.argv[1]
USERS, AUDIT, WEB = "http://localhost:8002", "http://localhost:8001", "http://localhost:3000"
POINTS = {"A+": 4, "A": 4, "A-": 3.67, "B+": 3.33, "B": 3, "B-": 2.67, "C+": 2.33, "C": 2, "C-": 1.67, "D+": 1.33, "D": 1, "F": 0}
errors = []


def step(name):
    print(f"ok  {name}")


def call(url, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data, headers, method=method or ("POST" if data else "GET"))
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or "null")


def cut(g):
    # Rounded to two decimals, as AUI transcripts print GPAs (A62).
    return f"{math.floor(g * 100 + 0.5 + 1e-9) / 100:.2f}"


email = f"check-gpa{int(time.time())}@example.com"
token = call(f"{USERS}/auth/register", {"email": email, "password": "longenough1", "name": "Check Student", "role": "student"})["access_token"]
skip_setup(token)
start = {"term": "fall", "year": 2026}
plan = {"program": "BSCSC", "catalog_year": "2025-2026", "specialization": "AI", "placements": ["FRN3210_ELIGIBLE"]}
plan = call(f"{AUDIT}/plan/generate", {"plan": plan, "options": {"start": start}})["plan"]
courses = {c["code"]: c for c in call(f"{AUDIT}/courses?catalog_year=2025-2026")}

# Two semesters taken, graded A, B+, B, C+, ... in turn.
cycle = ["A", "B+", "B", "C+", "A-", "B-"]
done, plan["terms"] = plan["terms"][:2], plan["terms"][2:]
plan["completed"], n = [], 0
for t in done:
    for c in t["courses"]:
        if c.startswith(("FREE", "MINOR", "SPEC")):
            continue
        plan["completed"].append({"course": c, "grade": cycle[n % len(cycle)], "term": t["term"], "year": t["year"]})
        n += 1
call(f"{USERS}/plans", {"name": "My plan", "data": {"plan": plan, "start": start, "allowSummer": True}}, token)


def gpa(rows):
    rows = [r for r in rows if r["grade"] in POINTS and courses[r["course"]]["degree_credit"] and courses[r["course"]]["credits"] > 0]
    cr = sum(courses[r["course"]]["credits"] for r in rows)
    return sum(POINTS[r["grade"]] * courses[r["course"]]["credits"] for r in rows) / cr, cr


cgpa, credits = gpa(plan["completed"])
first = gpa([r for r in plan["completed"] if (r["term"], r["year"]) == (done[0]["term"], done[0]["year"])])[0]
step(f"student with {len(plan['completed'])} graded courses: CGPA {cut(cgpa)}, {done[0]['term']} {done[0]['year']} GPA {cut(first)}")

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{WEB}/login?next=%2Fplanner")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill("longenough1")
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/planner")
    stat = pg.get_by_label("Plan summary").locator("div", has=pg.locator("dt", has_text="GPA")).last
    pg.wait_for_function(f"[...document.querySelectorAll('[aria-label=\"Plan summary\"] dd')].some(d => d.textContent.includes('{cut(cgpa)}'))", timeout=20000)
    assert "cumulative" in stat.inner_text()
    step(f"header shows CGPA {cut(cgpa)}")

    label = f"{done[0]['term'].capitalize()} {done[0]['year']}"
    pg.get_by_text(f"{label} (GPA {cut(first)})").wait_for()
    step(f"the Taken line shows {label} (GPA {cut(first)})")

    pg.get_by_role("tab", name="GPA").click()
    panel = pg.get_by_role("region", name="GPA calculator")
    panel.get_by_text(f"Your CGPA is {cut(cgpa)} over {credits} graded credits").wait_for()
    semester = plan["terms"][0]
    graded = [c for c in semester["courses"] if courses[c]["degree_credit"] and courses[c]["credits"] > 0]
    for c in graded:
        panel.get_by_label(f"Expected grade in {c}").select_option("A")
    new, _ = gpa(plan["completed"] + [{"course": c, "grade": "A"} for c in graded])
    panel.get_by_text("4.00").first.wait_for()
    assert cut(new) in panel.inner_text(), (cut(new), panel.inner_text())
    step(f"straight As in {semester['term']} {semester['year']}: semester GPA 4.00, new CGPA {cut(new)}")

    sem_credits = sum(courses[c]["credits"] for c in graded)
    needed = (3.5 * (credits + sem_credits) - cgpa * credits) / sem_credits
    panel.get_by_placeholder("e.g. 3.00").fill("3.5")
    text = panel.get_by_role("status").inner_text()
    if needed > 4:
        assert "Out of reach" in text, text
    elif needed <= 0:
        assert "whatever your grades" in text, text
    else:
        assert f"{math.ceil(needed * 100) / 100:.2f}" in text, (needed, text)
    pg.screenshot(path=f"{out}/gpa.png")
    step(f"target CGPA 3.50: {text}")
    b.close()

print("page errors:", errors or "none")
