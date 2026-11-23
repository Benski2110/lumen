"""Load test of the audit service: mentors building plans in the planner.

The planner re-checks the plan (`POST /validate`) on every edit and refreshes the Still
needed list (`POST /plan/needed`); What-If (`POST /plan/whatif`) runs the solver and is rare.
Target (proposal): p95 of `/validate` at most 200 ms.

Plans are real: at start-up the solver generates complete four-year plans for several
programs and specializations. Each simulated edit then moves or removes one course, so
almost every `/validate` is a plan the service has never seen (a Redis cache miss); a
share of requests re-sends an unchanged plan (a cache hit), as a reload or a second
viewer would.

    make loadtest                     # 50 mentors for 2 minutes against localhost:8001
    uv run --with locust locust -f loadtests/locustfile.py --host http://localhost:8001

The run fails (exit code 1) when the `/validate` p95 is above the target.
"""

from __future__ import annotations

import copy
import json
import os
import os
import random
import time
from pathlib import Path

import requests
from locust import HttpUser, between, events, task

P95_TARGET_MS = 200

# (catalog edition, program, specialization or thematic area) to generate seed plans for.
SEEDS = [
    ("2025-2026", "BSCSC", "CSYS"),
    ("2025-2026", "BSCSC", "AI"),
    ("2023-2025", "BSCSC", "SE"),
    ("2025-2026", "BSEMS", "FIN"),
    ("2025-2026", "BSGE", "MEC"),
    ("2023-2025", "BSRESE", None),
]

PLANS: list[dict] = []
# The audit service answers signed-in accounts only. LUMEN_TOKEN is a token from the users service;
# without it one throwaway account is registered per run (delete them afterwards:
# delete from users.account where email like 'loadtest%@example.com').
USERS_URL = os.environ.get("USERS_URL", "http://localhost:8002")
AUTH: dict[str, str] = {}


def sign_in() -> None:
    token = os.environ.get("LUMEN_TOKEN")
    if not token:
        body = {"email": f"loadtest{time.time_ns()}@example.com", "password": "load-test-1234", "name": "Load Test"}
        res = requests.post(f"{USERS_URL}/auth/register", json=body, timeout=30)
        res.raise_for_status()
        token = res.json()["access_token"]
    AUTH["Authorization"] = f"Bearer {token}"
# Generated plans are kept between runs: generating takes about half a minute.
SEED_FILE = Path(__file__).parent / "results" / "seed_plans.json"


@events.init.add_listener
def load_seed_plans(environment, **_):
    """Load or generate the seed plans before the timed run starts (not measured)."""
    sign_in()
    if SEED_FILE.exists():
        PLANS.extend(json.loads(SEED_FILE.read_text()))
    else:
        generate_seed_plans(environment.host.rstrip("/"))
        SEED_FILE.parent.mkdir(exist_ok=True)
        SEED_FILE.write_text(json.dumps(PLANS))
    print(f"Seed plans: {len(PLANS)} ({', '.join(p['program'] for p in PLANS)})")


def generate_seed_plans(host: str) -> None:
    """Ask the solver for one complete plan per seed."""
    for year, program, spec in SEEDS:
        plan = {
            "program": program,
            "catalog_year": year,
            "specialization": spec,
            "placements": ["FRN3210_ELIGIBLE"],
        }
        body = {"plan": plan, "options": {"start": {"term": "fall", "year": 2026}, "max_terms": 20}}
        res = requests.post(f"{host}/plan/generate", json=body, headers=AUTH, timeout=60)
        res.raise_for_status()
        generated = res.json()["plan"]
        if generated:
            PLANS.append(generated)
    if not PLANS:
        raise RuntimeError("The audit service generated no seed plans")


def edited(plan: dict) -> dict:
    """The plan after one mentor edit: a course moved to another semester or removed."""
    new = copy.deepcopy(plan)
    terms = [t for t in new["terms"] if t["courses"]]
    source = random.choice(terms)
    course = source["courses"].pop(random.randrange(len(source["courses"])))
    if random.random() < 0.7:
        random.choice(new["terms"])["courses"].append(course)
    return new


class Mentor(HttpUser):
    """A mentor editing a plan: a few seconds between actions, like dragging courses."""

    weight = 20
    wait_time = between(1, 3)

    def on_start(self):
        self.client.headers.update(AUTH)
        self.plan = random.choice(PLANS)

    def _post(self, url: str, body: dict, name: str, key: str):
        with self.client.post(url, json=body, name=name, catch_response=True) as res:
            if res.status_code != 200 or key not in res.json():
                res.failure(f"{res.status_code}: {res.text[:200]}")

    @task(8)
    def validate_edited_plan(self):
        self._post("/validate", edited(self.plan), "/validate (edited plan)", "valid")

    @task(2)
    def validate_unchanged_plan(self):
        self._post("/validate", self.plan, "/validate (unchanged plan)", "valid")

    @task(2)
    def still_needed(self):
        term = random.choice(self.plan["terms"])
        body = {"plan": self.plan, "term": {"term": term["term"], "year": term["year"]}}
        self._post("/plan/needed", body, "/plan/needed", "groups")


class WhatIfMentor(HttpUser):
    """The occasional What-If: fail a planned course and let the solver repair the plan.

    WHATIF_WEIGHT (default 1, against 20 editing mentors) raises the share of solver users,
    for a run where many mentors use What-If or Suggest courses at the same time.
    """

    weight = int(os.environ.get("WHATIF_WEIGHT", "1"))
    wait_time = between(10, 20)

    def on_start(self):
        self.client.headers.update(AUTH)

    @task
    def fail_a_course(self):
        plan = random.choice(PLANS)
        course = random.choice([c for t in plan["terms"][:4] for c in t["courses"]])
        body = {"plan": plan, "changes": [{"type": "fail_course", "course": course}]}
        with self.client.post("/plan/whatif", json=body, name="/plan/whatif", catch_response=True) as res:
            if res.status_code != 200:
                res.failure(f"{res.status_code}: {res.text[:200]}")


@events.quitting.add_listener
def check_target(environment, **_):
    """Fail the run when the /validate p95 misses the target."""
    stats = environment.stats
    names = [n for (n, _method) in stats.entries if n.startswith("/validate")]
    for name in names:
        entry = stats.get(name, "POST")
        p95 = entry.get_response_time_percentile(0.95)
        print(f"{name}: {entry.num_requests} requests, median {entry.median_response_time} ms, p95 {p95} ms")
    combined = [stats.get(n, "POST") for n in names]
    worst = max((e.get_response_time_percentile(0.95) for e in combined), default=0)
    if not combined or sum(e.num_requests for e in combined) == 0:
        print("FAIL: no /validate requests were made")
        environment.process_exit_code = 1
    elif worst > P95_TARGET_MS or stats.total.fail_ratio > 0.01:
        print(
            f"FAIL: /validate p95 {worst} ms (target {P95_TARGET_MS} ms), failures {stats.total.fail_ratio:.1%}"
        )
        environment.process_exit_code = 1
    else:
        print(f"PASS: /validate p95 {worst} ms, target {P95_TARGET_MS} ms")
