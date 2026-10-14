"""Recommendations service HTTP API."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from recommendations import config
from recommendations.advisor import Advisor
from recommendations.audit_client import AuditUnavailable, HttpAudit
from recommendations.corpus import load_corpus
from recommendations.embeddings import FastEmbedder
from recommendations.llm import OllamaLLM
from recommendations.schemas import AdviseRequest, AdviseResponse, Status
from recommendations.store import PgVectorStore, make_engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Tests install their own advisor before startup.
    if getattr(app.state, "advisor", None) is None:
        embedder = FastEmbedder(config.embed_model())
        store = PgVectorStore(make_engine(config.database_url()))
        store.sync(load_corpus(config.data_dir(), config.catalog_edition()), embedder)
        llm = OllamaLLM(
            config.ollama_url(), config.ollama_model(), keep_alive=config.ollama_keep_alive()
        )
        app.state.advisor = Advisor(store, embedder, llm, HttpAudit(config.audit_url()))
    yield


app = FastAPI(title="Lumen Recommendations Service", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("LUMEN_CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _advisor(request: Request) -> Advisor:
    return request.app.state.advisor


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/status", response_model=Status)
def status(request: Request) -> Status:
    advisor = _advisor(request)
    available = getattr(advisor.llm, "available", lambda: True)()
    return Status(
        chunks=advisor.store.count(),
        embed_model=config.embed_model(),
        llm_model=getattr(advisor.llm, "model", type(advisor.llm).__name__),
        llm_available=available,
    )


@app.post("/advise", response_model=AdviseResponse)
def advise(body: AdviseRequest, request: Request) -> AdviseResponse:
    try:
        return _advisor(request).advise(body)
    except AuditUnavailable as e:
        raise HTTPException(503, str(e)) from e
