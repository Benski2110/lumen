"""The audit service over REST. The advisor only suggests what the audit engine allows."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import httpx

from recommendations.auth import caller_token
from recommendations.schemas import Plan, TermRef


class AuditUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Candidate:
    code: str
    title: str
    credits: int
    ready: bool
    blockers: list[str]
    take_with: list[str]
    area: str  # requirement group name


@dataclass(frozen=True)
class Issue:
    severity: str
    code: str
    message: str
    course: str | None


class Audit(Protocol):
    def needed(self, plan: Plan, term: TermRef) -> list[Candidate]:
        """Courses the degree still needs, marked ready or not for `term`."""
        ...

    def issues(self, plan: Plan) -> list[Issue]: ...

    def check(self, plan: Plan) -> dict:
        """The audit service's full validation result for the plan."""
        ...

    def course(self, code: str, edition: str) -> dict | None:
        """The course in that catalog edition (title, credits, prereq in words, coreqs), or
        None when the edition has no such course."""
        ...


class HttpAudit:
    def __init__(self, base_url: str, timeout: float = 20.0):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _post(self, path: str, body: dict) -> dict:
        # The audit service answers signed-in accounts only: ask it on the caller's behalf.
        token = caller_token.get()
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            res = httpx.post(
                f"{self.base_url}{path}", json=body, headers=headers, timeout=self.timeout
            )
            res.raise_for_status()
            return res.json()
        except (httpx.HTTPError, ValueError) as e:
            raise AuditUnavailable(f"The audit service did not answer {path}: {e}") from e

    def needed(self, plan: Plan, term: TermRef) -> list[Candidate]:
        data = self._post("/plan/needed", {"plan": plan.model_dump(), "term": term.model_dump()})
        seen: dict[str, Candidate] = {}
        for group in data["groups"]:
            for c in group["courses"]:
                # A course can sit in several groups; keep its first (and ready beats not).
                if c["code"] in seen and (seen[c["code"]].ready or not c["ready"]):
                    continue
                seen[c["code"]] = Candidate(
                    c["code"],
                    c["title"],
                    c["credits"],
                    c["ready"],
                    c["blockers"],
                    c["take_with"],
                    group["name"],
                )
        return list(seen.values())

    def check(self, plan: Plan) -> dict:
        return self._post("/validate", plan.model_dump())

    def course(self, code: str, edition: str) -> dict | None:
        url = f"{self.base_url}/courses/{code}"
        try:
            res = httpx.get(url, params={"catalog_year": edition}, timeout=self.timeout)
            if res.status_code == 404:
                return None
            res.raise_for_status()
            return res.json()
        except (httpx.HTTPError, ValueError) as e:
            raise AuditUnavailable(f"The audit service did not answer /courses: {e}") from e

    def issues(self, plan: Plan) -> list[Issue]:
        data = self.check(plan)
        return [Issue(i["severity"], i["code"], i["message"], i["course"]) for i in data["issues"]]
