# Roadmap (revised 2026-10-08)

The proposal planned development from mid-June 2026. Work started on 2026-10-08,
so the four phases are compressed into ~10 weeks. Core scope is unchanged; the order
puts the audit engine first because everything else depends on it.

| Weeks | Dates | Work | Proposal phase |
|---|---|---|---|
| 1–2 | Oct 8 – Oct 21 | Real BSCS catalog in YAML; data-approval request to CLE; extend validator (electives, credit rules) | 1 |
| 3 | Oct 22 – Oct 28 | Stage 2: OR-Tools CP-SAT plan generation and repair; What-If endpoint; Redis cache | 1 |
| 4–5 | Oct 29 – Nov 11 | Users service (accounts, roles, JWT); Next.js planner with drag-and-drop and live validation | 2 |
| 6–7 | Nov 12 – Nov 25 | Recommendations: pgvector ingestion, RAG with citations, audit-filtered output; mentor dashboard | 2–3 |
| 8 | Nov 26 – Dec 2 | Mentor evaluation sessions; audit correctness vs. CLE reference audits | 3 |
| 9–10 | Dec 3 – Dec 16 | Locust load tests (p95 ≤ 200 ms validation); fixes; documentation | 4 |

Stretch (only if on schedule): real-time student/mentor plan sync.

## Status

- [x] Repository, three service skeletons, Docker Compose, Next.js app
- [x] Audit engine v0: catalog loader, AND/OR prerequisite trees, cycle check, plan validator, API
- [x] Real BSCSC catalog data (2024-2025 catalog; see docs/ASSUMPTIONS.md, 30 entries)
- [x] Audit stage 2: CP-SAT plan generation, repair and What-If, with API (done 2026-10-09, ahead of week 3)
- [x] Redis cache for validation results (done 2026-10-11: `/validate` only, 1 h TTL, falls back to the validator if Redis is down)
- [x] `/plan/needed`, fix-only repair, A+/W grades (done 2026-10-11)
- [x] Next.js planner, manual by design: Still needed list, per-semester suggestions, drag-and-drop, live validation, Completed column, What-If (done 2026-10-11, ahead of weeks 4–5)
- [x] Frontend redesign after the user's draft: Home (animated hero, scroll-driven degree animation), staggered menu, dark mode (removed 2026-10-27 at the user's request), planner dashboard; GSAP + Lenis + React Bits (done 2026-10-11; UI design wrapped up for now)
- [x] Users service (accounts, student/mentor roles with invite code, JWT, saved plans) and frontend login, Profile and plan saving (done 2026-10-13, ahead of weeks 4–5)
- [x] Recommendations service (pgvector, RAG with catalog-page citations, audit-filtered, Ollama with retrieval fallback) and Advisor tab in the planner (done 2026-10-13, ahead of weeks 6–7)
- [x] Transcript import (PDF read in the browser; completed, in-progress and outside-catalog courses; done 2026-10-13, so current students can use the planner, not only new ones)
- [x] Multi-program, multi-edition foundation (catalog editions, `/catalogs`, Catalog and Program selects; done 2026-10-13). Data to add: BSCSC 2025-2026, BSGE, BSRESE, BSEMS (2023-2025 and 2025-2026), then Communication Studies and Business Administration
- [x] Catalog 2025-2026: BSCSC (six specializations), BSEMS, BSGE, BSRESE (done 2026-10-13)
- [x] BSEMS, BSGE, BSRESE for 2023-2025 (done 2026-10-13)
- [x] SSAH bachelor's programs, 2025-2026 edition: Communication Studies, International Studies, Environmental Studies and Sustainability, Human Resources Development, Psychology, Territorial Planning and Management (done 2026-10-19; A50, A51)
- [x] SSAH programs in the 2023-2025 edition (done 2026-10-19; A52)
- [x] Bachelor of Business Administration (BBA), both editions: nine concentrations in 2025-2026, six in 2023-2025 (done 2026-10-21; A57, A58)
- [ ] Business Administration (tables or booklets)
- [ ] Mentor dashboard
- [x] Locust load tests (2026-10-13, docs/LOADTEST.md: p95 15 ms at 50 users)
- [ ] Course offering terms (not in the catalog; need registrar schedules)
- [ ] CLE data-use approval (docs/DATA_PROVENANCE.md)
