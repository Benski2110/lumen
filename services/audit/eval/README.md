# Audit accuracy against reference cases

The test suite mostly checks the audit engine against itself: the program tests ask the planner to build
a plan and then ask the checker whether it is valid, and both read the same rule files, so a rule typed
wrongly passes both. This folder holds **reference cases**: plans whose correct result was worked out by
a person, and a report of where Lumen agrees and where it does not.

```
make eval-audit      # from the repository root; writes docs/eval/audit.md
```

## Rules

1. **The expected result is never produced by running Lumen**, and never read off the program YAML
   files (that would again be Lumen checking itself). It comes from a person (a mentor, the CLE, an
   advisor) or from an official AUI course-sequence chart, and the case says which, how and when.
2. **A disagreement is never settled in the same sitting** by editing the expected result or the engine.
   It is listed in the report for the owner to take to the Mentor Admins; only then is the engine, the
   data or the case changed, and the reason is logged in docs/ASSUMPTIONS.md.
3. **No personal data.** A case has an invented ID, no name, no student ID, and nothing copied from a
   real transcript without the CLE's approval. Rebuild a real plan with invented grades if needed.
4. Cases are labelled by kind so the report separates them: `hand-audited` (a person audited a plan),
   `official-sequence` (a student who follows the official course-sequence chart exactly should have
   no problems and every group met) and `program-sheet` (a student who has completed exactly what an
   official program sheet lists; the sheet prints no semester order, so no sequence is claimed).
5. The report states how many cases there are and of which kind. With no cases it says so and claims
   nothing.

## A case

One YAML file in `cases/`; the file name is the case id. Only the fields under `expected` that you write
are compared.

```yaml
kind: hand-audited               # or: official-sequence
source:
  by: "peer mentor (initials)"   # who produced the expected result
  how: "audited by hand against the 2026 catalog p. 125 and the program sheet"
  date: 2026-11-21
plan:                            # the audit service's Plan model (services/audit/src/audit/schemas.py)
  program: BBA
  catalog_year: 2025-2026
  specialization: FIN
  placements: []
  completed:
    - {course: ACC2301, grade: B}
  terms:
    - {term: fall, year: 2026, courses: [ACC2302, ECO1300]}
expected:
  credits: 62                    # degree credits counted (completed and planned, each course once)
  graduates: false               # no problems and every requirement group met
  unmet_groups: [concentration]  # ids of the groups still unmet
  problems:                      # what the audit should report, by kind and course
    - {kind: PREREQ_UNMET, course: FIN3302}
```

`ignore_problems: [CODE, ...]` (under `expected`) lists problem kinds the source says nothing about, which
are then not compared and are named in the report. Use it only for that: an official chart prints no
credit-load rule, so its own semesters can trigger load warnings (`CREDIT_OVERLOAD_APPROVAL`,
`CREDIT_UNDERLOAD`) that say nothing about whether Lumen is right. Never use it to hide a finding.

`kind` values of problems are the audit's issue codes (the same ones the planner shows). Group ids are
those of the program's YAML. Leave out any field you are not sure about.

## One-page form for a mentor who audits a plan by hand

Fill in one per plan, on paper or on screen.

| Field | Your answer |
|---|---|
| Program and catalog year (2023-2025 or 2025-2026) | |
| Specialization or concentration, minor | |
| Courses completed, with grades | |
| Courses planned, by semester (fall, spring, summer, year) | |
| Degree credits this plan counts toward the degree | |
| Requirement groups still unmet (name them) | |
| Problems: course and what is wrong (prerequisite not met, load too heavy, and so on) | |
| Does this student graduate on this plan? Yes / No | |
| Your name or initials, the date, and what you checked it against | |

## Cases written so far (2026-11-21)

Official-sequence cases from the BSCSC course-sequence charts supplied by the owner (the AUI charts
"BSCSC Course Sequence, Catalog 2023-2025", updated December 20, 2023, and "Catalog 2025-2026",
updated July 17, 2026): one case per specialization whose chart sequence can be followed literally in
eight semesters. The chart's specialization slots are generic, so each is filled with the
specialization's required courses and one elective, ordered by the prerequisites printed on the chart's
specialization page. Choice slots take the first course the chart lists; open slots are Lumen's MINOR
and FREE placeholders.

Not written, because the chart's own prerequisites make an eight-semester path impossible:
- 2023-2025 Computer Systems: no specialization course has its prerequisites met in semester 6
  (CSC 3351 and CSC 3326 are themselves in semester 6).
- 2025-2026 Cybersecurity: CSC 4310 needs CSC 4308, which needs CSC 3371 (semester 7), so the two
  cannot both fit before semester 8 ends; its three 1 SCH electives have no course codes.
Both are findings about the charts, not about Lumen.

BBA 2025-2026, from the School of Business Administration's program sheet (Catalog 2025-2026, ver. Oct 2025):
one `program-sheet` case per concentration (nine), each a student who has completed the 40 SCH of General
Education, the 50 SCH Business core, the concentration's 15 SCH, a minor and free electives (placeholders).
The sheet has no semester order, so these are not sequence cases. Limit, stated in each case: Lumen's BBA
2025-2026 data was itself transcribed from this sheet (A71), so these cases check that the transcription and
the totals agree with the sheet, not that the sheet was understood correctly. Only 2025-2026 is covered:
the 2023-2025 BBA edition follows the catalog, and no 2023-2025 program sheet has been supplied.

BSCSC 2026-2027 (chart updated October 26, 2026): four official-sequence cases (ACS, AI, BDA, SE). Computer Systems is not
written because the chart strikes through CSC 3373, and Cybersecurity because CSC 4310 cannot follow CSC 4308 within eight
semesters. These cases run against the provisional 2026-2027 edition (A75), so they check the chart against the
2025-2026 course data it inherits, not against a published catalog.
