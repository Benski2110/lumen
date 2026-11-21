"""Audit accuracy: compare the audit engine's verdict on each reference case with the verdict a
person wrote down, and write docs/eval/audit.md.

Usage (from services/audit):
    uv run python eval/run.py [--no-save]        # or `make eval-audit` from the repository root

The engine is called directly (no HTTP). A case is one YAML file in eval/cases/ (see README.md for
the format and the rules). The expected result is never produced by running Lumen: a case that
disagrees is listed, not "fixed" in the same sitting.
"""

from __future__ import annotations

import argparse
import datetime as dt
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from audit.catalog import load_catalogs
from audit.schemas import Plan, ValidationResult
from audit.validator import validate_plan

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
CASES = HERE / "cases"
DOCS = ROOT / "docs" / "eval"
KINDS = {
    "hand-audited": "Hand-audited",
    "official-sequence": "Official sequence",
    "program-sheet": "Program sheet",
}


@dataclass
class Outcome:
    case: dict
    disagreements: list[str] = field(default_factory=list)
    error: str | None = None  # the case could not be run at all

    @property
    def agrees(self) -> bool:
        return self.error is None and not self.disagreements


def problems_of(result: ValidationResult, ignore: tuple = ()) -> Counter:
    """The problems the engine reports (errors and warnings, not info), by kind and course, leaving
    out kinds the case's source says nothing about (`ignore_problems`: see README.md)."""
    return Counter(
        (i.code, i.course) for i in result.issues if i.severity != "info" and i.code not in ignore
    )


def graduates(result: ValidationResult) -> bool:
    """No error, and every requirement group met."""
    return result.valid and all(g.satisfied for g in result.requirements)


def compare(expected: dict, result: ValidationResult) -> list[str]:
    """Field by field: only what the case states is compared. Returns the disagreements."""
    out: list[str] = []
    if "credits" in expected and expected["credits"] != result.total_credits:
        out.append(
            f"degree credits: expected {expected['credits']}, Lumen counts {result.total_credits}"
        )
    if "graduates" in expected and expected["graduates"] != graduates(result):
        out.append(f"graduates: expected {expected['graduates']}, Lumen says {graduates(result)}")
    if "unmet_groups" in expected:
        want = set(expected["unmet_groups"])
        got = {g.id for g in result.requirements if not g.satisfied}
        if want != got:
            out.append(
                "unmet requirement groups: expected "
                f"{sorted(want) or 'none'}, Lumen says {sorted(got) or 'none'}"
            )
    if "problems" in expected:
        want = Counter((p["kind"], p.get("course")) for p in expected["problems"])
        got = problems_of(result, tuple(expected.get("ignore_problems", ())))
        for key in sorted((want - got).keys(), key=str):
            out.append(f"problem expected but not reported: {key[0]} {key[1] or ''}".rstrip())
        for key in sorted((got - want).keys(), key=str):
            out.append(f"problem reported but not expected: {key[0]} {key[1] or ''}".rstrip())
    return out


def run_case(case: dict, catalogs) -> Outcome:
    out = Outcome(case)
    try:
        plan = Plan(**case["plan"])
        result = validate_plan(catalogs.get(plan.catalog_year), plan)
    except Exception as e:  # a malformed case or an unknown edition: report it, do not stop
        out.error = f"{type(e).__name__}: {e}"
        return out
    out.disagreements = compare(case["expected"], result)
    return out


def load_cases(folder: Path = CASES) -> list[dict]:
    cases = []
    for path in sorted(folder.glob("*.yaml")):
        case = yaml.safe_load(path.read_text())
        case.setdefault("id", path.stem)
        cases.append(case)
    return cases


def report(outcomes: list[Outcome], when: str, rev: str) -> str:
    ok = sum(o.agrees for o in outcomes)
    lines = [
        "# Audit accuracy against reference cases",
        "",
        f"Run {when}, code `{rev}`. Cases: `services/audit/eval/cases/`, each with the verdict a",
        "person wrote down and who produced it. Rerun with `make eval-audit`.",
        "",
    ]
    if not outcomes:
        lines += ["**No reference cases yet.** Nothing is claimed about the audit's accuracy.", ""]
        return "\n".join(lines)
    lines += [f"**Lumen agrees on {ok} of {len(outcomes)} cases.**", ""]
    lines += ["| Kind | Agrees |", "|---|---|"]
    for kind, label in KINDS.items():
        mine = [o for o in outcomes if o.case.get("kind") == kind]
        if mine:
            lines.append(f"| {label} | {sum(o.agrees for o in mine)} of {len(mine)} |")
    lines += [
        "",
        "| Case | Kind | Program | Edition | Source | Result |",
        "|---|---|---|---|---|---|",
    ]
    for o in outcomes:
        p = o.case.get("plan", {})
        src = (o.case.get("source") or {}).get("by", "")
        res = "agrees" if o.agrees else ("could not run" if o.error else "DISAGREES")
        lines.append(
            f"| {o.case['id']} | {o.case.get('kind', '')} | {p.get('program', '')}"
            f" {p.get('specialization') or ''} | {p.get('catalog_year', '')} | {src} | {res} |"
        )
    bad = [o for o in outcomes if not o.agrees]
    if bad:
        lines += [
            "",
            "## Disagreements",
            "",
            "To take to the Mentor Admins; never settled by editing",
            "the expected result or the engine in the same sitting.",
            "",
        ]
        for o in bad:
            lines.append(f"### {o.case['id']}")
            lines.append("")
            if o.error:
                lines.append(f"Could not run: {o.error}")
            lines += [f"- {d}" for d in o.disagreements]
            src = o.case.get("source") or {}
            ignored = (o.case.get("expected") or {}).get("ignore_problems")
            if ignored:
                lines += [
                    "",
                    f"Not compared (the source says nothing about them): {', '.join(ignored)}.",
                ]
            lines += [
                "",
                f"Expected result by: {src.get('by')} ({src.get('date')}); how: the case file.",
                "",
            ]
    return "\n".join(lines) + "\n"


def commit() -> str:
    def git(*a):
        return subprocess.run(["git", *a], capture_output=True, text=True).stdout.strip()

    try:
        return git("rev-parse", "--short", "HEAD") + (
            "+changes" if git("status", "--porcelain") else ""
        )
    except OSError:
        return "?"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--no-save", action="store_true", help="print only; write no file")
    args = ap.parse_args()
    catalogs = load_catalogs(ROOT / "data" / "catalog")
    outcomes = [run_case(c, catalogs) for c in load_cases()]
    text = report(outcomes, dt.datetime.now().strftime("%Y-%m-%d %H:%M"), commit())
    print(text)
    if not args.no_save:
        DOCS.mkdir(parents=True, exist_ok=True)
        (DOCS / "audit.md").write_text(text)
    # A disagreement is a finding for the report, not a failure; a case that cannot run is.
    return 1 if any(o.error for o in outcomes) else 0


if __name__ == "__main__":
    sys.exit(main())
