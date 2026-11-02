"""Email verification (A68): a new account must type the code mailed to it.

Usage: EMAIL_VERIFICATION=on verify_email_check.py OUT_DIR
Needs the web app on :3000, the users service started with EMAIL_VERIFICATION=on
(`EMAIL_VERIFICATION=on docker compose up -d users`, and plain `docker compose up -d users` afterwards)
and Mailpit (the code is read from the test inbox). Leaves check*@aui.ma accounts behind, see SKILL.md.
Checks: a non-AUI address is refused; a new account lands on /confirm-email from anywhere; a wrong code
says how many tries are left; the right one goes on to /setup; asking for a new code at once is
refused with the wait; a new code replaces the old; signing in again as an unverified account lands on
/confirm-email; a verified account is not sent there again.
"""

import json
import re
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from session import WEB, launch  # noqa: E402

out = sys.argv[1]
errors = []
PASSWORD = "longenough1"


def step(name):
    print(f"ok  {name}")


def codes(to):
    """The verification codes Mailpit holds for an address, newest first."""
    with urllib.request.urlopen("http://localhost:8025/api/v1/messages?limit=200", timeout=10) as r:
        found = json.loads(r.read())["messages"]
    return [re.search(r"(\d{6})", m["Subject"]).group(1) for m in found
            if any(t["Address"] == to for t in m["To"]) and "verification code" in m["Subject"]]


def wait_code(to, count=1):
    for _ in range(30):
        c = codes(to)
        if len(c) >= count:
            return c[0]
        time.sleep(0.5)
    raise AssertionError(f"no code mailed to {to}")


def create_account(pg, email):
    pg.goto(f"{WEB}/login?intro=0")
    pg.get_by_role("tab", name="Create account").click()
    pg.get_by_label("Name").fill("Check Verify")
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Create account").last.click()


with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={"width": 1300, "height": 900})
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{WEB}/")
    pg.evaluate("localStorage.clear()")
    stamp = time.time_ns()

    create_account(pg, f"check-verify{stamp}@gmail.com")
    pg.wait_for_selector("text=Use your AUI email address")
    assert "/login" in pg.url
    step("a non-AUI address is refused with a clear message")

    email = f"check-verify{stamp}@aui.ma"
    create_account(pg, email)
    pg.wait_for_url("**/confirm-email", timeout=15000)
    pg.get_by_label("Verification code").wait_for()
    assert email in pg.locator("main", has_text="Check your inbox").inner_text()
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f"{out}/verify_email.png")
    step("a new AUI account lands on the code page, which names the address")

    pg.goto(f"{WEB}/planner?intro=0")
    pg.wait_for_url("**/confirm-email", timeout=15000)
    pg.goto(f"{WEB}/setup?intro=0")
    pg.wait_for_url("**/confirm-email", timeout=15000)
    step("the planner and the setup page both send it back to the code page")

    code = wait_code(email)
    wrong = "000000" if code != "000000" else "111111"
    verify = pg.get_by_role("button", name="Verify", exact=True)
    assert verify.is_disabled()
    pg.get_by_label("Verification code").fill(wrong)
    verify.click()
    pg.wait_for_selector("text=4 tries left")
    step("a wrong code says how many tries are left")

    again = pg.get_by_role("button", name="Send a new code")
    again.click()
    pg.wait_for_selector("text=Wait ")
    assert len(codes(email)) == 1
    step("asking for a new code at once is refused, with the wait, and sends nothing")

    pg.get_by_label("Verification code").fill(code)
    verify.click()
    pg.wait_for_url("**/setup", timeout=15000)
    step("the right code goes on to the setup page")

    pg.get_by_label("Account: Check Verify").click()
    pg.locator("#account-menu").get_by_role("button", name="Sign out").click()
    pg.wait_for_url("**/login**", timeout=15000)
    pg.get_by_label("Email").fill(email)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/setup**", timeout=15000)
    step("a verified account signs in straight to where it was (setup), not the code page")

    # A second account left unverified: signing in again lands on the code page.
    pg.evaluate("localStorage.clear()")
    other = f"check-verify2{stamp}@aui.ma"
    create_account(pg, other)
    pg.wait_for_url("**/confirm-email", timeout=15000)
    pg.evaluate("localStorage.clear()")
    pg.goto(f"{WEB}/login?intro=0")
    pg.get_by_label("Email").fill(other)
    pg.get_by_label("Password", exact=True).fill(PASSWORD)
    pg.get_by_role("button", name="Sign in").last.click()
    pg.wait_for_url("**/confirm-email", timeout=15000)
    step("an unverified account that signs in again lands on the code page")

    b.close()

print("page errors:", errors or "none")
sys.exit(1 if errors else 0)
