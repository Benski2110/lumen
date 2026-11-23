# Release and rollback checklist

Lumen runs on one machine, so a "release" is: prove the current commit works, mark it with a tag,
and be able to come back to it. Tags are named bookmarks on a commit, not branches.

The version shown at the capstone defence is the tag **`v1.0-defence`**.

## Before a release

Do these in order, from the repository root. Stop at the first failure.

1. **Clean tree.** `git status -sb` shows nothing modified (untracked `.agents/` and `skills-lock.json`
   are the user's, leave them) and `main` is level with `origin/main`.
2. **Settings present.** `.env` has `JWT_SECRET` (32+ characters) and `POSTGRES_PASSWORD`; `docker
   compose config` prints without a "required variable" error. (Never print or commit `.env`.)
3. **Tests and lint.** `make test` then `make lint`, both green. The audit suite takes 15 to 17
   minutes; if one solver test fails under load, rerun it alone (`uv run pytest -q --lf`) before
   concluding anything.
4. **Rebuild what changed.** `docker compose up -d --build <service>` for each service whose code
   changed (a restart keeps the old image); after a change to `data/` only, `docker compose restart
   audit recommendations`. For the website: stop the old one (`kill $(lsof -tiTCP:3000 -sTCP:LISTEN)`),
   then `make web` and wait for "Ready in".
5. **Health.** `curl localhost:8001/health`, `:8002/health` and `:8003/health` all answer `ok`; the
   website answers on `http://localhost:3000`.
6. **Browser checks.** Start the users service with the throwaway codes and raised limits
   (`LUMEN_REGISTER_PER_HOUR=500 LUMEN_LOGIN_PER_MINUTE=200 MENTOR_INVITE_CODE=check-code
   ADVISOR_INVITE_CODE=check-advise docker compose up -d users`), run the ui-check scripts one after
   another (see `.claude/skills/ui-check/SKILL.md`), then restore the real settings
   (`docker compose up -d users`) and delete the throwaway accounts
   (`delete from users.account where email like 'check%@example.com'`).
7. **Audit and answer quality** (when rules or data changed). `make eval-audit` (writes
   `docs/eval/audit.md`: read any new disagreement before moving on); `make eval-ask` only when Ask
   Lumen changed, since it spends the model's daily allowance.
8. **Docs match.** `docs/ASSUMPTIONS.md` has an entry for every new interpretation; the test report
   (`scripts/test_report.py`) is regenerated if the numbers in it changed.

## Tag the release

```bash
git tag -a v1.0-defence -m "What was presented at the capstone defence"
git -c credential.helper= -c credential.helper='!gh auth git-credential' push origin v1.0-defence
```

Use a new name for each later release (`v1.1`, `v1.2`). Never move or delete a tag that was
presented: tag the fix as a new version instead.

## Roll back to a tagged release

Rolling back means running the code of that tag again. The database is not rolled back: the data
stays as it is, and a newer version's extra columns are simply ignored by the older code (Lumen adds
columns with `ADD COLUMN IF NOT EXISTS` and has no migrations that remove anything).

```bash
git switch --detach v1.0-defence          # look at that exact commit (nothing on main changes)
docker compose up -d --build              # services back to that code
kill $(lsof -tiTCP:3000 -sTCP:LISTEN); make web
curl localhost:8001/health && curl localhost:8002/health && curl localhost:8003/health
```

Come back to the newest work with `git switch main`, then rebuild the same way.

If you only need the files of one older version without switching, `git show v1.0-defence:<path>`
prints a single file as it was.

## After rolling back or releasing

- Sign in once as a demo account and open the planner and Ask Lumen, so the first page load is not the
  slow one in front of an audience.
- Tell whoever is waiting which tag is running.

## What this does not give you

There is no second copy of the system running beside the first (blue-green), so a release or a
rollback means about a minute of restart. The database has no migrations, so a change that renames or
removes a column cannot be rolled back by code alone. Both would need to change before Lumen is
hosted for real users.
