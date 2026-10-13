# Lumen

AI-assisted degree planning for Al Akhawayn University peer mentors (CLE).
Covers the B.Sc. in Computer Science (BSCSC) and all five of its specializations:
Advanced Computer Science, Artificial Intelligence, Big Data Analytics,
Computer Systems and Software Engineering. Capstone project, Fall 2026.

Lumen checks a student's multi-term plan against the course catalog: prerequisites
(including OR alternatives, minimum grades and concurrent enrollment), corequisites,
course-offering patterns, credit loads and degree core requirements. All output is
advisory and must be confirmed with an official AUI advisor.

## Layout

```
data/catalog/        Course catalog and degree rules (YAML) — the source of truth
services/audit/      Knowledge graph + rule validation + plan generation (FastAPI)
services/users/      Accounts, student/mentor roles, JWT auth (FastAPI)
services/recommendations/  RAG advisor, filtered through the audit service (FastAPI)
frontend/            Next.js planner and mentor dashboard
infra/               Database init and other infrastructure
loadtests/           Locust scenarios
docs/                Roadmap, assumptions, data provenance, decision records
```

## Prerequisites

- [uv](https://docs.astral.sh/uv/) (manages Python 3.12 for you)
- Node.js 20+
- Docker (OrbStack or Docker Desktop) for the full stack

## Running locally

```bash
make test          # all backend tests
make audit-dev     # audit API on http://localhost:8001  (docs at /docs)
make web-dev       # frontend on http://localhost:3000
make up            # full stack in Docker: Postgres, Redis and all services
```

Service ports under Docker: audit 8001, users 8002, recommendations 8003,
Postgres 5432, Redis 6379.

## Catalog format

One folder per catalog edition, `data/catalog/<edition>/`: `courses.yaml` (every course; see
its header for the sources and syntax) and `programs/<code>.yaml` (one degree each). The
2023-2025 edition has the BSCSC degree (134 SCH) with all five specializations,
transcribed from the AUI Academic Catalog 2024-2025. Interpretations of unclear rules are in
[`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md).
