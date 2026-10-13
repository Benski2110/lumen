# Rule assumptions

Interpretations made where the catalog is unclear or the engine simplifies a rule.
Source: AUI Academic Catalog 2024-2025 (V2). Each item should be confirmed with the
CLE or the SSE; mark it confirmed with the date and who confirmed it.
Tags like `# A7` in the files under `data/catalog/` point here.

| # | Assumption | Status |
|---|---|---|
| A1 | Letter grades are A, A-, B+, B, B-, C+, C, C-, D+, D, F; D or above passes. P passes, NRP fails, and P satisfies no letter-grade minimum. | Unconfirmed |
| A2 | A course planned but not yet taken is assumed passed with any required minimum grade. | Design choice |
| A3 | A catalog "corequisite" can be met in the same term or an earlier one. | Unconfirmed |
| A4 | The catalog does not say which terms each course runs, so every course is treated as offered every term. | Needs registrar schedules |
| A5 | Load: 12–17 SCH normal; 18–20 is flagged as needing a 3.00 CGPA or approval; over 20 is an error; summer max 7 (p. 116). FAS 0210's non-degree credits count toward the term load. | From catalog |
| A6 | ENG 1301's prerequisite "pass all Language Center modules" is not modelled; the tool assumes the student has finished the Language Center. | Unconfirmed |
| A7 | FRN 3210 placement comes from a French certificate or earlier non-degree FRN courses. Students give it as the `FRN3210_ELIGIBLE` placement; C2 holders use `FRN_EXEMPT`. The rule that French cannot be taken in the first semester is not modelled. | Unconfirmed |
| A8 | Civic engagement (1 SCH) is SLP 1101, CIP 2000, or any course with an SL component. Only SLP 1101 is modelled; the others are recorded as the `CIVIC_ENGAGEMENT_MET` placement. | Unconfirmed |
| A9 | CSC 3326 also accepts BAI 3301, a business course outside this catalog; that alternative is not modelled. | Unconfirmed |
| A10 | CSC 3347 and CSC 3348 list "CSC 3308 or CSC 3309". CSC 3308 has no entry in the 2024-2025 catalog, so only CSC 3309 is modelled. | Unconfirmed |
| A11 | CSC 4307's "CSC3326, CSC3351 or MIS 3301, and Junior classification" is read as CSC 3326 and CSC 3351 and Junior (the stricter reading, MIS 3301 is not accepted as an alternative). | Working assumption, revisit with the program lead |
| A12 | Special Topics (CSC 4399) also needs SSE approval; only Junior classification is checked. | Simplification |
| A13 | EGR 4300's "ENG 2303, FRN 3310, or equivalent" is read as ENG 2303 only (FRN 3310 and "equivalent" are not accepted). | Working assumption, revisit with the program lead |
| A14 | EGR 4402's "completion of the GER Arabic/French requirement" is read as one passed Arabic course plus FRN 3210 (or a French exemption). The "last regular semester" rule is not modelled. | Unconfirmed |
| A15 | Each course counts toward one requirement only (p. 195). Groups are filled in this order: fixed lists, then choice lists, then the 3000/4000-level computing elective, then minor and free electives. This is greedy and could misassign courses when choice lists overlap. | Design choice |
| A16 | Minor and free-elective content is not checked, only credit totals. Planners use placeholder slots `MINOR1`–`MINOR5` and `FREE1`–`FREE2`. | Simplification |
| A17 | Specialization overlap rules (choosing a replacement when two specializations share a course) are not modelled; a plan has one specialization. | Simplification |
| A18 | The plan generator (stage 2) lets the final term fall below the 12-SCH minimum, since a graduating student only takes what is left. Earlier terms below the minimum are allowed but penalised, so the generator may add an elective to keep a student full-time. The validator still flags every underloaded term. | Unconfirmed |
| A19 | The generator never schedules a retake of a passed course to raise its grade. If a later course needs a higher grade than the one on record, generation reports no feasible plan. | Simplification |
| A20 | When several plans are equally fast, the generator prefers lower-level courses earlier (1000-level before 4000-level). The catalog gives no recommended sequence, and without this FYE 1101 could land in the final term. | Design choice |
| A21 | A What-If specialization switch may drop planned (not yet taken) courses that only the old specialization required; the repair keeps them if they still count toward another requirement, e.g. the computing elective. Completed courses are never dropped. | Design choice |
| A22 | The planner treats minor and free-elective slots like 3000-level courses when ordering, and avoids more than two of them in one semester, so they spread through the degree. The catalog gives no recommended timing for minors. Soft rule: a student's own plan is not changed to enforce it. | Design choice |
| A23 | A+ (above A) and W (withdrawal) are accepted grades. Both appear on real AUI transcripts, but the catalog page is not cited yet. A+ passes like A; W earns no credit and is not a fail, so the course is still needed. | Unconfirmed: find the catalog page |
| A24 | Not modelled: a rule that D+ and D earn credit but do not satisfy major or prerequisite requirements until retaken (from an early draft, source unknown). Lumen applies only the minimum grades the catalog lists per prerequisite (e.g. C in CSC 1401 for CSC 2302). | Open: ask the program lead |
| A25 | Transcript import (layout learned from one AUI "Unofficial Transcript" printed from my.aui.ma): the Repeat column's `*` marks an attempt a later repeat replaced and is ignored, `R` is the attempt that counts; for a course attempted twice without marks the later one counts. A repeat does not need to be passed to replace the earlier attempt. | Reading of the printout |
| A26 | Transcript grades: `CR` is read as `P`; `WIP` rows are courses in progress and are planned in their semester, not completed; `NG` rows (lab sections, section ending in `L`) have no credit and are skipped; other grades Lumen does not use (for example `I`) are skipped with a warning. | Reading of the printout |
| A27 | A transcript row whose section ends in `SL` is a service-learning component; it marks civic engagement as met (placement `CIVIC_ENGAGEMENT_MET`, catalog p. 197 note in the BSCSC program file). | Matches the note in the BSCSC program file |
| A28 | Courses on a transcript that are not in the catalog file cannot be audited. The mentor decides whether each passed one fills a minor slot, a free elective slot (credits only, A16) or nothing; a 4-SCH course fills a 3-SCH slot. Transfer credits are not read. | Design choice |
| A29 | Catalog editions: a student follows the edition in force when they entered (fall 2023 and 2024 entrants: 2023-2025; later ones: their own edition). Students who entered before 2023 are held to the oldest supported edition, 2023-2025, and the planner says so. A plan with no catalog year means the oldest edition. | Design choice, confirm with the program lead |
| A30 | The existing rules were transcribed from the 2024-2025 catalog and serve as the 2023-2025 edition, whose course-sequence chart agrees apart from eight courses it lists that the file does not model: ART1399, COM2327 (see the note in the BSCSC program file), COM2403, CSC2309, CSC3308 (A10), CSC4301, ECO2301, ECO2302. Check these against the 2023-2025 catalog. | To verify |
