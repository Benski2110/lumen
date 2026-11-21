# Catalog data

One folder per catalog edition (`<edition>/`, e.g. `2023-2025`, `2025-2026`):

| File | Written by | Holds |
|---|---|---|
| `courses.yaml` | `scripts/build_catalog.py` (generated, do not edit) | every undergraduate course: title, credits, prerequisites, corequisites |
| `overrides.yaml` | by hand | decisions the catalog wording cannot give (see the file) |
| `programs/<code>.yaml` | by hand | one degree: requirement groups, specializations or thematic areas |
| `descriptions.yaml` | `scripts/build_catalog.py` | catalog page, prerequisite text and description per course (searched by Recommendations) |
| `parse_report.md` | `scripts/build_catalog.py` | what a person must review |

A **provisional** edition (`provisional: true` in its `courses.yaml`, A75) is built from a chart because the catalog is not published: it is chosen by hand, never from an entry year, and Ask Lumen does not read it. See `2026-2027/`.

Adding an edition or a program: see the `add-program` skill (`.claude/skills/add-program/`).
Interpretations are logged in `docs/ASSUMPTIONS.md` and tagged `# A<n>` in the YAML.

## Sources and syntax (carried over from the first, hand-written courses file)

SOURCE: Al Akhawayn University Academic Catalog 2024-2025 (V2),
  https://aui.ma/hubfs/Academic%20Catalog%202024-2025%20V2.pdf
  Program requirements: pp. 193-199. Course descriptions: pp. 222 onward.
  Course load: p. 116. Student classification: p. 115.
Transcribed 2026-10-08. Interpretations are logged in docs/ASSUMPTIONS.md
and tagged "# A<n>" below. Confirm against the catalog in force for each cohort.

NOT IN THE CATALOG: which terms each course runs. `offered` is omitted, so every
course is treated as available every term until registrar schedules are added.

Requirement expressions (used by `prereq`):
  {course: CODE}                      passed CODE in an earlier term
  {course: CODE, min_grade: C}        ...with at least this grade
  {course: CODE, concurrent: true}    earlier term OR the same term (catalog "corequisite")
  {placement: KEY}                    student holds this placement / test result
  {classification: junior}            sophomore 30+, junior 60+, senior 90+ credits earned
  {all: [expr, ...]} / {any: [expr, ...]}

Placement keys used in this file:
  FAS0210_WAIVED     tested out of FAS 0210
  FRN3210_ELIGIBLE   French certificate or earlier FRN courses place the student in FRN 3210
  FRN_EXEMPT         C2 French certificate; French requirement waived
  CIVIC_ENGAGEMENT_MET  civic engagement met through an SL course or CIP 2000
