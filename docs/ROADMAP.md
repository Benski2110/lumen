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
- [x] Mentor dashboard: an inbox (To review, Waiting for the student, Approved), plan approval, exchange-course approval, concerns (done 2026-10-23)
- [x] Locust load tests (2026-10-13, docs/LOADTEST.md: p95 15 ms at 50 users)
- [ ] Course offering terms (not in the catalog; need registrar schedules)
- [x] CLE data-use approval: not needed (decided 2026-11-20; Lumen uses public catalogs and invented test data, docs/DATA_PROVENANCE.md)

### Since 2026-10-21 (from the git log)

- 2026-10-21: mentor approval of freshmen's and sophomores' plans; AUI advisors with semester clearance; GPA calculator, a GPA per semester; MTH 2303 as an equivalent (A59).
- 2026-10-22: signed pre-registration form with alternates and a public check; GPA matches the transcript (A62); Ask Lumen moves to a hosted model (Groq) and gets the catalog's regulations and the calendar; its accuracy set (33 questions); new Ask Lumen and sign-in pages; entrance animations on every page.
- 2026-10-23: advisor dashboard and mentor dashboard as inboxes; meetings and emails on deny or send back (A65); a hook that refuses commits with secrets.
- 2026-10-27: Ask Lumen reads the Student Handbook 2026-2027 (A66) and has defences against prompt injection (A67); accuracy set of 55 questions; planner category bar, three Plan settings cards, Apple-style dropdowns; production build for demos; dark mode removed.
- 2026-11-01 to 11-02: required setup page; Profile > Academic information; email verification with a six-digit code (A68); minors with course rules for BBA and the SSAH majors (A69).
- 2026-11-06: our own buttons replace a third-party one; slide-in menu removed; Update transcript and Clear plan in the planner; a withdrawal in a semester still going no longer ends it; BBA 2025-2026 follows the Oct 2025 program sheet (A71); French placement options (A72); BBA internship follows the SSE rule (A73); COM 2301 in the Communication Studies minor (A70).
- 2026-11-10 to 11-11: the next semester to register for skips one under way; credits show earned degree credits beside the transcript's total; new favicon; the planner restarts from the saved plan after a Profile change.
- 2026-11-16 to 11-17: advisor sees GPA, standing and the course load the catalog allows (A74); whole-plan view; Lumen's own confirmation dialog; a mentor cannot approve a plan with errors; new advisor Home.
- 2026-11-21: a provisional BSCSC 2026-2027 edition from the SSE's new chart (A75); audit reference cases from the three BSCSC charts and the BBA program sheet (docs/eval/audit.md).
- 2026-11-20: full test run and an Ask Lumen accuracy rerun (53 of 55; the two misses fixed in the code and rechecked alone, docs/eval/ask-lumen.md); the default signing secret is refused and Docker ports are bound to this machine.
- 2026-12-02: new Lumen mark (a white L with two gold sparks on AUI green) in the top bar, the sign-in page, Ask Lumen, the favicon and the installable-app icons; one shared `components/ui/LogoMark.tsx`.

### What remains of weeks 8 to 10

Decided 2026-11-23: there will be no mentor questionnaire and no Mentor Admin round; Lumen goes with its recorded assumptions (docs/ASSUMPTIONS.md).

- Not done, by decision: mentor evaluation sessions for Ask Lumen and a held-out question set written by mentors (the tooling exists: `eval/run.py --set heldout`, docs in services/recommendations/eval/README.md). Ask Lumen's accuracy is therefore reported on the developer-written 55-question set only (53 of 55 on the last full run), which was used to tune it and is optimistic.
- Audit accuracy against reference sources: done as far as official documents allow (docs/eval/audit.md: 22 cases from the BSCSC charts and the BBA program sheet; 12 agree, the disagreements are listed there for whoever can settle them). No hand-audited plans from mentors or the CLE.
- Final load test and documentation: the final report and a refreshed test report.
