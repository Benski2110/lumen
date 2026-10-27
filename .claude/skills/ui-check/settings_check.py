"""Plan settings: the page scrolls on to the semesters once all three cards are filled in.

Usage: settings_check.py OUT_DIR
Needs the audit and users services and the web app on :3000. Signs in as new throwaway students (an
empty plan, so Plan settings is open); leaves check*@example.com accounts behind, see SKILL.md.
Degree is filled when its dropdowns are chosen, Schedule starts filled, Placements once something is
ticked or "None of these apply" is. Checks: two cards filled does nothing; the third scrolls to the
semesters, in either order; reloading does not scroll; changing something already complete does not.
"""

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from session import WEB, sign_in_fresh  # noqa: E402

out = sys.argv[1]
errors = []


def step(name):
    print(f"ok  {name}")


def scroll_y(pg):
    return pg.evaluate("Math.round(window.scrollY)")


def ticks(pg):
    return pg.locator("[aria-label='Filled in']").count()


def open_planner(pg):
    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_selector("select[aria-label='Specialization']")
    pg.wait_for_timeout(1500)


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    pg = browser.new_page(viewport={"width": 1440, "height": 900})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    # Degree first, then Placements.
    sign_in_fresh(pg)
    open_planner(pg)
    spec, minor = pg.locator("select[aria-label='Specialization']"), pg.locator("select[aria-label='Minor']")
    assert minor.count() == 1, "the default program should offer minors"
    assert ticks(pg) == 1, ticks(pg)  # only Schedule, which starts filled
    start = scroll_y(pg)
    step("a new plan: only Schedule is ticked")

    spec.select_option(index=1)
    minor.select_option(index=1)
    pg.wait_for_timeout(2000)
    assert ticks(pg) == 2 and scroll_y(pg) - start < 150, (ticks(pg), scroll_y(pg))
    step("Degree filled (two ticks): the page stays, Placements is still open")

    pg.get_by_label("None of these apply").check()
    pg.wait_for_timeout(2500)
    moved = scroll_y(pg)
    assert ticks(pg) == 3 and moved - start > 300, f"did not scroll ({start} -> {moved})"
    step(f"Placements dealt with (third tick): the page glides on to the semesters ({start} -> {moved} px)")
    pg.screenshot(path=f"{out}/settings-scrolled.png")

    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(800)
    minor.select_option(index=2)
    pg.wait_for_timeout(2500)
    assert scroll_y(pg) < moved - 100, f"scrolled again on an edit ({scroll_y(pg)})"
    step("changing something already complete: no scroll")

    open_planner(pg)  # reload: all three cards filled again? Placements start open on an empty plan
    assert scroll_y(pg) < 150, "scrolled on load"
    step("reloading the page: no scroll")

    # Placements first, Degree last.
    sign_in_fresh(pg)
    open_planner(pg)
    start = scroll_y(pg)
    pg.get_by_label("FAS 0210 waived").check()
    pg.locator("select[aria-label='Specialization']").select_option(index=1)
    pg.wait_for_timeout(2000)
    assert ticks(pg) == 2 and scroll_y(pg) - start < 150, (ticks(pg), scroll_y(pg))
    step("Placements ticked and a specialization chosen, minor still empty: the page stays")
    pg.locator("select[aria-label='Minor']").select_option(index=1)
    pg.wait_for_timeout(2500)
    assert ticks(pg) == 3 and scroll_y(pg) - start > 300, scroll_y(pg)
    step("the last dropdown filled, in the other order: the page glides on")

    # Clearing the year makes Schedule unfilled again.
    pg.evaluate("window.scrollTo(0, 0)")
    pg.wait_for_timeout(800)
    pg.locator("input[aria-label='First year']").fill("")
    pg.wait_for_timeout(500)
    assert ticks(pg) == 2
    step("clearing the first year takes the Schedule tick away")

    browser.close()

print("page errors:", errors or "none")
sys.exit(1 if errors else 0)
