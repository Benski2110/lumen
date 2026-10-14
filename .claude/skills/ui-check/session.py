"""Shared by the planner checks: the planner needs an account, so each run signs in as a new
throwaway student (check*@example.com, see SKILL.md for the cleanup) with an empty plan."""

import json
import time
import urllib.request

WEB = "http://localhost:3000"
USERS = "http://localhost:8002"


def sign_in_fresh(pg):
    """Clear this browser's storage and sign in as a new student with no plan yet."""
    email = f"check-planner{time.time_ns()}@example.com"
    body = json.dumps({"email": email, "password": "longenough1", "name": "Check Planner"}).encode()
    req = urllib.request.Request(f"{USERS}/auth/register", body, {"Content-Type": "application/json"})
    token = json.load(urllib.request.urlopen(req))["access_token"]
    pg.goto(f"{WEB}/")
    pg.evaluate("localStorage.clear()")
    pg.evaluate("t => localStorage.setItem('lumen.token.v1', t)", token)


def reload_when_saved(pg):
    """Reload once the latest edit is in the account (the planner saves 800 ms after a change)."""
    pg.wait_for_timeout(1500)
    pg.wait_for_selector("text=Saved to your account")
    pg.reload()
