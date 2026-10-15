"""Load the YAML course catalog into typed objects and check it for consistency."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from audit import requirements
from audit.requirements import Requirement

TERMS = ("spring", "summer", "fall")


class CatalogError(ValueError):
    pass


@dataclass(frozen=True)
class Course:
    code: str
    title: str
    credits: int
    offered: frozenset[str]
    prereq: Requirement | None = None
    coreqs: tuple[str, ...] = ()
    # False for non-degree credit (e.g. FAS 0210): counts toward term load, not the degree.
    degree_credit: bool = True
    # Stand-in for a course outside this catalog (minor and free electives). The planner
    # uses placeholders to fill "open" requirement groups.
    placeholder: bool = False
    # Only ever read from a transcript (an SL component, A27): never planned or suggested.
    record_only: bool = False
    # An older or cross-listed number of a course in this catalog (CSC 2309 for CSC 3308, A48):
    # a completed one counts as that course for requirements and prerequisites, with its own
    # credits. Such courses are record_only.
    counts_as: str | None = None


@dataclass(frozen=True)
class CreditBounds:
    min: int
    max: int
    # Hard ceiling with approval (e.g. CGPA >= 3.00); defaults to `max`.
    overload_max: int


@dataclass(frozen=True)
class Group:
    """A block of degree requirements.

    kind "all":    every course in `courses` is required.
    kind "choose": earn `credits` from `courses`, or from any course matching `pattern`.
    kind "open":   earn `credits` from courses not used by any other group (minor, free
                   electives); the engine counts credits but cannot check the content.
    """

    id: str
    name: str
    area: str
    kind: str
    credits: int
    courses: tuple[str, ...] = ()
    pattern: re.Pattern | None = None
    waived_by: str | None = None
    note: str | None = None


@dataclass(frozen=True)
class Specialization:
    code: str
    title: str
    groups: tuple[Group, ...]


@dataclass(frozen=True)
class Degree:
    code: str
    title: str
    min_credits: int
    groups: tuple[Group, ...]
    term_credits: dict[str, CreditBounds]
    specializations: dict[str, Specialization] = field(default_factory=dict)
    # What the program calls them: "Specialization", or "Thematic area" in engineering.
    specialization_label: str = "Specialization"
    # Prefixes of the major's own courses (e.g. CSC); the planner prefers at least
    # MAJOR_PER_TERM of them in each fall/spring term (A43).
    major_prefixes: tuple[str, ...] = ()
    # The internship course and the capstone it may be combined with (A44).
    internship: str | None = None
    capstone: str | None = None


@dataclass(frozen=True)
class Catalog:
    """One catalog edition: the courses and degree rules students who entered in its
    `entry_years` follow."""

    year: str  # edition id, e.g. "2023-2025"
    courses: dict[str, Course]
    degrees: dict[str, Degree]
    entry_years: tuple[int, ...] = ()


class UnknownCatalog(CatalogError):
    pass


@dataclass(frozen=True)
class CatalogSet:
    """Every catalog edition the service knows, oldest first."""

    editions: dict[str, Catalog]

    @property
    def years(self) -> list[str]:
        return list(self.editions)

    @property
    def default(self) -> Catalog:
        """The oldest edition: plans saved before editions existed carry no year."""
        return self.editions[self.years[0]]

    def get(self, year: str | None) -> Catalog:
        if year is None:
            return self.default
        if year not in self.editions:
            raise UnknownCatalog(f"Unknown catalog year {year}; available: {', '.join(self.years)}")
        return self.editions[year]


def _check(catalog: Catalog) -> Catalog:
    # Imported here to avoid a cycle: graph builds on Catalog.
    from audit.graph import check_acyclic

    check_acyclic(catalog)
    return catalog


def _read(path: Path) -> dict:
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def load_catalog(path: str | Path) -> Catalog:
    """A single-file catalog (courses and degrees together), or an edition folder:
    `courses.yaml` plus one `programs/<code>.yaml` per degree."""
    path = Path(path)
    if path.is_dir():
        raw = _read(path / "courses.yaml")
        degrees: dict = dict(raw.get("degrees") or {})
        for program in sorted((path / "programs").glob("*.yaml")):
            for code, data in (_read(program).get("degrees") or {}).items():
                if code in degrees:
                    raise CatalogError(f"{path.name}: degree {code} is defined twice")
                degrees[code] = data
        raw["degrees"] = degrees
    else:
        raw = _read(path)
    return _check(parse_catalog(raw))


def load_catalogs(path: str | Path) -> CatalogSet:
    """Load what `path` holds: a root folder of editions, one edition folder or one file."""
    path = Path(path)
    if path.is_dir() and not (path / "courses.yaml").exists():
        found = [load_catalog(d) for d in sorted(path.iterdir()) if (d / "courses.yaml").exists()]
    else:
        found = [load_catalog(path)]
    if not found:
        raise CatalogError(f"No catalog editions found in {path}")
    years = [c.year for c in found]
    if len(set(years)) != len(years):
        raise CatalogError(f"Duplicate catalog years in {path}: {years}")
    return CatalogSet({c.year: c for c in sorted(found, key=lambda c: c.year)})


def parse_catalog(raw: dict) -> Catalog:
    courses: dict[str, Course] = {}
    for code, data in (raw.get("courses") or {}).items():
        offered = frozenset(data.get("offered") or TERMS)
        if bad := offered - set(TERMS):
            raise CatalogError(f"{code}: unknown terms {sorted(bad)}")
        try:
            prereq = requirements.parse(data["prereq"]) if data.get("prereq") else None
        except ValueError as e:
            raise CatalogError(f"{code}: {e}") from None
        courses[code] = Course(
            code=code,
            title=data["title"],
            credits=int(data["credits"]),
            offered=offered,
            prereq=prereq,
            coreqs=tuple(data.get("coreq") or ()),
            degree_credit=bool(data.get("degree_credit", True)),
            placeholder=bool(data.get("placeholder", False)),
            record_only=bool(data.get("record_only", False)),
            counts_as=data.get("counts_as"),
        )

    for course in courses.values():
        if course.counts_as is not None and course.counts_as not in courses:
            raise CatalogError(f"{course.code}: counts as unknown course {course.counts_as}")
        refs = [r.code for r in requirements.course_refs(course.prereq)] if course.prereq else []
        for ref in [*refs, *course.coreqs]:
            if ref not in courses:
                raise CatalogError(f"{course.code}: references unknown course {ref}")

    degrees: dict[str, Degree] = {}
    for code, data in (raw.get("degrees") or {}).items():
        internship = data.get("internship") or {}
        for ref in (internship.get("course"), internship.get("capstone")):
            if ref and ref not in courses:
                raise CatalogError(f"{code}: internship lists unknown course {ref}")
        specializations = {
            spec_code: Specialization(
                code=spec_code,
                title=spec["title"],
                groups=tuple(
                    _parse_group(g, courses, f"{code}/{spec_code}") for g in spec["groups"]
                ),
            )
            for spec_code, spec in (data.get("specializations") or {}).items()
        }
        degrees[code] = Degree(
            code=code,
            title=data["title"],
            min_credits=int(data["min_credits"]),
            groups=tuple(_parse_group(g, courses, code) for g in data.get("groups") or ()),
            term_credits={
                term: CreditBounds(
                    int(b["min"]), int(b["max"]), int(b.get("overload_max", b["max"]))
                )
                for term, b in (data.get("term_credits") or {}).items()
            },
            specializations=specializations,
            specialization_label=str(data.get("specialization_label", "Specialization")),
            major_prefixes=tuple(str(p) for p in data.get("major_prefixes") or ()),
            internship=internship.get("course"),
            capstone=internship.get("capstone"),
        )

    return Catalog(
        year=str(raw.get("catalog_year", "")),
        courses=courses,
        degrees=degrees,
        entry_years=tuple(int(y) for y in raw.get("entry_years") or ()),
    )


def _parse_group(raw: dict, courses: dict[str, Course], where: str) -> Group:
    gid = raw.get("id", "?")
    kinds = raw.keys() & {"all", "choose", "open"}
    if len(kinds) != 1:
        raise CatalogError(f"{where}: group {gid} needs exactly one of all/choose/open")
    kind = kinds.pop()
    body = raw[kind] if kind != "all" else {"from": raw["all"]}
    codes = tuple(body.get("from") or ())
    for ref in codes:
        if ref not in courses:
            raise CatalogError(f"{where}: group {gid} lists unknown course {ref}")
    if kind == "all":
        credits = sum(courses[c].credits for c in codes if courses[c].degree_credit)
    else:
        credits = int(body["credits"])
    pattern = re.compile(body["pattern"]) if body.get("pattern") else None
    return Group(
        id=gid,
        name=raw["name"],
        area=raw.get("area", ""),
        kind=kind,
        credits=credits,
        courses=codes,
        pattern=pattern,
        waived_by=raw.get("waived_by"),
        note=raw.get("note"),
    )
