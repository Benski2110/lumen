"""Redis cache for validation results.

Validation is a pure function of the catalog and the plan, so a result is keyed by a digest
of both. Redis is an optimisation only: if it is unconfigured or unreachable, every call
falls through to the validator.
"""

from __future__ import annotations

import hashlib
import logging

import redis

from audit.schemas import Plan, ValidationResult

log = logging.getLogger("audit.cache")

KEY_PREFIX = "lumen:audit:validate:v1"
DEFAULT_TTL = 3600


class ValidationCache:
    def __init__(self, client: redis.Redis | None, catalog_digest: str, ttl: int = DEFAULT_TTL):
        self._client = client
        self._digest = catalog_digest
        self._ttl = ttl

    @classmethod
    def from_url(cls, url: str | None, catalog_digest: str, ttl: int = DEFAULT_TTL):
        client = None
        if url:
            client = redis.Redis.from_url(url, socket_timeout=0.25, socket_connect_timeout=0.25)
        return cls(client, catalog_digest, ttl)

    def key(self, plan: Plan) -> str:
        body = plan.model_dump_json(exclude_defaults=False)
        return f"{KEY_PREFIX}:{self._digest}:{hashlib.sha256(body.encode()).hexdigest()}"

    def get(self, plan: Plan) -> ValidationResult | None:
        if self._client is None:
            return None
        try:
            raw = self._client.get(self.key(plan))
            return ValidationResult.model_validate_json(raw) if raw else None
        except (redis.RedisError, ValueError) as e:
            log.warning("validation cache read failed: %s", e)
            return None

    def set(self, plan: Plan, result: ValidationResult) -> None:
        if self._client is None:
            return
        try:
            self._client.set(self.key(plan), result.model_dump_json(), ex=self._ttl)
        except redis.RedisError as e:
            log.warning("validation cache write failed: %s", e)

    def ping(self) -> bool | None:
        """True/False if Redis is configured and up/down, None if not configured."""
        if self._client is None:
            return None
        try:
            return bool(self._client.ping())
        except redis.RedisError:
            return False
