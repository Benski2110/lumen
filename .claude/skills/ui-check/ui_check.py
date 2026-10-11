"""Planner smoke test: generate, break, repair, What-If, persist. Usage: ui_check.py OUT_DIR"""

import sys

from playwright.sync_api import sync_playwright

URL = "http://localhost:3000"
out = sys.argv[1] if len(sys.argv) > 1 else "."


def step(name):
    print(f"ok  {name}")


with sync_playwright() as p:
    try:
        browser = p.chromium.launch(channel="chrome")
    except Exception:
        browser = p.chromium.launch()  # needs `playwright install chromium`
    pg = browser.new_page(viewport={"width": 1400, "height": 1000})
    console = []
    pg.on("console", lambda m: console.append(f"{m.type}: {m.text}"))

    pg.goto(URL)
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_selector("text=Generate plan", timeout=20000)
    step("page loads")

    pg.select_option("select >> nth=0", "CSYS")
    pg.check("text=Placed into FRN 3210")
    pg.fill("input[aria-label='First year']", "2026")
    pg.click("text=Generate plan")
    pg.wait_for_selector("text=Plan generated", timeout=60000)
    pg.wait_for_selector("text=Plan is valid", timeout=15000)
    pg.screenshot(path=f"{out}/generated.png", full_page=True)
    step("generate CSYS plan -> valid")

    src = pg.locator("li[role=button]", has_text="CSC1401")
    dst = pg.locator("h2:text-matches('^(Fall|Spring|Summer) ')").last
    sb, db = src.bounding_box(), dst.bounding_box()
    pg.mouse.move(sb["x"] + 20, sb["y"] + 10)
    pg.mouse.down()
    pg.mouse.move(sb["x"] + 40, sb["y"] + 30, steps=5)
    pg.mouse.move(db["x"] + 20, db["y"] + 60, steps=15)
    pg.mouse.up()
    pg.wait_for_selector("text=Plan has problems", timeout=15000)
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{out}/broken.png", full_page=True)
    step("drag CSC1401 to the last term -> errors")

    pg.click("text=Repair")
    pg.wait_for_selector("text=Plan repaired", timeout=60000)
    pg.wait_for_selector("text=Plan is valid", timeout=15000)
    step("repair -> valid")

    pg.select_option("select[aria-label='Kind of change']", "switch_specialization")
    pg.select_option("select[aria-label='Specialization']", "AI")
    pg.click("text=Add change")
    pg.click("text=Run scenario")
    pg.wait_for_selector("text=Apply scenario to plan", timeout=60000)
    rows = pg.locator("table tbody tr").all_inner_texts()
    pg.screenshot(path=f"{out}/whatif.png", full_page=True)
    step(f"What-If switch to AI -> {rows}")

    pg.click("text=Apply scenario to plan")
    pg.wait_for_selector("text=Scenario applied", timeout=5000)
    pg.wait_for_selector("text=Plan is valid", timeout=15000)
    assert pg.locator("select >> nth=0").input_value() == "AI"
    step("apply scenario -> AI, valid")

    pg.reload()
    pg.wait_for_selector("text=Plan is valid", timeout=15000)
    step("plan persists after reload")

    problems = [c for c in console if c.startswith(("error", "warning"))]
    print("console problems:", problems or "none")
    browser.close()
