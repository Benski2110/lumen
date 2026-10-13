FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.12 /uv /usr/local/bin/uv

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY src ./src
RUN uv sync --frozen --no-dev

EXPOSE 8000
# Several worker processes, so a long solver request (What-If, Suggest) cannot hold up the
# quick plan checks queued behind it (load test, docs/LOADTEST.md).
ENV AUDIT_WORKERS=4
CMD ["sh", "-c", "exec uv run --no-sync uvicorn audit.api:app --host 0.0.0.0 --port 8000 --workers ${AUDIT_WORKERS}"]
