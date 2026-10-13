SERVICES := audit users recommendations

.PHONY: test lint fmt up down audit-dev web-dev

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
