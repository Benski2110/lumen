# Lumen

AI-assisted degree planning for Al Akhawayn University (AUI) peer mentors (CLE), their students
and AUI advisors. Capstone project, Fall 2026.

**Programs**, each in two catalog editions (2023-2025 and 2025-2026): the B.Sc. in Computer Science
(BSCSC, with its specializations: five in 2023-2025, six in 2025-2026), Engineering and Management
Science (BSEMS), General Engineering (BSGE), Renewable Energy Systems Engineering (BSRESE), the
School of Humanities, Arts and Social Sciences bachelor's programs (Communication Studies, International
Studies, Environmental Studies and Sustainability, Human Resources Development, Psychology, Territorial
Planning and Management) and the Bachelor of Business Administration (BBA, with its concentrations).
Minors have their own course rules for BBA and the SSAH majors.

**Three roles:** a student plans their degree; a peer mentor checks and approves the plans of freshmen and
sophomores; an AUI advisor sees each student's GPA, standing and plan, and approves or denies the
pre-registration form (a signed PDF with a code and QR that anyone can check on the public `/verify` page).

Lumen checks a student's multi-semester plan against the course catalog: prerequisites
(including OR alternatives, minimum grades and concurrent enrollment), corequisites, credit loads and
degree requirements. A student can import their AUI unofficial transcript (read in the browser; nothing is
uploaded). **Ask Lumen** answers questions about the plan, the catalog's regulations, the academic calendar
and the Student Handbook, using a hosted model that can only explain: every course it suggests is
re-checked by the audit service. All output is advisory and must be confirmed with an official AUI advisor.

## Layout

```
data/catalog/        Course catalog and degree rules (YAML) — the source of truth
services/audit/      Knowledge graph + rule validation + plan generation (FastAPI)
services/users/      Accounts, roles, JWT auth, saved plans, mentor and advisor workflows, mail (FastAPI)
services/recommendations/  Ask Lumen: retrieval plus a hosted model, filtered through the audit service (FastAPI)
frontend/            Next.js: planner, Ask Lumen, mentor dashboard, advisor dashboard (/advising)
infra/               Database init and other infrastructure
loadtests/           Locust scenarios
docs/                Roadmap, assumptions, data provenance, decision records
```

## Prerequisites

- [uv](https://docs.astral.sh/uv/) (manages Python 3.12 for you)
- Node.js 20+
- Docker (OrbStack or Docker Desktop) for the full stack

## Running locally

Before the first run, copy `.env.example` to `.env` and give `JWT_SECRET` a value of your own
(`openssl rand -hex 32`). The users service refuses to start on the published default, because
anyone who can read the code could then sign in as any account. Give `POSTGRES_PASSWORD` a value too
(`openssl rand -hex 24`). The database only takes it when its data volume is first created: for a
database that already exists, change its stored password to match before restarting the services:

```bash
docker compose exec -T postgres psql -U lumen -d lumen \
  -c "ALTER USER lumen PASSWORD '$(sed -n 's/^POSTGRES_PASSWORD=//p' .env)'"
docker compose up -d --force-recreate postgres users audit recommendations
```

To run the database tests of Ask Lumen on the host, export the password first (`set -a; source .env; set +a`).

```bash
make test          # every service's tests, then the frontend's
make lint          # ruff and eslint
make up            # full stack in Docker: Postgres, Redis, Mailpit and the three services
make web           # production build of the website on http://localhost:3000 (use this for demos)
make web-dev       # the same site as a dev server (slower)
make audit-dev     # audit API on http://localhost:8001  (docs at /docs)
make eval-ask      # Ask Lumen's accuracy set (spends the hosted model's free daily allowance)
```

`.env` (git-ignored) holds `JWT_SECRET`, the mentor and advisor sign-up codes and the model's key; see
`.env.example`. After changing a service's code, rebuild it with `docker compose up -d --build <service>`.

Service ports under Docker: audit 8001, users 8002, recommendations 8003, Postgres 5432, Redis 6379,
Mailpit 8025 (the test inbox); the website is on 3000. The Docker ports answer on this machine only
(`127.0.0.1`), by design.

## Ask Lumen on a phone

`/ask` is Ask Lumen on its own (its own sign-in at `/ask/login`, no planner links) and can be added to a
phone's home screen. A phone cannot reach the services on `localhost`, so for a demo:

```bash
docker compose up -d postgres redis users audit recommendations
make web-share   # production build; the browser reaches the services through the site's own /svc/... address
make share       # in another terminal: a temporary public https link (cloudflared); Ctrl+C closes it
```

Open the link's `/ask` on the phone. The link is public while it runs (sign-in, lockout and rate limits
still apply, and the per-address limits are shared by everyone using it): use it for a demo only. Go back
to the normal build with `make web`. The Docker ports stay bound to this machine.

## Catalog format

One folder per catalog edition, `data/catalog/<edition>/`: `courses.yaml` (every course, generated from the
catalog PDF by `scripts/build_catalog.py`), `overrides.yaml` (hand additions and equivalents),
`descriptions.yaml`, `minors.yaml`, and `programs/<code>.yaml` (one degree each, transcribed by hand).
The 2025-2026 edition also has `regulations.yaml` (the catalog's academic regulations, for Ask Lumen).
Beside them, `data/calendar/` holds the academic calendar and `data/handbook/` the Student Handbook,
both read by Ask Lumen. Interpretations of unclear rules are in
[`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md); where each dataset comes from is in
[`docs/DATA_PROVENANCE.md`](docs/DATA_PROVENANCE.md).
