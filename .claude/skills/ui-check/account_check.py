import sys, time
from playwright.sync_api import sync_playwright
from session import finish_setup_ui

out = sys.argv[1]
email = f"check{int(time.time())}@example.com"
errors = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    # Signed out: the planner sends the visitor to sign in, then back to the planner.
    pg.goto("http://localhost:3000/")
    pg.evaluate("localStorage.clear()")
    pg.goto("http://localhost:3000/planner")
    pg.wait_for_url("**/login?next=%2Fplanner")
    print("ok  signed out: planner redirects to sign in")
    pg.screenshot(path=f"{out}/login.png")
    pg.get_by_role("tab", name="Create account").click()
    pg.get_by_label("Name").fill("Check User")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill("longenough1")
    pg.get_by_role("button", name="Create account").last.click()
    finish_setup_ui(pg)
    pg.wait_for_selector("text=Saved to your account")
    print("ok  registered, back on the planner, note says saved to account")
    pg.get_by_role("button", name="Add semester").first.click()
    n_before = pg.locator("[data-flip-id]").count()

    # The specialization came from the setup page; the semester just added is the edit. Wait for the
    # save, reload.
    # The planner saves 800 ms after the last change; wait past that so the reload does not
    # come first ("Saving…" can be gone before we look; what matters is that it ends saved).
    pg.wait_for_timeout(1500)
    pg.wait_for_selector("text=Saved to your account")
    pg.reload()
    pg.wait_for_selector("text=Saved to your account")
    # A plan with semesters opens with the settings folded into one summary line.
    assert "Computer Systems" in pg.locator("p", has_text="Plan settings").inner_text()
    print("ok  specialization persisted through reload (loaded from the server)")

    # A different browser context (another device) sees the same plan after login.
    ctx2 = b.new_context(viewport={"width": 1440, "height": 900})
    pg2 = ctx2.new_page()
    pg2.goto("http://localhost:3000/login")
    pg2.get_by_label("Email").fill(email)
    pg2.get_by_label("Password", exact=True).fill("longenough1")
    pg2.get_by_role("button", name="Sign in").last.click()
    pg2.wait_for_url("http://localhost:3000/")  # plain sign-in lands on Home
    pg2.goto("http://localhost:3000/planner")
    pg2.wait_for_selector("text=Saved to your account")
    assert "Computer Systems" in pg2.locator("p", has_text="Plan settings").inner_text()
    print("ok  second device signs in (to Home) and gets the same plan")
    ctx2.close()

    # Profile
    pg.goto("http://localhost:3000/profile")
    pg.get_by_role("heading", name="Check User").wait_for()
    pg.wait_for_selector("text=CSYS")
    pg.screenshot(path=f"{out}/profile.png")
    pg.get_by_label("Name").fill("Renamed User")
    pg.get_by_role("button", name="Save", exact=True).click()
    pg.wait_for_selector("h1:has-text('Renamed User')")
    print("ok  profile shows the plan and renames the user")
    pg.emulate_media(color_scheme="dark")
    pg.evaluate("document.documentElement.dataset.theme='dark'")
    pg.screenshot(path=f"{out}/profile_dark.png")
    pg.goto("http://localhost:3000/login")
    pg.wait_for_url("http://localhost:3000/")
    print("ok  /login while signed in goes Home")

    pg.goto("http://localhost:3000/profile")
    pg.get_by_role("button", name="Sign out").click()
    pg.wait_for_url("http://localhost:3000/login")
    # Clicked, not loaded: the app must not remember the sign-out on later pages.
    pg.get_by_label("Quick links").get_by_role("link", name="Planner").click()
    pg.wait_for_url("**/login?next=%2Fplanner")
    pg.goto("http://localhost:3000/profile")
    pg.wait_for_url("**/login?next=%2Fprofile")
    print("ok  sign out goes to the sign-in page; then the planner and /profile ask to sign in")

    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill("wrong-password")
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_selector("text=Wrong email or password")
    pg.screenshot(path=f"{out}/login_error.png")
    print("ok  wrong password shows an error")
    pg.get_by_label("Password", exact=True).fill("longenough1")
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/profile")
    print("ok  signing in returns to the page that asked for it (profile)")

    # Sign out from the account button on the planner, then click around without reloading.
    pg.get_by_label("Quick links").get_by_role("link", name="Planner").click()
    pg.wait_for_url("**/planner")
    pg.get_by_label("Account: Renamed User").click()
    pg.locator("#account-menu").get_by_role("button", name="Sign out").click()
    pg.wait_for_url("http://localhost:3000/login")
    pg.get_by_label("Quick links").get_by_role("link", name="Planner").click()
    pg.wait_for_url("**/login?next=%2Fplanner")
    pg.get_by_label("Quick links").get_by_role("link", name="Ask Lumen").click()
    pg.wait_for_url("**/login?next=%2Fadvisor")
    print("ok  account-button sign out on the planner; every tool then asks to sign in")
    b.close()

print("console problems:", errors or "none")
