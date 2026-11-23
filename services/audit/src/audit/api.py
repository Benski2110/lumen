"""Audit service HTTP API."""

from __future__ import annotations

import hashlib
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from audit.auth import check_secret, require_account
from audit.cache import ValidationCache
from audit.catalog import TERMS, Catalog, CatalogSet, UnknownCatalog, load_catalogs
from audit.needed import needed_courses
from audit.planner import PlannerError, PlanOptions, solve_plan
from audit.requirements import describe
from audit.schemas import (
    CatalogOut,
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
    """LUMEN_CATALOG if set (Docker): a folder of catalog editions, one edition folder or one
    file. Else the repo's data/catalog when run from source."""
    if env := os.environ.get("LUMEN_CATALOG"):
        return Path(env)
    return Path(__file__).resolve().parents[4] / "data" / "catalog"


def _digest(path: Path) -> str:
    """A fingerprint of every catalog file, so cached results go stale when a rule changes."""
    files = sorted(path.rglob("*.yaml")) if path.is_dir() else [path]
    h = hashlib.sha256()
    for f in files:
        h.update(f.name.encode())
        h.update(f.read_bytes())
    return h.hexdigest()[:16]


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_secret()
    path = catalog_path()
    app.state.catalogs = load_catalogs(path)
    app.state.cache = ValidationCache.from_url(os.environ.get("REDIS_URL"), _digest(path))
    yield


app = FastAPI(title="Lumen Audit Service", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("LUMEN_CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["X-Cache"],
)


def _catalog(request: Request, year: str | None = None) -> Catalog:
    """The edition a request is about; no year means the oldest (plans saved before editions)."""
    catalogs: CatalogSet = request.app.state.catalogs
    try:
        return catalogs.get(year)
    except UnknownCatalog as e:
        raise HTTPException(422, str(e)) from None


@app.get("/health")
def health(request: Request) -> dict:
    catalogs: CatalogSet = request.app.state.catalogs
    catalog = catalogs.default
    redis_up = request.app.state.cache.ping()
    return {
        "status": "ok",
        "catalog_year": catalog.year,
        "catalog_years": catalogs.years,
        "courses": len(catalog.courses),
        "cache": {None: "disabled", True: "up", False: "down"}[redis_up],
    }


@app.get("/catalogs", response_model=list[CatalogOut])
def list_catalogs(request: Request) -> list[CatalogOut]:
    """The catalog editions, oldest first, with the first-year entry years each one covers."""
    catalogs: CatalogSet = request.app.state.catalogs
    return [
        CatalogOut(
            year=c.year,
            entry_years=list(c.entry_years),
            provisional=c.provisional,
            degrees=_degrees_out(c),
        )
        for c in catalogs.editions.values()
    ]


@app.get("/courses", response_model=list[CourseOut])
def list_courses(request: Request, catalog_year: str | None = None) -> list[CourseOut]:
    return [_course_out(c) for c in _catalog(request, catalog_year).courses.values()]


@app.get("/courses/{code}", response_model=CourseOut)
def get_course(code: str, request: Request, catalog_year: str | None = None) -> CourseOut:
    course = _catalog(request, catalog_year).courses.get(code.upper())
    if course is None:
        raise HTTPException(404, f"Course {code} not found")
    return _course_out(course)


def _degrees_out(catalog: Catalog) -> list[DegreeOut]:
    return [
        DegreeOut(
            code=d.code,
            title=d.title,
            min_credits=d.min_credits,
            specializations=[
                SpecializationOut(
                    code=s.code,
                    title=s.title,
                    required=[c for g in s.groups if g.kind == "all" for c in g.courses],
                )
                for s in d.specializations.values()
            ],
            specialization_label=d.specialization_label,
            minors=list(d.minors),
            minor_required=d.minor_required,
            internship=d.internship,
            capstone=d.capstone,
        )
        for d in catalog.degrees.values()
    ]


@app.get("/degrees", response_model=list[DegreeOut])
def list_degrees(request: Request, catalog_year: str | None = None) -> list[DegreeOut]:
    return _degrees_out(_catalog(request, catalog_year))


@app.post("/validate", response_model=ValidationResult, dependencies=[Depends(require_account)])
def validate(plan: Plan, request: Request, response: Response) -> ValidationResult:
    cache: ValidationCache = request.app.state.cache
    if (cached := cache.get(plan)) is not None:
        response.headers["X-Cache"] = "HIT"
        return cached
    result = validate_plan(_catalog(request, plan.catalog_year), plan)
    cache.set(plan, result)
    response.headers["X-Cache"] = "MISS"
    return result


@app.post("/plan/needed", response_model=NeededResult, dependencies=[Depends(require_account)])
def needed(body: NeededRequest, request: Request) -> NeededResult:
    """Unsatisfied requirements with their courses, each marked ready or not for `term`."""
    try:
        return needed_courses(_catalog(request, body.plan.catalog_year), body.plan, body.term)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.post("/plan/generate", response_model=PlanResult, dependencies=[Depends(require_account)])
def generate_plan(body: PlanRequest, request: Request) -> PlanResult:
    """Build a full plan from scratch; any planned terms in the request are ignored."""
    plan = body.plan.model_copy(update={"terms": []})
    catalog = _catalog(request, plan.catalog_year)
    return _planning(lambda: solve_plan(catalog, plan, _options(body.options)))


@app.post("/plan/repair", response_model=PlanResult, dependencies=[Depends(require_account)])
def repair_plan(body: PlanRequest, request: Request) -> PlanResult:
    """Fix and complete the planned terms while moving as little as possible."""
    catalog = _catalog(request, body.plan.catalog_year)
    return _planning(lambda: solve_plan(catalog, body.plan, _options(body.options)))


@app.post("/plan/whatif", response_model=WhatIfResult, dependencies=[Depends(require_account)])
def whatif(body: WhatIfRequest, request: Request) -> WhatIfResult:
    catalog = _catalog(request, body.plan.catalog_year)
    return _planning(lambda: run_whatif(catalog, body.plan, body.changes, _options(body.options)))


def _options(opts: PlanOptionsIn) -> PlanOptions:
    return PlanOptions(
        start=(opts.start.year, opts.start.term) if opts.start else None,
        max_terms=opts.max_terms,
        allow_summer=opts.allow_summer,
        overload=opts.overload,
        time_limit=opts.time_limit,
        complete=opts.complete,
        freeze=frozenset((t.year, t.term) for t in opts.freeze),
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
        degree_credit=course.degree_credit,
    )
