"""User Management service HTTP API."""

from fastapi import FastAPI

app = FastAPI(title="Lumen User Management Service", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
