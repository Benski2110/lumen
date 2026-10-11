"""Audit service HTTP API."""

from __future__ import annotations

import hashlib
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from audit.cache import ValidationCache
from audit.catalog import TERMS, Catalog, load_catalog
from audit.needed import needed_courses
from audit.planner import PlannerError, PlanOptions, solve_plan
from audit.requirements import describe
from audit.schemas import (
    CourseOut,
    DegreeOut,
    NeededRequest,
    NeededResult,
    Plan,
    PlanOptionsIn,
    PlanRequest,
    PlanResult,
    SpecializationOut,
    ValidationResult,
    WhatIfRequest,
    WhatIfResult,
)
from audit.validator import validate_plan
from audit.whatif import run_whatif


def catalog_path() -> Path:
    """LUMEN_CATALOG if set (Docker), else the repo's data/catalog when run from source."""
    if env := os.environ.get("LUMEN_CATALOG"):
        return Path(env)
    return Path(__file__).resolve().parents[4] / "data" / "catalog" / "bscsc.yaml"


@asynccontextmanager
async def lifespan(app: FastAPI):
    path = catalog_path()
    app.state.catalog = load_catalog(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
    app.state.cache = ValidationCache.from_url(os.environ.get("REDIS_URL"), digest)
    yield


app = FastAPI(title="Lumen Audit Service", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("LUMEN_CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["X-Cache"],
)


def _catalog(request: Request) -> Catalog:
    return request.app.state.catalog


@app.get("/health")
def health(request: Request) -> dict:
    catalog = _catalog(request)
    redis_up = request.app.state.cache.ping()
    return {
        "status": "ok",
        "catalog_year": catalog.year,
        "courses": len(catalog.courses),
        "cache": {None: "disabled", True: "up", False: "down"}[redis_up],
    }


@app.get("/courses", response_model=list[CourseOut])
def list_courses(request: Request) -> list[CourseOut]:
    return [_course_out(c) for c in _catalog(request).courses.values()]


@app.get("/courses/{code}", response_model=CourseOut)
def get_course(code: str, request: Request) -> CourseOut:
    course = _catalog(request).courses.get(code.upper())
    if course is None:
        raise HTTPException(404, f"Course {code} not found")
    return _course_out(course)


@app.get("/degrees", response_model=list[DegreeOut])
def list_degrees(request: Request) -> list[DegreeOut]:
    return [
        DegreeOut(
            code=d.code,
            title=d.title,
            min_credits=d.min_credits,
            specializations=[
                SpecializationOut(code=s.code, title=s.title) for s in d.specializations.values()
            ],
        )
        for d in _catalog(request).degrees.values()
    ]


@app.post("/validate", response_model=ValidationResult)
def validate(plan: Plan, request: Request, response: Response) -> ValidationResult:
    cache: ValidationCache = request.app.state.cache
    if (cached := cache.get(plan)) is not None:
        response.headers["X-Cache"] = "HIT"
        return cached
    result = validate_plan(_catalog(request), plan)
    cache.set(plan, result)
    response.headers["X-Cache"] = "MISS"
    return result


@app.post("/plan/needed", response_model=NeededResult)
def needed(body: NeededRequest, request: Request) -> NeededResult:
    """Unsatisfied requirements with their courses, each marked ready or not for `term`."""
    try:
        return needed_courses(_catalog(request), body.plan, body.term)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.post("/plan/generate", response_model=PlanResult)
def generate_plan(body: PlanRequest, request: Request) -> PlanResult:
    """Build a full plan from scratch; any planned terms in the request are ignored."""
    plan = body.plan.model_copy(update={"terms": []})
    return _planning(lambda: solve_plan(_catalog(request), plan, _options(body.options)))


@app.post("/plan/repair", response_model=PlanResult)
def repair_plan(body: PlanRequest, request: Request) -> PlanResult:
    """Fix and complete the planned terms while moving as little as possible."""
    return _planning(lambda: solve_plan(_catalog(request), body.plan, _options(body.options)))


@app.post("/plan/whatif", response_model=WhatIfResult)
def whatif(body: WhatIfRequest, request: Request) -> WhatIfResult:
    return _planning(
        lambda: run_whatif(_catalog(request), body.plan, body.changes, _options(body.options))
    )


def _options(opts: PlanOptionsIn) -> PlanOptions:
    return PlanOptions(
        start=(opts.start.year, opts.start.term) if opts.start else None,
        max_terms=opts.max_terms,
        allow_summer=opts.allow_summer,
        overload=opts.overload,
        time_limit=opts.time_limit,
        complete=opts.complete,
    )


def _planning(run):
    try:
        return run()
    except PlannerError as e:
        raise HTTPException(422, str(e)) from None


def _course_out(course) -> CourseOut:
    return CourseOut(
        code=course.code,
        title=course.title,
        credits=course.credits,
        offered=[t for t in TERMS if t in course.offered],
        prereq=describe(course.prereq) if course.prereq else None,
        coreqs=list(course.coreqs),
    )
