"""Recommendations service HTTP API."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from recommendations import config
from recommendations.advisor import Advisor
from recommendations.audit_client import AuditUnavailable, HttpAudit
from recommendations.auth import check_secret, limit_requests
from recommendations.chat import chat
from recommendations.corpus import load_corpus, load_library
from recommendations.embeddings import FastEmbedder
from recommendations.llm import HostedLLM
from recommendations.schemas import (
    AdviseRequest,
    AdviseResponse,
    ChatRequest,
    ChatResponse,
    Status,
)
from recommendations.store import PgVectorStore, make_engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_secret()
    # Tests install their own advisor before startup.
    if getattr(app.state, "advisor", None) is None:
        embedder = FastEmbedder(config.embed_model())
        store = PgVectorStore(make_engine(config.database_url()))
        store.sync(load_corpus(config.data_dir()), embedder)
        llm = HostedLLM(config.llm_url(), config.llm_model(), config.llm_api_key())
        library = load_library(config.data_dir())
        app.state.advisor = Advisor(store, embedder, llm, HttpAudit(config.audit_url()), library)
    yield


app = FastAPI(title="Lumen Recommendations Service", version="0.2.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def _invalid_request(request: Request, exc: RequestValidationError):
    """A 422 as FastAPI answers it, but with the failing fields logged: where and what kind of
    error, never the values (they can hold a student's plan or question)."""
    found = exc.errors()[:8]
    where = "; ".join(f"{'.'.join(str(p) for p in e['loc'])} ({e['type']})" for e in found)
    logging.getLogger("uvicorn.error").warning("422 on %s: %s", request.url.path, where)
    return await request_validation_exception_handler(request, exc)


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


@app.post("/advise", response_model=AdviseResponse, dependencies=[Depends(limit_requests)])
def advise(body: AdviseRequest, request: Request) -> AdviseResponse:
    try:
        return _advisor(request).advise(body)
    except AuditUnavailable as e:
        raise HTTPException(503, str(e)) from e


@app.post("/chat", response_model=ChatResponse, dependencies=[Depends(limit_requests)])
def advisor_chat(body: ChatRequest, request: Request) -> ChatResponse:
    """The student's conversation with the advisor about their plan and concerns."""
    if body.messages[-1].role != "student":
        raise HTTPException(422, "The last message must be the student's")
    a = _advisor(request)
    return chat(body, a.store, a.embedder, a.llm, a.audit, a.library)
