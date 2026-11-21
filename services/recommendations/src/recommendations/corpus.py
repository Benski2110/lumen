"""The advisor's source texts, each passage tied to where it comes from.

Five kinds of passage, all searched the same way (pgvector):

- course: a course's title and catalog description, per catalog edition, with its page;
- program: a degree program's rules (one passage for the program, one per requirement group),
  per edition, written from the same programs/*.yaml the audit engine checks;
- rule: the academic regulations (registration, course load, repeats, withdrawal, grading,
  probation...) from the catalog in force, data/catalog/<edition>/regulations.yaml;
- calendar: one academic-calendar semester, data/calendar/*.yaml;
- handbook: the AUI Student Handbook (fees, housing, services, student life, conduct, attendance),
  data/handbook/<year>.yaml, cut by scripts/build_handbook.py; the newest year only.

A student's own edition decides their degree requirements, "but not operating regulations,
procedures, and fees" (catalog 2026 p. 105), so rules come from the newest edition for everyone
while courses and programs come from the student's edition (A64).
"""

from __future__ import annotations

import datetime as dt
import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

# The catalog each edition was taken from (docs/DATA_PROVENANCE.md).
CATALOG_NAMES = {
    "2023-2025": "AUI Academic Catalog 2024-2025",
    "2025-2026": "AUI Academic Catalog 2026",
}


@dataclass(frozen=True)
class Chunk:
    code: str  # course code; program code for a program passage; "" for rules and calendar
    title: str
    credits: int
    page: int | None  # catalog page, when the passage has one
    text: str  # what is embedded and quoted back as the citation
    kind: str = "course"  # course | program | rule | calendar | handbook
    edition: str = ""  # catalog edition; the academic year for the calendar
    source: str = ""  # the document, e.g. "AUI Academic Catalog 2026"
    key: str = ""  # unique id in the store

    @property
    def id(self) -> str:
        return self.key or f"{self.kind}:{self.edition}:{self.code}"

    @property
    def digest(self) -> str:
        return hashlib.sha256(
            f"{self.id}|{self.title}|{self.source}|{self.text}".encode()
        ).hexdigest()


@dataclass(frozen=True)
class Degree:
    code: str
    title: str
    min_credits: int
    label: str  # "Specialization", "Concentration"...
    specializations: dict[str, str]  # code -> title


@dataclass(frozen=True)
class Semester:
    name: str  # "Fall 2026"
    term: str
    year: int
    start: dt.date
    end: dt.date
    dates: list[tuple[dt.date, dt.date, str]]


@dataclass
class Library:
    """What the advisor knows besides the vector store."""

    editions: list[str]  # oldest first; provisional editions are not here
    codes: set[str]  # every course code in every edition, provisional ones too
    provisional: list[str] = field(default_factory=list)  # built from a chart, not a catalog (A75)
    degrees: dict[tuple[str, str], Degree] = field(default_factory=dict)  # (edition, code)
    semesters: list[Semester] = field(default_factory=list)  # in date order
    calendar_source: str = ""
    titles: dict[str, dict[str, str]] = field(default_factory=dict)  # edition -> title -> code
    credits: dict[str, dict[str, int]] = field(default_factory=dict)  # edition -> code -> SCH

    @property
    def newest(self) -> str:
        return self.editions[-1]

    def courses_named(self, text: str, edition: str) -> list[str]:
        """Courses a message names by title ("Database Systems"), in the order written."""
        low = " ".join(text.lower().split())
        found = []
        for title, code in self.titles.get(edition, {}).items():
            at = re.search(rf"\b{re.escape(title)}\b", low)
            if at:
                found.append((at.start(), code))
        return [code for _, code in sorted(found)]

    def edition_of(self, catalog_year: str | None) -> str:
        """The plan's edition; a plan without one is held to the oldest, as the audit does (A29).
        A plan on a provisional edition is answered from the newest published one: the advisor has
        no catalog text for it yet (the audit service still checks the plan by its own rules)."""
        if catalog_year in self.provisional:
            return self.newest
        return catalog_year if catalog_year in self.editions else self.editions[0]


def _folders(data_dir: Path) -> list[Path]:
    return sorted(p for p in (data_dir / "catalog").iterdir() if (p / "courses.yaml").exists())


def _is_provisional(folder: Path) -> bool:
    """`provisional: true` in the edition's courses.yaml (built from a chart, A75)."""
    return (
        re.search(r"^provisional:\s*true\b", (folder / "courses.yaml").read_text(), re.M)
        is not None
    )


def _editions(data_dir: Path) -> list[str]:
    """The published editions, oldest first: what the advisor reads."""
    return [p.name for p in _folders(data_dir) if not _is_provisional(p)]


def _provisional(data_dir: Path) -> list[str]:
    return [p.name for p in _folders(data_dir) if _is_provisional(p)]


def _courses(data_dir: Path, edition: str) -> dict:
    return yaml.safe_load((data_dir / "catalog" / edition / "courses.yaml").read_text())["courses"]


def catalog_codes(data_dir: Path) -> set[str]:
    """Every course code in every catalog edition (to spot a course a model made up)."""
    return {
        code
        for e in [*_editions(data_dir), *_provisional(data_dir)]
        for code in _courses(data_dir, e)
    }


def course_chunks(data_dir: Path, edition: str) -> list[Chunk]:
    """One chunk per course of the edition that has a catalog description.

    Placeholder slots are not courses, and a course without catalog text cannot be searched
    or cited, so the advisor leaves it to the "Still needed" list."""
    folder = data_dir / "catalog" / edition
    catalog = _courses(data_dir, edition)
    descriptions = yaml.safe_load((folder / "descriptions.yaml").read_text()) or {}
    chunks = []
    for code, course in catalog.items():
        if code.startswith(("MINOR", "FREE")):
            continue
        found = descriptions.get(code)
        if not found:
            continue
        chunks.append(
            Chunk(
                code=code,
                title=course["title"],
                credits=course["credits"],
                page=found["page"],
                text=f"{course['title']}. {found['description']}".strip(),
                kind="course",
                edition=edition,
                source=CATALOG_NAMES.get(edition, f"AUI Academic Catalog ({edition})"),
                key=f"course:{edition}:{code}",
            )
        )
    return chunks


def _named(codes: list[str], catalog: dict) -> str:
    return ", ".join(f"{c} {catalog[c]['title']}" if c in catalog else c for c in codes)


def _group_text(group: dict, catalog: dict, area: bool = True) -> str:
    if "all" in group:
        rule = "all of " + _named(group["all"], catalog)
    elif "choose" in group:
        ch = group["choose"]
        rule = f"{ch['credits']} SCH from " + _named(ch.get("from", []), catalog)
        if ch.get("pattern"):
            rule += " (or another course matching the rule in the catalog)"
    elif "open" in group:
        rule = f"{group['open']['credits']} SCH of courses chosen by the student"
    else:
        rule = "see the catalog"
    note = f" Note: {group['note']}" if group.get("note") else ""
    name = f"{group.get('area')}, {group['name']}" if area and group.get("area") else group["name"]
    return f"{name}: {rule}.{note}"


def _load(data_dir: Path, edition: str) -> dict:
    degrees = {}
    for path in sorted((data_dir / "catalog" / edition / "programs").glob("*.yaml")):
        degrees.update(yaml.safe_load(path.read_text()).get("degrees", {}))
    return degrees


def degrees(data_dir: Path) -> dict[tuple[str, str], Degree]:
    out = {}
    for edition in _editions(data_dir):
        for code, d in _load(data_dir, edition).items():
            specs = {s: v.get("title", s) for s, v in (d.get("specializations") or {}).items()}
            label = d.get("specialization_label", "Specialization")
            out[(edition, code)] = Degree(code, d["title"], d["min_credits"], label, specs)
    return out


def program_chunks(data_dir: Path, edition: str) -> list[Chunk]:
    """A passage for each program of the edition, and one per requirement group."""
    catalog = _courses(data_dir, edition)
    source = CATALOG_NAMES.get(edition, f"AUI Academic Catalog ({edition})")
    chunks = []
    for code, d in _load(data_dir, edition).items():
        title = f"{d['title']} ({code})"
        label = d.get("specialization_label", "Specialization")
        specs = d.get("specializations") or {}
        lines = [f"{title}, {edition} catalog: {d['min_credits']} credits (SCH) to graduate."]
        if specs:
            names = ", ".join(f"{v.get('title', s)} ({s})" for s, v in specs.items())
            lines.append(f"{label}s: {names}.")
        if d.get("minors"):
            lines.append("Minors open to its students: " + ", ".join(d["minors"]) + ".")
        if d.get("internship") or d.get("capstone"):
            parts = [
                f"internship {d['internship']}" if d.get("internship") else "",
                f"capstone {d['capstone']}" if d.get("capstone") else "",
            ]
            lines.append("Required: " + " and ".join(p for p in parts if p) + ".")
        for term, load in (d.get("term_credits") or {}).items():
            lines.append(
                f"{term.capitalize()} load: {load['min']}-{load['max']} SCH"
                + (
                    f" (up to {load['overload_max']} as an overload)."
                    if load.get("overload_max")
                    else "."
                )
            )
        groups = [(g, None) for g in d.get("groups", [])]
        groups += [(g, s) for s, v in specs.items() for g in v.get("groups", [])]
        lines.append("Requirement groups: " + "; ".join(g["name"] for g, _ in groups) + ".")
        chunks.append(_program_chunk(code, title, edition, source, "overview", " ".join(lines)))
        for g, spec in groups:
            where = f"{label} {specs[spec].get('title', spec)}: " if spec else ""
            text = f"{title}, {edition} catalog. {where}{_group_text(g, catalog, not spec)}"
            gid = f"{spec}-{g['id']}" if spec else g["id"]
            chunks.append(_program_chunk(code, title, edition, source, gid, text))
    return chunks


def _program_chunk(code: str, title: str, edition: str, source: str, gid: str, text: str) -> Chunk:
    return Chunk(
        code=code,
        title=title,
        credits=0,
        page=None,
        text=text,
        kind="program",
        edition=edition,
        source=f"{source} (program rules as Lumen checks them)",
        key=f"program:{edition}:{code}:{gid}",
    )


def handbook_chunks(data_dir: Path) -> list[Chunk]:
    """The newest Student Handbook; its year stands in for an edition, as the calendar's does."""
    years = sorted((data_dir / "handbook").glob("*.yaml"))
    if not years:
        return []
    data = yaml.safe_load(years[-1].read_text())
    year = str(data["year"])
    return [
        Chunk(
            code="",
            title=p["heading"] or "Student handbook",
            credits=0,
            page=p["page"],
            text=f"{p['heading']}: {p['text']}" if p["heading"] else p["text"],
            kind="handbook",
            edition=year,
            source=data["source"],
            key=f"handbook:{year}:{i}",
        )
        for i, p in enumerate(data["passages"])
    ]


def rule_chunks(data_dir: Path, edition: str) -> list[Chunk]:
    path = data_dir / "catalog" / edition / "regulations.yaml"
    if not path.exists():
        return []
    data = yaml.safe_load(path.read_text())
    return [
        Chunk(
            code="",
            title=p["heading"] or "Academic regulations",
            credits=0,
            page=p["page"],
            text=f"{p['heading']}: {p['text']}" if p["heading"] else p["text"],
            kind="rule",
            edition=edition,
            source=data["source"],
            key=f"rule:{edition}:{i}",
        )
        for i, p in enumerate(data["passages"])
    ]


def when(start: dt.date, end: dt.date) -> str:
    first = f"{start:%B} {start.day}, {start.year}"
    if start == end:
        return first
    if start.month == end.month:
        return f"{start:%B} {start.day}-{end.day}, {start.year}"
    return f"{first} to {end:%B} {end.day}, {end.year}"


def semesters(data_dir: Path) -> tuple[list[Semester], str]:
    out, source = [], ""
    for path in sorted((data_dir / "calendar").glob("*.yaml")):
        data = yaml.safe_load(path.read_text())
        source = data["source"]
        for s in data["semesters"]:
            dates = [(a, b, text) for a, b, text in s["dates"]]
            start = min(a for a, _, _ in dates)
            end = max(b for _, b, _ in dates)
            out.append(Semester(s["name"], s["term"], s["year"], start, end, dates))
    return sorted(out, key=lambda s: s.start), source


def calendar_text(s: Semester) -> str:
    return f"Academic calendar, {s.name}. " + " ".join(
        f"{when(a, b)}: {text}." for a, b, text in s.dates
    )


def calendar_chunks(data_dir: Path) -> list[Chunk]:
    found, source = semesters(data_dir)
    return [
        Chunk(
            code="",
            title=f"Academic calendar, {s.name}",
            credits=0,
            page=None,
            text=calendar_text(s),
            kind="calendar",
            edition=s.name,
            source=source,
            key=f"calendar:{s.name}",
        )
        for s in found
    ]


def load_corpus(data_dir: Path) -> list[Chunk]:
    """Everything the advisor searches: every edition's courses and programs, the newest
    edition's regulations, the academic calendar and the newest Student Handbook."""
    editions = _editions(data_dir)
    chunks: list[Chunk] = []
    for edition in editions:
        chunks += course_chunks(data_dir, edition) + program_chunks(data_dir, edition)
    return (
        chunks
        + rule_chunks(data_dir, editions[-1])
        + calendar_chunks(data_dir)
        + handbook_chunks(data_dir)
    )


def course_titles(data_dir: Path, edition: str) -> dict[str, str]:
    """Lower-case titles that name one course; short or shared ones ("Internship") are left out,
    so that a word in passing is not read as a course."""
    seen: dict[str, list[str]] = {}
    for code, course in _courses(data_dir, edition).items():
        title = " ".join(course["title"].lower().split())
        if len(title) >= 10 and " " in title and not code.startswith(("MINOR", "FREE")):
            seen.setdefault(title, []).append(code)
    return {t: codes[0] for t, codes in seen.items() if len(codes) == 1}


def load_library(data_dir: Path) -> Library:
    found, source = semesters(data_dir)
    return Library(
        editions=_editions(data_dir),
        provisional=_provisional(data_dir),
        codes=catalog_codes(data_dir),
        degrees=degrees(data_dir),
        semesters=found,
        calendar_source=source,
        titles={e: course_titles(data_dir, e) for e in _editions(data_dir)},
        credits={
            e: {code: c["credits"] for code, c in _courses(data_dir, e).items()}
            for e in _editions(data_dir)
        },
    )
