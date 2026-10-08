"""Recommendations service HTTP API."""

from fastapi import FastAPI

app = FastAPI(title="Lumen Recommendations Service", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
