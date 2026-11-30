"""Load the YAML course catalog into typed objects and check it for consistency."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from audit import requirements
from audit.requirements import Requirement

TERMS = ("spring", "summer", "fall")  # the regular semesters: what a course is "offered" in
# Intersessions (catalog p. 96): ten-day sessions, one course each, for students in good academic
# standing. The calendar has three: January (winter) and both ends of the summer.
INTERSESSIONS = ("winter", "summer_start", "summer_end")
# Every term in time order within a calendar year: winter (January), spring, the early-summer
# intersession (late May), summer, the late-summer one (late August), fall.
TERM_ORDER = ("winter", "spring", "summer_start", "summer", "summer_end", "fall")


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
    # Preferred number of core (non-GenEd, non-elective) courses per fall/spring term (A42); 0 turns
    # the preference off, as for the SSAH programs, whose first year is General Education (A51).
    core_per_term: int = 3
    # The internship course and the capstone it may be combined with (A44).
    internship: str | None = None
    capstone: str | None = None
    # Minors a student of this program may take (names). A minor that has course rules in the
    # edition's minors.yaml is audited by them; the others only by the open 15-credit group.
    minors: tuple[str, ...] = ()
    # False when the student may leave the minor unchosen for now (setup does not wait for it).
    minor_required: bool = True


MINOR_GROUP = "minor"  # the open group of every program that a minor's own rules replace


@dataclass(frozen=True)
class Minor:
    """The course rules of one minor (minors.yaml). `groups` hold for every program that may take
    it; `by_program` gives the groups for the programs where they differ (the Business
    Administration minor has its own for HRD majors)."""

    name: str
    groups: tuple[Group, ...]
    by_program: dict[str, tuple[Group, ...]] = field(default_factory=dict)

    def groups_for(self, program: str) -> tuple[Group, ...]:
        return self.by_program.get(program, self.groups)


@dataclass(frozen=True)
class Catalog:
    """One catalog edition: the courses and degree rules students who entered in its
    `entry_years` follow."""

    year: str  # edition id, e.g. "2023-2025"
    courses: dict[str, Course]
    degrees: dict[str, Degree]
    entry_years: tuple[int, ...] = ()
    minors: dict[str, Minor] = field(default_factory=dict)
    # Not built from a published catalog yet (A75): chosen by hand, never picked from a student's
    # entry year, and it needs no entry years.
    provisional: bool = False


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
        if (path / "minors.yaml").exists():
            raw["minors"] = _read(path / "minors.yaml").get("minors") or {}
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
        )

    for course in courses.values():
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
            minors=tuple(str(m) for m in data.get("minors") or ()),
            minor_required=bool(data.get("minor_required", True)),
            major_prefixes=tuple(str(p) for p in data.get("major_prefixes") or ()),
            core_per_term=int(data.get("core_per_term", 3)),
            internship=internship.get("course"),
            capstone=internship.get("capstone"),
        )

    minors: dict[str, Minor] = {}
    for name, data in (raw.get("minors") or {}).items():
        where = f"minor {name}"
        by_program = {
            program: tuple(_parse_group(g, courses, f"{where}/{program}") for g in groups)
            for program, groups in (data.get("by_program") or {}).items()
        }
        if bad := set(by_program) - set(degrees):
            raise CatalogError(f"{where}: unknown programs {sorted(bad)}")
        minors[name] = Minor(
            name=name,
            groups=tuple(_parse_group(g, courses, where) for g in data.get("groups") or ()),
            by_program=by_program,
        )

    return Catalog(
        year=str(raw.get("catalog_year", "")),
        courses=courses,
        degrees=degrees,
        entry_years=tuple(int(y) for y in raw.get("entry_years") or ()),
        minors=minors,
        provisional=bool(raw.get("provisional", False)),
    )


def degree_groups(catalog: Catalog, degree: Degree, minor: str | None) -> list[Group]:
    """The program's requirement groups for a student with this minor: when the minor has course
    rules for the program, they stand in the place of the open 15-credit minor group."""
    rules = catalog.minors.get(minor) if minor and minor in degree.minors else None
    own = rules.groups_for(degree.code) if rules else ()
    groups: list[Group] = []
    for g in degree.groups:
        if g.id == MINOR_GROUP and own:
            groups.extend(own)
        else:
            groups.append(g)
    return groups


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
