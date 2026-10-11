---
name: ship
description: Check, commit and push finished Lumen work. Use after completing any piece of work in this repo (engine change, UI feature, docs) or when the user says "commit", "push" or "ship it".
---

# Ship finished work

Lumen commits and pushes automatically (user approved 2026-10-11). Never force-push.

1. **Check.** From the repo root:
   - `make test` (pytest for all three services) must pass.
   - `make lint` (ruff + eslint) must pass. If ruff only reports formatting, run `make fmt`.
   - If `frontend/` or `services/audit/src/audit/schemas.py` changed:
     `cd frontend && npx tsc --noEmit`.
   - If UI behaviour changed, run the `ui-check` skill as well.
2. **Update status docs** when a roadmap item is done or behaviour changed:
   - CLAUDE.md "Status" (done / not built yet) and the audit layout list.
   - docs/ROADMAP.md checklist.
   - docs/ASSUMPTIONS.md for any new catalog or planner interpretation (next `A<n>`).
3. **Commit** in small logical commits: one per feature or fix, docs with the change
   they describe. Imperative subject under ~72 characters, a short body saying why,
   and end with the Co-Authored-By line from the session's attribution instructions.
   Never stage `data/raw/`, `.env*` or anything identifying a student.
4. **Push:** `git push origin main`, then `git status -sb` should show no
   ahead/behind count.
5. Tell the user what was committed (hashes and subjects) and that it is pushed.
