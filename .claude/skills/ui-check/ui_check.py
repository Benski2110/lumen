"""Planner smoke test of the manual flow. Usage: ui_check.py OUT_DIR

Add a semester, add from the Still needed list (button and drag), take suggestions,
break and fix the plan, run a What-If, and check the plan persists.
"""

import sys

from playwright.sync_api import sync_playwright
from session import reload_when_saved, sign_in_fresh

URL = "http://localhost:3000/planner?testing=1"  # ?testing=1 shows Plan settings
out = sys.argv[1] if len(sys.argv) > 1 else "."


def step(name):
    print(f"ok  {name}")


def semester(pg, label):
    return pg.locator("section[aria-label='Planned semesters'] article").filter(
        has=pg.locator(f"h3:text-is('{label}')")
    )


def drag(pg, src, dst):
    dst.scroll_into_view_if_needed()
    # Scroll only the source's own scrolling list, so the page (and dst) stays put.
    src.evaluate(
        "e => { const c = e.closest('.overflow-y-auto');"
        " if (c) c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - 40; }"
    )
    sb, db = src.bounding_box(), dst.bounding_box()
    pg.mouse.move(sb["x"] + 20, sb["y"] + 10)
    pg.mouse.down()
    pg.mouse.move(sb["x"] + 40, sb["y"] + 30, steps=5)
    pg.mouse.move(db["x"] + 30, db["y"] + 50, steps=15)
    pg.mouse.up()


with sync_playwright() as p:
    try:
        browser = p.chromium.launch(channel="chrome")
    except Exception:
        browser = p.chromium.launch()  # needs `playwright install chromium`
    pg = browser.new_page(viewport={"width": 1500, "height": 1000})
    console = []
    pg.on("console", lambda m: console.append(f"{m.type}: {m.text}"))

    sign_in_fresh(pg)
    pg.goto(URL)
    pg.wait_for_selector("text=Start here", timeout=20000)
    assert pg.locator("text=Generate plan").count() == 0
    step("page loads, no Generate button")

    pg.get_by_label("Specialization").first.select_option("CSYS")
    pg.check("text=Placed into FRN 3210")
    pg.fill("input[aria-label='First year']", "2026")
    pg.click("text=Add Fall 2026")
    needed = pg.locator("section[aria-label='Still needed']")
    needed.locator("text=CSC1401").first.wait_for(timeout=15000)
    step("first semester added, Still needed list shows")

    needed.locator("button[aria-label='Add FAS0210 to Fall 2026']").first.click()
    fall = semester(pg, "Fall 2026")
    fall.locator("text=FAS0210").wait_for(timeout=5000)
    step("+ adds FAS0210 to Fall 2026")

    fall.locator("text=Suggest courses").click()
    fall.locator("text=Suggested").wait_for(timeout=60000)
    suggested = fall.locator("li:has(button[aria-label^='Add '])").count()
    fall.locator("text=Add all").click()
    pg.wait_for_selector("[data-status=ok]", timeout=15000)
    pg.wait_for_timeout(1500)  # let validation and the Still needed list refresh
    pg.screenshot(path=f"{out}/suggested.png", full_page=True)
    step(f"Suggest courses -> {suggested} suggestions, Add all -> valid")

    pg.get_by_role("button", name="Add semester").click()
    spring = semester(pg, "Spring 2027")
    spring.wait_for(timeout=5000)
    # Drag a course whose prerequisite is not planned yet: a realistic manual mistake.
    fall_codes = fall.locator("li[role=button] > div > div:first-child").all_inner_texts()
    blocked = "CSC2302" if "CSC1401" not in fall_codes else "CSC3351"
    item = needed.locator("li", has=pg.locator(f"span:text-is('{blocked}')")).first
    item.wait_for(timeout=10000)
    drag(pg, item, spring)
    spring.locator(f"text={blocked}").wait_for(timeout=5000)
    pg.wait_for_selector("[data-status=problems]", timeout=15000)
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{out}/broken.png", full_page=True)
    step(f"drag {blocked} from the list into Spring 2027 -> errors")

    courses_before = pg.locator("section[aria-label='Planned semesters'] li[role=button]").count()
    pg.click("text=Fix problems")
    pg.wait_for_selector("text=Fixed:", timeout=60000)
    fixed = pg.locator("p[role=status]").inner_text()
    pg.wait_for_selector("[data-status=ok]", timeout=15000)
    courses_after = pg.locator("section[aria-label='Planned semesters'] li[role=button]").count()
    # Only missing prerequisites may be added; the rest of the degree is left alone.
    assert courses_after <= courses_before + 3, (courses_before, courses_after)
    step(f"Fix problems -> valid, not filled ({courses_before} -> {courses_after}): {fixed}")

    pg.click("role=tab[name='What-If']")
    pg.select_option("select[aria-label='Kind of change']", "switch_specialization")
    pg.select_option("select[aria-label='Specialization']", "AI")
    pg.click("text=Add change")
    pg.select_option("select[aria-label='Kind of change']", "fail_course")
    failed = pg.locator("select[aria-label='Course'] option").nth(1).get_attribute("value")
    pg.select_option("select[aria-label='Course']", failed)
    was_in = semester(pg, "Fall 2026" if fall.locator(f"text={failed}").count() else "Spring 2027")
    pg.click("text=Add change")
    pg.click("text=Run scenario")
    pg.wait_for_selector("text=Apply to my plan", timeout=60000)
    rows = pg.locator("table tbody tr").all_inner_texts()
    pg.screenshot(path=f"{out}/whatif.png", full_page=True)
    step(f"What-If switch to AI + fail {failed} -> {rows}")

    planned = "section[aria-label='Planned semesters'] li[role=button]"
    before = pg.locator(planned).count()
    pg.click("text=Apply to my plan")
    pg.wait_for_selector("text=Scenario applied", timeout=5000)
    pg.wait_for_timeout(1000)
    after = pg.locator(planned).count()
    assert pg.get_by_label("Specialization").first.input_value() == "AI"
    assert was_in.locator(f"text={failed}").count() == 0, f"{failed} should have moved"
    assert after == before, f"Apply filled in courses: {before} -> {after}"
    step(f"Apply -> AI, {failed} moved later, no fill-ins ({before} -> {after} courses)")

    reload_when_saved(pg)
    pg.wait_for_selector("[data-status=ok]", timeout=15000)
    step("plan persists after reload")

    # Completed courses: a pass drops out of Still needed, a fail comes back for a retake.
    def listed(code):
        return needed.locator("li", has=pg.locator(f"span:text-is('{code}')")).count()

    code = "ARB1201"  # a course the flow above never plans
    pg.fill("input[aria-label='Completed course']", code)
    pg.select_option("select[aria-label='Grade']", "B")
    pg.locator("form").get_by_role("button", name="Add", exact=True).click()
    pg.locator(f"select[aria-label='Grade for {code}']").wait_for(timeout=5000)
    pg.wait_for_timeout(1500)
    assert listed(code) == 0, f"{code} passed but is still listed"
    pg.select_option(f"select[aria-label='Grade for {code}']", "F")
    pg.wait_for_selector("text=Not passed: plan a retake", timeout=5000)
    pg.wait_for_timeout(1500)
    assert listed(code) > 0, f"{code} failed but is not listed for a retake"
    pg.screenshot(path=f"{out}/completed.png", full_page=True)
    step(f"completed {code}: B drops it from Still needed, F brings it back")

    problems = [c for c in console if c.startswith(("error", "warning"))]
    print("console problems:", problems or "none")
    browser.close()
