"""Advisor tab smoke test. Needs the audit (8001) and recommendations (8003) services and
`next dev`. Run: uv run --with playwright python advisor_check.py <scratch-dir>"""

import sys

from playwright.sync_api import sync_playwright
from session import sign_in_fresh

out = sys.argv[1]
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1500, "height": 1000})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    sign_in_fresh(pg)
    pg.goto("http://localhost:3000/planner?tool=advisor")  # what the menu's Advisor link opens
    pg.get_by_role("button", name="Add Fall").first.click()
    assert pg.get_by_role("tab", name="Ask Lumen").get_attribute("aria-selected") == "true"
    print("ok  ?tool=advisor opens the Advisor tab")

    pg.get_by_label("Interests").fill("programming and problem solving")
    pg.get_by_role("button", name="Get suggestions").click()
    first = pg.locator("#panel-advisor li").first
    first.wait_for(timeout=30000)
    n = pg.locator("#panel-advisor li").count()
    assert "p." in first.inner_text(), "card shows its catalog page"
    print(f"ok  {n} suggestions, each with a catalog page")
    pg.screenshot(path=f"{out}/advisor.png")

    code = first.locator("div span").first.inner_text()
    first.get_by_role("button", name="Add").click()
    pg.wait_for_selector(f"#panel-advisor li:has-text('{code}') button:has-text('In plan')")
    print(f"ok  Add puts {code} in the semester and the card says In plan")

    pg.get_by_role("tab", name="Still needed").click()
    pg.get_by_role("tab", name="Ask Lumen").click()
    assert pg.locator("#panel-advisor li").count() == n
    print("ok  suggestions survive switching tabs")

    # The menu's Ask Lumen item opens the Ask Lumen page (the conversation), not this tab.
    pg.get_by_label("Open menu").click()
    pg.locator("#site-menu").get_by_role("link", name="Ask Lumen", exact=True).click()
    pg.wait_for_url("**/advisor")
    pg.get_by_role("heading", name="Talk about your plan").wait_for()
    print("ok  menu link opens the Advisor page")
    b.close()

print("console problems:", errors or "none")
