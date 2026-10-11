---
name: api-change
description: Change the Lumen audit service's HTTP API (request/response models or endpoints) and keep the TypeScript client in sync. Use when editing services/audit/src/audit/schemas.py or api.py, or frontend/src/lib/audit.ts.
---

# Change the audit API

The frontend client `frontend/src/lib/audit.ts` mirrors
`services/audit/src/audit/schemas.py` by hand. They must stay in sync.

1. Change `schemas.py` (Pydantic models) and `api.py` (FastAPI routes). Planner input
   errors raise `PlannerError`, which `api.py` turns into a 422 with a readable
   `detail`. The engine modules stay free of web and DB imports; only `api.py` uses
   FastAPI.
2. Mirror every changed model and endpoint in `audit.ts`: same field names
   (snake_case), optional fields as `?`, `Literal` as string unions, and a function for
   each new endpoint using `request<T>()`.
3. Add or extend a test in `services/audit/tests/test_api.py` (uses `TestClient` from
   httpx2; planning tests point `LUMEN_CATALOG` at the sample fixture).
4. Verify:
   - `cd services/audit && uv run pytest -q`
   - `cd frontend && npx tsc --noEmit`
   - For a quick manual check, `make audit-dev` and open http://localhost:8001/docs.
5. Update the endpoint list in CLAUDE.md ("Audit service layout") if routes changed,
   then ship with the `ship` skill.
