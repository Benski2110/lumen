"""Settings read from the environment."""

import os
from pathlib import Path

CATALOG_NAME = "AUI Academic Catalog 2024-2025"


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "postgresql://lumen:lumen@localhost:5432/lumen")
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


def audit_url() -> str:
    return os.environ.get("AUDIT_URL", "http://localhost:8001")


def ollama_url() -> str:
    return os.environ.get("OLLAMA_URL", "http://localhost:11434")


def ollama_model() -> str:
    return os.environ.get("OLLAMA_MODEL", "llama3.2:3b")


def ollama_keep_alive() -> str | None:
    """How long Ollama keeps the model in memory after answering ("30s", "0" to unload at
    once); unset leaves Ollama's default (5 minutes). Short on a laptop with little memory."""
    return os.environ.get("OLLAMA_KEEP_ALIVE") or None


def embed_model() -> str:
    return os.environ.get("EMBED_MODEL", "BAAI/bge-small-en-v1.5")


def data_dir() -> Path:
    """LUMEN_DATA if set (Docker), else the repo's data/ when run from source."""
    if env := os.environ.get("LUMEN_DATA"):
        return Path(env)
    return Path(__file__).resolve().parents[4] / "data"


def catalog_edition() -> str:
    """The catalog edition whose course descriptions the advisor searches."""
    return os.environ.get("CATALOG_EDITION", "2023-2025")
