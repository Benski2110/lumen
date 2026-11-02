"""Shared by the planner checks: the planner needs an account, so each run signs in as a new
throwaway student (check*@example.com, see SKILL.md for the cleanup) with an empty plan."""

import json
import os
import time
import urllib.request

WEB = "http://localhost:3000"
USERS = "http://localhost:8002"


def launch(p):
    """The browser the checks run in: Playwright's own Firefox (`playwright install firefox`; the user's
    choice, 2026-11-02: Chrome is gone from this Mac and Arc is not wanted). LUMEN_BROWSER=chrome uses
    an installed Chrome instead."""
    if os.environ.get("LUMEN_BROWSER") == "chrome":
        return p.chromium.launch(channel="chrome")
    return p.firefox.launch()


def skip_setup(token):
    """Mark a new account's setup page as done (setup_check.py covers the page itself), so the
    check can open the planner or a dashboard directly. Keeps the account's name."""
    auth = {"Content-Type": "application/json", "Authorization": f"Bearer {token}"}
    name = json.load(urllib.request.urlopen(urllib.request.Request(f"{USERS}/me", None, auth)))["name"]
    body = json.dumps({"name": name, "setup_done": True}).encode()
    urllib.request.urlopen(urllib.request.Request(f"{USERS}/me", body, auth, method="PATCH"))


def finish_setup_ui(pg, specialization="CSYS"):
    """Fill in the setup page a new account lands on (ID, bac, specialization, minor, no placements,
    "I am a new student" with one first-semester course) and wait for the planner."""
    pg.wait_for_url("**/setup")
    pg.get_by_label("Student ID").fill("112233")
    pg.get_by_text("Moroccan bac", exact=True).click()
    pg.wait_for_selector("text=Saved.")
    pg.locator("select[aria-label='Specialization']").select_option(specialization)
    minor = pg.locator("select[aria-label='Minor']")
    if minor.count():
        minor.select_option(index=1)
    pg.get_by_text("None of these apply").click()
    pg.get_by_label("I am a new student").check()
    pg.get_by_label("Add a course").fill("CSC1401")
    pg.get_by_role("button", name="Add", exact=True).click()
    pg.get_by_role("button", name="Start planning").click()
    pg.wait_for_url("**/planner")


def sign_in_fresh(pg):
    """Clear this browser's storage and sign in as a new student with no plan yet."""
    email = f"check-planner{time.time_ns()}@example.com"
    body = json.dumps({"email": email, "password": "longenough1", "name": "Check Planner"}).encode()
    req = urllib.request.Request(f"{USERS}/auth/register", body, {"Content-Type": "application/json"})
    token = json.load(urllib.request.urlopen(req))["access_token"]
    skip_setup(token)
    pg.goto(f"{WEB}/")
    pg.evaluate("localStorage.clear()")
    pg.evaluate("t => localStorage.setItem('lumen.token.v1', t)", token)


def reload_when_saved(pg):
    """Reload once the latest edit is in the account (the planner saves 800 ms after a change)."""
    pg.wait_for_timeout(1500)
    pg.wait_for_selector("text=Saved to your account")
    pg.reload()
