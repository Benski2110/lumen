"""Throttles against password guessing and flooding.

In memory, for the one process this service runs as: the counts start again when it restarts. A
sliding window per key: an email address for failed sign-ins, the caller's address for the rest.
Behind the Docker network every browser on this machine shows the same address, which is fine for
one laptop; a hosted deployment would read the real client address from its proxy.
"""

from __future__ import annotations

import math
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

_clock = time.monotonic  # tests replace it


class SlidingLimit:
    """At most `limit` events per `window` seconds for each key."""

    def __init__(self, limit: int, window: float, what: str):
        self.limit, self.window, self.what = limit, window, what
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> deque[float]:
        events = self._events[key]
        while events and now - events[0] >= self.window:
            events.popleft()
        return events

    def check(self, key: str) -> None:
        """Raise 429 (with Retry-After) when the key has used up its allowance."""
        now = _clock()
        events = self._prune(key, now)
        if len(events) >= self.limit:
            wait = max(1, math.ceil(self.window - (now - events[0])))
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"{self.what} Try again in {_wait_text(wait)}.",
                headers={"Retry-After": str(wait)},
            )

    def record(self, key: str) -> None:
        self._events[key].append(_clock())

    def hit(self, key: str) -> None:
        self.check(key)
        self.record(key)

    def clear(self, key: str) -> None:
        self._events.pop(key, None)

    def reset(self) -> None:
        self._events.clear()


def _wait_text(seconds: int) -> str:
    if seconds >= 120:
        return f"{math.ceil(seconds / 60)} minutes"
    return f"{seconds} second{'s' if seconds != 1 else ''}"


# 5 wrong passwords for one email in 15 minutes lock that email (a correct one clears the count):
# the same wording whether or not the email exists, so it cannot be probed.
LOGIN_FAILURES = SlidingLimit(5, 15 * 60, "Too many sign-in attempts.")
# The per-address limits can be raised for the browser checks, which sign up dozens of throwaway
# accounts from one address (see .claude/skills/ui-check/SKILL.md); the defaults are the real ones.
LOGIN_RATE = SlidingLimit(
    int(os.environ.get("LUMEN_LOGIN_PER_MINUTE", "20")), 60, "Too many sign-in attempts."
)
REGISTER_RATE = SlidingLimit(
    int(os.environ.get("LUMEN_REGISTER_PER_HOUR", "10")),
    60 * 60,
    "Too many sign-ups from this device.",
)
FORM_RATE = SlidingLimit(30, 60, "Too many requests.")

ALL = (LOGIN_FAILURES, LOGIN_RATE, REGISTER_RATE, FORM_RATE)


def client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def reset_all() -> None:
    for limit in ALL:
        limit.reset()
