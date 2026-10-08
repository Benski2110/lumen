# 0001 — Technology stack

Date: 2026-10-08 · Status: accepted

Resolves the "to be selected" items in proposal §4.4.

| Area | Choice | Reason |
|---|---|---|
| Backend | FastAPI, Pydantic v2, Python 3.12, uv | As proposed; OpenAPI docs come for free |
| Constraint solver | OR-Tools CP-SAT | Optimizes (credit balance, earliest graduation), not only satisfies; much faster than python-constraint |
| Vector store | pgvector in the existing Postgres | One less service to run; enough for a catalog-sized corpus |
| Embeddings | Local sentence-transformers model | No per-call cost; runs offline |
| LLM | Hosted API, with Ollama as the local fallback | Matches the risk-table mitigation; keep it behind one interface |
| Auth | Local accounts, JWT issued by the users service; roles student/mentor | No dependency on AUI SSO; SSO can be added later |
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind, TanStack Query, dnd-kit | Standard stack; dnd-kit for the drag-and-drop term planner |
| License | To be chosen (MIT suggested) | |
