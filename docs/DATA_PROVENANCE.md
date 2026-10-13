# Data provenance and privacy

Required by proposal §4.3 before any data is collected.

## Approval

| Body | Request sent | Status | Reference |
|---|---|---|---|
| CLE | — | Draft ready; not yet sent | — |
| Ethics / data-protection office | — | Not yet requested | — |

## Datasets

| Dataset | Source | How obtained | Date | Contains PII? | Location |
|---|---|---|---|---|---|
| BSCSC catalog 2024-2025 | AUI Academic Catalog 2024-2025 V2, pp. 115-116, 193-199 and course descriptions | Public PDF from aui.ma (https://aui.ma/hubfs/Academic%20Catalog%202024-2025%20V2.pdf), transcribed by hand | 2026-10-08 | No | data/catalog/2023-2025/courses.yaml, programs/bscsc.yaml |
| Course descriptions | AUI Academic Catalog 2024-2025 V2, pp. 222 onward (same public PDF) | Extracted by scripts/extract_descriptions.py (pdftotext), for the courses in courses.yaml | 2026-10-13 | No | data/catalog/2023-2025/descriptions.yaml |
| Transcript layout | One AUI unofficial transcript PDF (the student's own), read only to learn the layout | Provided by the student | 2026-10-13 | Yes: **not stored**; the parser tests use an invented transcript (`frontend/src/lib/transcript/fixture.ts`) | Nowhere |
| Engine test catalog | Written by hand, simplified, not AUI data | — | 2026-10-08 | No | services/audit/tests/fixtures/sample.yaml |

## Rules

- No personally identifiable student records are stored anywhere in this repository.
- Historical academic data is aggregated and anonymized before it enters `data/`.
- Raw exports, if any, live only in `data/raw/`, which is git-ignored.
