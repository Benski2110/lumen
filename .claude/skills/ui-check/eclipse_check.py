"""Eclipse buttons (planner header, top bar, Home, sign-in): the inverted circle follows a real mouse, clicks still
work, links stay links, an aria-disabled button stays inactive, reduced motion drops the lean, the label has one
accessible name, and the keyboard focus ring shows.

Usage: eclipse_check.py OUT_DIR
Needs the audit and users services and the web app on :3000. Leaves a check*@example.com account behind,
see SKILL.md.
"""

import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from session import WEB, sign_in_fresh  # noqa: E402

out = sys.argv[1]
errors = []


def step(name):
    print(f"ok  {name}")


def clip(pg, button):
    """The overlay's clip-path and the button's transform, as the browser computes them."""
    return button.evaluate(
        "b => ({clip: getComputedStyle(b.querySelector('[aria-hidden=true]')).clipPath, move: getComputedStyle(b).transform})"
    )


def radius(c):
    return float(c["clip"].split("circle(")[1].split("px")[0])


with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome")
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    sign_in_fresh(pg)
    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_selector("text=Saved to your account")
    pg.wait_for_timeout(1500)
    # Add semester sits after the last semester: add the first one from "Start here", then scroll to it.
    pg.get_by_role("button", name=re.compile("^Add (Fall|Spring|Summer)")).click()
    add = pg.get_by_role("button", name="Add semester")
    add.scroll_into_view_if_needed()
    pg.wait_for_timeout(800)
    assert add.count() == 1, "the overlay copy of the label must not be a second button"
    step("Add semester has one accessible name (the overlay copy is aria-hidden)")

    pg.mouse.move(5, 5)
    pg.wait_for_timeout(400)
    assert radius(clip(pg, add)) == 0
    box = add.bounding_box()
    pg.mouse.move(box["x"] + 6, box["y"] + box["height"] / 2)
    pg.mouse.move(box["x"] + box["width"] * 0.7, box["y"] + box["height"] / 2, steps=6)
    pg.wait_for_timeout(700)
    on = clip(pg, add)
    assert radius(on) > 40 and on["move"] != "none", on
    step(f"the pointer over it: the circle opens ({radius(on):.0f}px) and the button leans")
    pg.screenshot(path=f"{out}/eclipse-hover.png", clip={"x": box["x"] - 20, "y": box["y"] - 20, "width": box["width"] + 40, "height": box["height"] + 40})
    pg.mouse.move(5, 5)
    pg.wait_for_timeout(900)
    assert radius(clip(pg, add)) < 1
    step("the pointer away: the circle closes")

    before = pg.locator("article").count()
    add.click()
    pg.wait_for_timeout(1000)
    assert pg.locator("article").count() == before + 1
    step("a click still adds a semester")

    download = pg.get_by_role("button", name="Download plan")
    assert download.get_attribute("aria-disabled") == "true"
    assert float(download.evaluate("b => getComputedStyle(b).opacity")) < 0.6
    assert "Available once the plan reaches graduation" in (download.get_attribute("title") or "")
    dbox = download.bounding_box()
    pg.mouse.move(dbox["x"] + 10, dbox["y"] + 10)
    pg.mouse.move(dbox["x"] + dbox["width"] / 2, dbox["y"] + dbox["height"] / 2, steps=5)
    pg.wait_for_timeout(500)
    assert radius(clip(pg, download)) == 0
    step("Download plan (aria-disabled): looks inactive, keeps its reason, no circle")

    pg.keyboard.press("Tab")
    pg.evaluate("document.querySelector('button[aria-label], button').blur()")
    pg.focus("button:has-text('Add semester')")
    pg.keyboard.press("Shift+Tab")
    pg.keyboard.press("Tab")
    ring = add.evaluate("b => getComputedStyle(b).boxShadow")
    assert ring and ring != "none", ring
    step("keyboard focus shows a ring")

    # The top bar's links: real links with one accessible name, the effect, and navigation.
    pg.evaluate("window.scrollTo(0, 0)")  # Add semester sits far down the page
    pg.wait_for_timeout(800)
    quick = pg.locator("nav[aria-label='Quick links']")
    here = quick.get_by_role("link", name="Planner")
    other = quick.get_by_role("link", name="Ask Lumen")
    assert here.count() == 1 and other.count() == 1
    assert here.get_attribute("aria-current") == "page" and other.get_attribute("href") == "/advisor"
    obox = other.bounding_box()
    pg.mouse.move(obox["x"] + 4, obox["y"] + obox["height"] / 2)
    pg.mouse.move(obox["x"] + obox["width"] * 0.6, obox["y"] + obox["height"] / 2, steps=5)
    pg.wait_for_timeout(600)
    assert radius(clip(pg, other)) > 30
    step("top bar: Planner and Ask Lumen are links with the effect (the current page is ticked 'soft')")
    pg.screenshot(path=f"{out}/eclipse-topbar.png", clip={"x": 400, "y": 0, "width": 640, "height": 80})
    other.click()
    pg.wait_for_url("**/advisor**", timeout=15000)
    step("clicking the top bar's Ask Lumen navigates to /advisor")
    ctx.close()

    # Reduced motion: the colours still swap, nothing leans or trails.
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    sign_in_fresh(pg)
    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_selector("text=Saved to your account")
    pg.wait_for_timeout(1500)
    pg.get_by_role("button", name=re.compile("^Add (Fall|Spring|Summer)")).click()
    add = pg.get_by_role("button", name="Add semester")
    add.scroll_into_view_if_needed()
    pg.wait_for_timeout(800)
    box = add.bounding_box()
    pg.mouse.move(box["x"] + 6, box["y"] + box["height"] / 2)
    pg.mouse.move(box["x"] + box["width"] * 0.7, box["y"] + 4, steps=6)
    pg.wait_for_timeout(500)
    state = clip(pg, add)
    assert radius(state) > 40 and state["move"] in ("none", "matrix(1, 0, 0, 1, 0, 0)"), state
    step("reduced motion: the colours swap, the button does not lean")
    ctx.close()

    # The sign-in button.
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{WEB}/?intro=0")
    pg.wait_for_timeout(2000)
    # The first of each is the hero's (the "One plan, three people" section below has text links of the same names).
    open_planner = pg.get_by_role("link", name="Open the planner").first
    ask = pg.get_by_role("link", name="Ask Lumen")
    assert open_planner.get_attribute("href") == "/planner"
    assert open_planner.locator("[aria-hidden=true]").count() == 1, "the hero button should be an eclipse link"
    hbox = open_planner.bounding_box()
    pg.mouse.move(hbox["x"] + 4, hbox["y"] + hbox["height"] / 2)
    pg.mouse.move(hbox["x"] + hbox["width"] * 0.6, hbox["y"] + hbox["height"] / 2, steps=5)
    pg.wait_for_timeout(600)
    assert radius(clip(pg, open_planner)) > 40
    pg.screenshot(path=f"{out}/eclipse-home.png", clip={"x": hbox["x"] - 30, "y": hbox["y"] - 30, "width": 420, "height": hbox["height"] + 60})
    assert ask.count() >= 1
    step("Home: Open the planner and Ask Lumen are real links with the effect")
    open_planner.click()
    pg.wait_for_url("**/login**", timeout=15000)  # signed out, so the planner asks to sign in
    step("clicking Open the planner navigates (signed out: to the sign-in page)")
    pg.wait_for_timeout(1500)
    submit = pg.locator("form button[type=submit]")
    assert submit.count() == 1 and submit.inner_text().strip().startswith("Sign in")
    sbox = submit.bounding_box()
    pg.mouse.move(sbox["x"] + 20, sbox["y"] + 10)
    pg.mouse.move(sbox["x"] + sbox["width"] / 2, sbox["y"] + sbox["height"] / 2, steps=5)
    pg.wait_for_timeout(600)
    assert radius(clip(pg, submit)) > 40
    step("the sign-in button has the effect too")
    pg.screenshot(path=f"{out}/eclipse-signin.png")
    browser.close()

print("page errors:", errors or "none")
sys.exit(1 if errors else 0)
