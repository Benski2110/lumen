---
name: catalog-rule
description: Add or change a degree rule in a Lumen catalog edition (any program) (course, prerequisite, requirement group, specialization, credit bound). Use whenever a file under data/catalog/<edition>/ needs editing or a catalog interpretation question comes up.
---

# Change a catalog rule

`data/catalog/<edition>/courses.yaml` (courses, shared by every program of the edition) and
`data/catalog/<edition>/programs/<code>.yaml` (one degree) are the source of truth. Rules come from the AUI Academic
Catalog 2024-2025. The course rules of a **minor** are in `data/catalog/<edition>/minors.yaml` (A69); a program lists
the minors it may take in its own `minors:` list, and a minor named there without rules is checked as 15 open credits.

1. **Find the source.** Note the catalog page for the rule. If the user gives no page,
   ask for it, or say clearly that the rule is uncited.
2. **Edit the YAML.** Follow the notation at the top of the file (`course`,
   `min_grade`, `concurrent`, `placement`, `classification`, `all`, `any`; groups use
   `all` / `choose` / `open`). Course codes have no space (`CSC1401`). Add a comment
   with the page and the catalog's exact wording when it is not obvious.
3. **Log interpretations.** If the catalog wording is ambiguous or you simplified it,
   add the next `A<n>` row to docs/ASSUMPTIONS.md (columns: id, interpretation,
   status: Unconfirmed / Simplification / Design choice / Working assumption) and tag
   the YAML line with `# A<n>`.
4. **Test.**
   - Data checks go in `services/audit/tests/test_bscsc.py` (real catalog).
   - Engine behaviour tests stay on `tests/fixtures/sample.yaml`, so data edits never
     break them. In the fixture, SYS is deliberately unsatisfiable; use THY or PRE.
   - Run `cd services/audit && uv run pytest -q`. `test_full_four_year_plan_is_clean_*`
     and `test_generated_plan_is_clean_*` must stay green for all five
     specializations (ACS, AI, BDA, CSYS, SE), at 134 credits.
5. Ship with the `ship` skill.

Placement keys used by prerequisites (`FAS0210_WAIVED`, `FRN3210_ELIGIBLE`,
`FRN_EXEMPT`) are also listed in `frontend/src/components/planner/SetupBar.tsx`; update
that list when adding a placement.
