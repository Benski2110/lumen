# Audit accuracy against reference cases

Run 2026-11-21 17:26, code `9bd347a+changes`. Cases: `services/audit/eval/cases/`, each with the verdict a
person wrote down and who produced it. Rerun with `make eval-audit`.

**Lumen agrees on 12 of 22 cases.**

| Kind | Agrees |
|---|---|
| Official sequence | 4 of 13 |
| Program sheet | 8 of 9 |

| Case | Kind | Program | Edition | Source | Result |
|---|---|---|---|---|---|
| bba-2025-2026-bai-program-sheet | program-sheet | BBA BAI | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-fin-program-sheet | program-sheet | BBA FIN | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-fit-program-sheet | program-sheet | BBA FIT | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-ib-program-sheet | program-sheet | BBA IB | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-lscm-program-sheet | program-sheet | BBA LSCM | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-mgt-program-sheet | program-sheet | BBA MGT | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-mkt-program-sheet | program-sheet | BBA MKT | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bba-2025-2026-sde-program-sheet | program-sheet | BBA SDE | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | DISAGREES |
| bba-2025-2026-tim-program-sheet | program-sheet | BBA TIM | 2025-2026 | AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 | agrees |
| bscsc-2023-2025-acs | official-sequence | BSCSC ACS | 2023-2025 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2023-2025, last updated December 20, 2023 | agrees |
| bscsc-2023-2025-ai | official-sequence | BSCSC AI | 2023-2025 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2023-2025, last updated December 20, 2023 | agrees |
| bscsc-2023-2025-bda | official-sequence | BSCSC BDA | 2023-2025 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2023-2025, last updated December 20, 2023 | agrees |
| bscsc-2023-2025-se | official-sequence | BSCSC SE | 2023-2025 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2023-2025, last updated December 20, 2023 | agrees |
| bscsc-2025-2026-acs | official-sequence | BSCSC ACS | 2025-2026 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 | DISAGREES |
| bscsc-2025-2026-ai | official-sequence | BSCSC AI | 2025-2026 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 | DISAGREES |
| bscsc-2025-2026-bda | official-sequence | BSCSC BDA | 2025-2026 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 | DISAGREES |
| bscsc-2025-2026-csys | official-sequence | BSCSC CSYS | 2025-2026 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 | DISAGREES |
| bscsc-2025-2026-se | official-sequence | BSCSC SE | 2025-2026 | AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 | DISAGREES |
| bscsc-2026-2027-acs | official-sequence | BSCSC ACS | 2026-2027 | AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 | DISAGREES |
| bscsc-2026-2027-ai | official-sequence | BSCSC AI | 2026-2027 | AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 | DISAGREES |
| bscsc-2026-2027-bda | official-sequence | BSCSC BDA | 2026-2027 | AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 | DISAGREES |
| bscsc-2026-2027-se | official-sequence | BSCSC SE | 2026-2027 | AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 | DISAGREES |

## Disagreements

To take to the Mentor Admins; never settled by editing
the expected result or the engine in the same sitting.

### bba-2025-2026-sde-program-sheet

- degree credits: expected 129, Lumen counts 128
- graduates: expected True, Lumen says False
- unmet requirement groups: expected none, Lumen says ['concentration']
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: REQUIREMENT_UNMET

Expected result by: AUI School of Business Administration, BBA Program Sheet, Catalog 2025-2026, ver. Oct 2025 (2026-11-21); how: the case file.

### bscsc-2025-2026-acs

- degree credits: expected 134, Lumen counts 133
- graduates: expected True, Lumen says False
- problem reported but not expected: COREQ_UNMET ENG1301
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: PREREQ_UNMET CSC3326
- problem reported but not expected: REQUIREMENT_UNMET
- problem reported but not expected: UNKNOWN_COURSE SLP1101

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 (2026-11-21); how: the case file.

### bscsc-2025-2026-ai

- degree credits: expected 134, Lumen counts 133
- graduates: expected True, Lumen says False
- problem reported but not expected: COREQ_UNMET ENG1301
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: PREREQ_UNMET CSC3326
- problem reported but not expected: REQUIREMENT_UNMET
- problem reported but not expected: UNKNOWN_COURSE SLP1101

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 (2026-11-21); how: the case file.

### bscsc-2025-2026-bda

- degree credits: expected 134, Lumen counts 133
- graduates: expected True, Lumen says False
- problem reported but not expected: COREQ_UNMET ENG1301
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: PREREQ_UNMET CSC3326
- problem reported but not expected: REQUIREMENT_UNMET
- problem reported but not expected: UNKNOWN_COURSE SLP1101

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 (2026-11-21); how: the case file.

### bscsc-2025-2026-csys

- degree credits: expected 134, Lumen counts 133
- graduates: expected True, Lumen says False
- problem reported but not expected: COREQ_UNMET ENG1301
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: PREREQ_UNMET CSC3326
- problem reported but not expected: REQUIREMENT_UNMET
- problem reported but not expected: UNKNOWN_COURSE SLP1101

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 (2026-11-21); how: the case file.

### bscsc-2025-2026-se

- degree credits: expected 134, Lumen counts 133
- graduates: expected True, Lumen says False
- problem reported but not expected: COREQ_UNMET ENG1301
- problem reported but not expected: CREDITS_SHORT
- problem reported but not expected: PREREQ_UNMET CSC3326
- problem reported but not expected: REQUIREMENT_UNMET
- problem reported but not expected: UNKNOWN_COURSE SLP1101

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (134 SCH), Catalog 2025-2026, last updated July 17, 2026 (2026-11-21); how: the case file.

### bscsc-2026-2027-acs

- graduates: expected True, Lumen says False
- problem reported but not expected: PREREQ_UNMET CSC3326

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_OVERLOAD, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 (2026-11-21); how: the case file.

### bscsc-2026-2027-ai

- graduates: expected True, Lumen says False
- problem reported but not expected: PREREQ_UNMET CSC3326

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_OVERLOAD, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 (2026-11-21); how: the case file.

### bscsc-2026-2027-bda

- graduates: expected True, Lumen says False
- problem reported but not expected: PREREQ_UNMET CSC3326

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_OVERLOAD, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 (2026-11-21); how: the case file.

### bscsc-2026-2027-se

- graduates: expected True, Lumen says False
- problem reported but not expected: PREREQ_UNMET CSC3326

Not compared (the source says nothing about them): CREDIT_OVERLOAD_APPROVAL, CREDIT_OVERLOAD, CREDIT_UNDERLOAD.

Expected result by: AUI official chart, BSCSC Course Sequence (136 SCH), Catalog 2026-2027, last updated October 26, 2026 (2026-11-21); how: the case file.

