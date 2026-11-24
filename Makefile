SERVICES := audit users recommendations

.PHONY: test lint fmt up down audit-dev web-dev web web-share share loadtest eval-ask eval-audit hooks

test:  ## Run every service's tests
	@for s in $(SERVICES); do echo "== $$s"; (cd services/$$s && uv run pytest -q) || exit 1; done
	@echo "== frontend"; cd frontend && npm test --silent

lint:
	@for s in $(SERVICES); do (cd services/$$s && uv run ruff check . && uv run ruff format --check .) || exit 1; done
	cd frontend && npm run lint

fmt:
	@for s in $(SERVICES); do (cd services/$$s && uv run ruff format . && uv run ruff check --fix .); done

up:    ## Start the full stack in Docker
	docker compose up --build

down:
	docker compose down

audit-dev:  ## Run the audit service locally with reload on :8001
	cd services/audit && uv run uvicorn audit.api:app --reload --port 8001

web-dev:    ## Run the Next.js dev server on :3000
	cd frontend && npm run dev

web:        ## Production build of the web app on :3000: smoother than web-dev (use it for demos)
	cd frontend && npm run build && npm run start

web-share:  ## Production build that reaches the services through the site's own address (for `make share`)
	cd frontend && NEXT_PUBLIC_AUDIT_URL=/svc/audit NEXT_PUBLIC_USERS_URL=/svc/users NEXT_PUBLIC_RECOMMENDATIONS_URL=/svc/recommendations npm run build && npm run start

share:      ## A temporary public https link to the site on :3000 (cloudflared); run `make web-share` first. Ctrl+C closes it
	cloudflared tunnel --url http://localhost:3000

loadtest:   ## Locust: 50 mentors for 2 minutes against the audit service (p95 target 200 ms)
	mkdir -p loadtests/results
	uv run --with locust locust -f loadtests/locustfile.py --host $${AUDIT_URL:-http://localhost:8001} \
		--headless -u $${USERS:-50} -r 10 -t $${TIME:-2m} --csv loadtests/results/run --only-summary

eval-ask:   ## Ask Lumen accuracy set against the running stack (spends free-tier requests)
	cd services/recommendations && uv run python eval/run.py

eval-audit: ## Audit engine against reference cases (services/audit/eval); writes docs/eval/audit.md
	cd services/audit && uv run python eval/run.py

hooks:      ## Refuse commits that would publish a secret (.env files, API keys)
	git config core.hooksPath scripts/git-hooks
