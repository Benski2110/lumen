"""Audit service HTTP API."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from audit.catalog import TERMS, Catalog, load_catalog
from audit.requirements import describe
from audit.schemas import CourseOut, DegreeOut, Plan, SpecializationOut, ValidationResult
from audit.validator import validate_plan


def catalog_path() -> Path:
    """LUMEN_CATALOG if set (Docker), else the repo's data/catalog when run from source."""
    if env := os.environ.get("LUMEN_CATALOG"):
        return Path(env)
    return Path(__file__).resolve().parents[4] / "data" / "catalog" / "bscsc.yaml"


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.catalog = load_catalog(catalog_path())
    yield


app = FastAPI(title="Lumen Audit Service", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("LUMEN_CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _catalog(request: Request) -> Catalog:
    return request.app.state.catalog


@app.get("/health")
def health(request: Request) -> dict:
    catalog = _catalog(request)
    return {"status": "ok", "catalog_year": catalog.year, "courses": len(catalog.courses)}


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
def validate(plan: Plan, request: Request) -> ValidationResult:
    return validate_plan(_catalog(request), plan)


def _course_out(course) -> CourseOut:
    return CourseOut(
        code=course.code,
        title=course.title,
        credits=course.credits,
        offered=[t for t in TERMS if t in course.offered],
        prereq=describe(course.prereq) if course.prereq else None,
        coreqs=list(course.coreqs),
    )
