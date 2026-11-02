---
name: add-program
description: Add a catalog edition or a degree program to Lumen (courses, prerequisites, program rules) from an AUI Academic Catalog PDF and the program's course-sequence flowchart. Use whenever the user supplies a new catalog, flowchart or program (BSGE, BSEMS, BSRESE, Communication Studies, Business Administration...).
---

# Add a catalog edition or a program

An edition is a folder `data/catalog/<edition>/` (e.g. `2025-2026`): `courses.yaml` (every
course, shared by all programs), `programs/<code>.yaml` (one degree each), `descriptions.yaml`,
`overrides.yaml`, `parse_report.md`. Read `docs/ASSUMPTIONS.md` first; log every interpretation
there (next free A-number) and tag the YAML line `# A<n>`.

## 1. Courses (once per edition)

1. Download the catalog PDF into its own scratch folder (never into the repo). Find the PDF
   pages of the course descriptions (`pdftotext -layout`, look for the first course header such as
   "CSC 1401 Computer Programming (4 SCH)", and where graduate courses start).
2. Write `data/catalog/<edition>/overrides.yaml` (copy `2025-2026/overrides.yaml`): `entry_years`,
   `macros` (phrases like "completion of all FAS courses"), per-course fixes, `extra_courses`
   (placeholders MINOR/FREE/SPEC, courses with no description page). The minors the program may take
   go in its `minors:` list; their course rules in the edition's `minors.yaml` (A69).
3. `uv run --project services/audit python scripts/build_catalog.py catalog.pdf <edition> <first> <last>`.
   It writes courses.yaml, descriptions.yaml and parse_report.md and refuses a catalog with an
   unknown reference or a prerequisite cycle.
4. Read parse_report.md for the courses the programs use (ambiguous wording, text not
   understood, dropped references). Settle each with an override and a `note`; log the reading in
   ASSUMPTIONS. Never edit courses.yaml by hand: it is regenerated.
5. When an older edition already has hand-checked data (2023-2025), compare prerequisites for the
   shared courses and explain every difference (catalog change or a modelling choice).

## 2. A program (per edition)

1. Read the program pages (`pdftotext -layout -f N -l M`): areas, tables of course codes, specializations
   or thematic areas, free electives, the stated total SCH. Copy the General Education block from
   a sibling program of the same school.
2. Write `programs/<code>.yaml` (template: `2025-2026/programs/bscsc.yaml`): `all` / `choose`
   (list and/or pattern) / `open` groups; `specialization_label: Thematic area` for engineering.
   Cite catalog pages in comments.
3. **Look at the flowchart as an image** (`pdftoppm -r 110 -png chart.pdf out`, then Read the PNG):
   the catalog's text tables drop courses (BSGE's EGR 3310). Every course on the chart must be in
   the rules, and the area totals must match the stated degree total.
4. Add the edition and program to nothing else: `tests/test_programs.py` picks every program up and
   checks (a) group credits equal the stated total, (b) a complete clean plan can be generated for
   every specialization. Run `cd services/audit && uv run pytest -q`.
5. `ui-check`: `editions_check.py` (selection works), then the other checks. Update `CLAUDE.md`
   status, `docs/ROADMAP.md` and `docs/DATA_PROVENANCE.md` (source, date, no personal data).

Programs given as tables or booklets instead of flowcharts (Communication Studies, Business
Administration) follow the same steps; the totals test is then the main safeguard, so state the
stated totals in the commit message.
