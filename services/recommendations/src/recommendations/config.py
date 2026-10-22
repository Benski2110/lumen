"""Settings read from the environment."""

import os
from pathlib import Path

CATALOG_NAME = "AUI Academic Catalog 2024-2025"


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "postgresql://lumen:lumen@localhost:5432/lumen")
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


def audit_url() -> str:
    return os.environ.get("AUDIT_URL", "http://localhost:8001")


def llm_url() -> str:
    """Base URL of an OpenAI-compatible chat API (Groq's free tier by default)."""
    return os.environ.get("LLM_URL", "https://api.groq.com/openai/v1")


def llm_model() -> str:
    return os.environ.get("LLM_MODEL", "openai/gpt-oss-120b")


def llm_api_key() -> str | None:
    """The provider's key; unset means no model, and the advisor answers from retrieval."""
    return os.environ.get("LLM_API_KEY") or None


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
