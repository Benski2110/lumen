"""Build a catalog edition's course list from the AUI Academic Catalog PDF.

    uv run --project services/audit python scripts/build_catalog.py catalog.pdf 2025-2026 200 364

Reads the course-description pages (first and last PDF page) and writes, in
data/catalog/<edition>/:

- courses.yaml       every undergraduate course: title, credits, prerequisites, corequisites,
                     read from the catalog wording by audit.prereq_text. Courses the catalog
                     lists with variable credits (special topics) are left out.
- descriptions.yaml  each course's catalog page, prerequisite text and description (the
                     Recommendations service searches these).
- parse_report.md    what a person must review: ambiguous readings, wording that was not
                     understood, references to courses the catalog does not describe.

Decisions that cannot be read from the text (placements, a bundle such as "all FAS
courses", a reading the program lead has confirmed) live in
data/catalog/<edition>/overrides.yaml, which this script applies, so the output is
reproducible. Needs `pdftotext` (poppler). Degree rules (programs/*.yaml) are written by hand
from the program pages and are not touched.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "services" / "audit" / "src"))

import extract_descriptions as ex  # noqa: E402
from audit.catalog import CatalogError, parse_catalog  # noqa: E402
from audit.graph import check_acyclic  # noqa: E402
from audit.prereq_text import (  # noqa: E402
    ParsedPrereq,
    course_refs,
    parse_prereq_text,
    with_equivalents,
)

CREDITS = re.compile(r"\((\d)\s*(?:SCH|credits?|non-degree credits?)\)|\b(\d)\s*SCH\b")
TABLE_ROW = re.compile(r"^\s*([A-Z]{2,4}) (\d{4})\s{2,}\S.*?\s{2,}(?:\(\d credits?\)\s*)?(\d)\s*$", re.M)


def header_facts(head: str) -> tuple[str, int | None]:
    """Title and credits from a header such as "CSC 2302 Data Structures (3 SCH)"."""
    head = re.sub(r"\s+", " ", head)
    credits = CREDITS.search(head)
    title = re.sub(r"^[A-Z]{2,4} \d{4}\s*", "", head)
    title = re.sub(r"\s*(\((\d )?[^)]*(SCH|credits)[^)]*\)|\d SCH)\s*$", "", title).strip(" ,")
    return title, int(credits.group(1) or credits.group(2)) if credits else None


def program_table_credits(pdf: Path) -> dict[str, int]:
    """Credits from the program requirement tables (code, name, SCH), for courses whose
    description header does not give them."""
    text = subprocess.run(
        ["pdftotext", "-layout", "-f", "100", "-l", str(ex.FIRST_PAGE - 1), str(pdf), "-"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    seen: dict[str, list[int]] = {}
    for m in TABLE_ROW.finditer(text):
        seen.setdefault(f"{m.group(1)}{m.group(2)}", []).append(int(m.group(3)))
    return {c: max(set(v), key=v.count) for c, v in seen.items()}


def prune(expr: dict | None, known: set[str], dropped: list[str]) -> dict | None:
    """Remove references to courses the catalog does not describe."""
    if expr is None:
        return None
    if "course" in expr:
        if expr["course"] in known:
            return expr
        dropped.append(expr["course"])
        return None
    for key in ("all", "any"):
        if key in expr:
            items = [p for e in expr[key] if (p := prune(e, known, dropped)) is not None]
            if not items:
                return None
            return items[0] if len(items) == 1 else {key: items}
    return expr


def main(pdf: Path, edition: str, first: int, last: int) -> None:
    folder = ROOT / "data" / "catalog" / edition
    overrides = {}
    if (folder / "overrides.yaml").exists():
        overrides = yaml.safe_load((folder / "overrides.yaml").read_text()) or {}
    macros = overrides.get("macros") or {}
    per_course = overrides.get("courses") or {}

    ex.FIRST_PAGE, ex.LAST_PAGE = first, last
    blocks = ex.blocks(pdf)
    table = program_table_credits(pdf)

    courses: dict[str, dict] = {}
    texts: dict[str, dict] = {}
    skipped: list[str] = []
    for code, block in blocks.items():
        if int(code[-4:]) >= 5000 or code in (overrides.get("drop") or []):
            continue
        title, credits = header_facts(block["head"])
        info = ex.parse(block)
        texts[code] = {"page": info["page"], **{k: info[k] for k in ("prerequisites", "description")}}
        credits = credits if credits is not None else table.get(code)
        if credits is None:
            skipped.append(code)
            continue
        courses[code] = {"title": title, "credits": credits, "text": info["prerequisites"] or ""}

    known = set(courses) | set(overrides.get("extra_courses") or {})
    report = {"ambiguous": [], "unrecognized": [], "dropped": [], "approvals": []}
    out: dict[str, dict] = {}
    notes: dict[str, str] = {}
    for code, c in courses.items():
        parsed: ParsedPrereq = parse_prereq_text(c["text"], macros)
        dropped: list[str] = []
        others = known - {code}  # a course cannot require itself (a catalog typo)
        expr = prune(parsed.expr, others, dropped)
        coreqs = [r for r in parsed.coreqs if r in others]
        dropped += [r for r in parsed.coreqs if r not in others]
        entry: dict = {"title": c["title"], "credits": c["credits"]}
        if expr:
            entry["prereq"] = expr
        if coreqs:
            entry["coreq"] = coreqs
        manual = per_course.get(code)
        if manual:
            entry.update({k: v for k, v in manual.items() if k != "note"})
            if manual.get("note"):
                notes[code] = manual["note"]
        else:  # a hand decision settles any doubt about this course
            for amb in parsed.ambiguities:
                report["ambiguous"].append((code, c["text"], amb))
            if parsed.unrecognized:
                report["unrecognized"].append((code, c["text"], parsed.unrecognized))
        if dropped:
            report["dropped"].append((code, sorted(set(dropped))))
        if parsed.notes:
            report["approvals"].append((code, sorted(set(parsed.notes))))
        out[code] = entry
    for code, entry in (overrides.get("extra_courses") or {}).items():
        out[code] = entry
    # A course that can stand in for another meets every prerequisite naming that one.
    equivalents = overrides.get("equivalents") or {}
    for code, entry in out.items():
        if entry.get("prereq") and code not in {a for alts in equivalents.values() for a in alts}:
            entry["prereq"] = with_equivalents(entry["prereq"], equivalents)

    try:
        edition_raw = {"catalog_year": edition, "courses": out}
        check_acyclic(parse_catalog(edition_raw))
    except CatalogError as e:
        sys.exit(
            f"The generated catalog is inconsistent: {e}\nAdd an override for the course. "
            f"Courses left out for lack of credits: {' '.join(skipped)}"
        )

    folder.mkdir(parents=True, exist_ok=True)
    write_courses(folder / "courses.yaml", edition, out, overrides, report, notes)
    (folder / "descriptions.yaml").write_text(
        "# Course text from the AUI Academic Catalog, generated by scripts/build_catalog.py.\n"
        + yaml.safe_dump({c: texts[c] for c in sorted(texts) if c in out}, sort_keys=False, width=100)
    )
    write_report(folder / "parse_report.md", edition, report, skipped, len(out))
    print(f"{len(out)} courses written to {folder.relative_to(ROOT)}")
    print(
        f"to review: {len(report['ambiguous'])} ambiguous, {len(report['unrecognized'])} not understood, "
        f"{len(report['dropped'])} with references to undescribed courses; "
        f"{len(skipped)} left out (no fixed credits)"
    )


def flow(value) -> str:
    return yaml.safe_dump(value, default_flow_style=True, width=1000).strip().removesuffix("...").strip()


def write_courses(
    path: Path, edition: str, courses: dict, overrides: dict, report: dict, notes: dict
) -> None:
    flagged = {c for c, *_ in report["ambiguous"]} | {c for c, *_ in report["unrecognized"]}
    lines = [
        f"# Catalog edition {edition}: every undergraduate course the catalog describes.",
        "# GENERATED by scripts/build_catalog.py from the AUI Academic Catalog; do not edit by",
        f"# hand. Change data/catalog/{edition}/overrides.yaml and rebuild. Courses marked",
        f"# `# review` are listed in parse_report.md. Programs live in programs/<code>.yaml.",
        "",
        f'catalog_year: "{edition}"',
        f"entry_years: {flow(overrides.get('entry_years', []))}",
        "",
        "courses:",
    ]
    for code in sorted(courses):
        c = courses[code]
        if code in notes:
            lines.append(f"  # {notes[code]}")
        lines.append(f"  {code}:" + ("  # review" if code in flagged else ""))
        for key, value in c.items():
            lines.append(f"    {key}: {flow(value) if isinstance(value, (dict, list)) else value}"
                         if key != "title" else f"    title: {yaml.safe_dump(value, width=1000).strip().removesuffix('...').strip()}")
    path.write_text("\n".join(lines) + "\n")


def write_report(path: Path, edition: str, report: dict, skipped: list[str], total: int) -> None:
    out = [f"# Parse report, catalog {edition}", "", f"{total} courses. Generated; review before relying on it.", ""]
    out += ["## Ambiguous wording (a reading was chosen)", ""]
    for code, text, reading in report["ambiguous"]:
        out.append(f"- **{code}**: `{text}`  \n  {reading}")
    out += ["", "## Wording that was not understood (check by hand)", ""]
    for code, text, bits in report["unrecognized"]:
        out.append(f"- **{code}**: `{text}`  \n  not understood: {bits}")
    out += ["", "## References to courses the catalog does not describe (dropped)", ""]
    for code, refs in report["dropped"]:
        out.append(f"- **{code}**: {', '.join(refs)}")
    out += ["", "## Approvals and equivalents left out (cannot be checked)", ""]
    for code, notes in report["approvals"]:
        out.append(f"- **{code}**: {'; '.join(notes)}")
    out += ["", "## Left out: no fixed credit value", "", ", ".join(skipped) or "none", ""]
    path.write_text("\n".join(out))


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(sys.argv[4]))
