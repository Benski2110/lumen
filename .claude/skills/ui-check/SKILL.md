---
name: ui-check
description: Check the Lumen planner UI end to end in a real browser (Still needed list, suggestions, drag-and-drop, live validation, Fix problems, What-If, persistence) and take screenshots. Use after changing anything in frontend/ or behaviour the planner shows, before shipping.
---

# Check the planner UI in a browser

1. **Start the servers** if they are not already up (check with
   `curl -s localhost:8001/health` and `curl -s -o /dev/null -w "%{http_code}" localhost:3000`):
   - Audit API: `cd services/audit && uv run uvicorn audit.api:app --reload --port 8001`
   - Web: `cd frontend && npm run dev`

   Run both in the background. Without `REDIS_URL` the audit cache is simply disabled.
2. **Run the smoke test.** It drives the system Chrome via Playwright and needs no browser
   download:

   ```bash
   uv run --with playwright python .claude/skills/ui-check/ui_check.py <scratch-dir>
   ```

   It clears saved state, starts a Computer Systems plan, adds a course with the list's
   + button, takes the Fall 2026 suggestions, drags a course whose prerequisite is not
   planned from the list into Spring 2027 (expects an error), runs Fix problems (expects
   a valid plan that was not filled in), runs a What-If, reloads (expects the plan to
   persist) and reports console errors.
   Each step prints `ok` or raises with the failing step.
3. **Look at the screenshots** it writes to `<scratch-dir>` (`suggested.png`,
   `broken.png`, `whatif.png`) with the Read tool. Check layout, colours in the issue
   states and that nothing overlaps.
4. If you change the UI's labels or ARIA names, update the selectors in `ui_check.py`
   in the same commit.

Keep screenshots out of the repo; they go in the session scratchpad.

The planner needs an account, so the planner checks (`ui_check.py`, `editions_check.py`,
`transcript_check.py`, `advisor_check.py`) sign in as a new `check-planner*@example.com` student
through `session.py` (users service on 8002 must be up) and reload only after the plan is saved.
Delete those accounts afterwards with the cleanup command below.

The intro splash is skipped in Playwright (`navigator.webdriver`), so the checks are not blocked.
To see or screenshot it, open a page with `?intro=1` (it plays for about 3.5 s).

## Account flow (users service)

With the users service up as well (`docker compose up -d postgres users`, port 8002), run
`uv run --with playwright python .claude/skills/ui-check/account_check.py <scratch-dir>`.
It registers a throwaway account, checks the plan is saved to it and follows to a second
browser, then profile, sign out and a wrong password. It leaves `check*@example.com` rows
in Postgres; delete them with
`docker compose exec -T postgres psql -U lumen -c "delete from users.account where email like 'check%@example.com'"`.

## Mentor dashboard (users service)

Mentor sign-up is closed unless the users service has `MENTOR_INVITE_CODE`. Start it with a
throwaway code, run the check with the same code, then restart it without one:

```bash
MENTOR_INVITE_CODE=check-code docker compose up -d users
MENTOR_INVITE_CODE=check-code uv run --with playwright python .claude/skills/ui-check/mentor_check.py <scratch-dir>
docker compose up -d users   # closes mentor sign-up again
```

It makes a mentor through the API, registers a student who saves a plan and picks that mentor
on Profile, then signs in as the mentor and opens the dashboard from the menu. Delete the
`check%@example.com` accounts afterwards (same command as above; their mentor links go with them).

## Plan approval (planner header and mentor dashboard)

Same throwaway-code setup as the mentor check, then
`MENTOR_INVITE_CODE=check-code uv run --with playwright python .claude/skills/ui-check/review_check.py <scratch-dir>`.
A freshman with a complete generated plan and that mentor (made through the APIs) sends the plan
from the planner header ("Mentor approval" line); the mentor sends it back with a comment, the
student sends it again, the mentor approves it; an edit afterwards shows as changed on both sides.

## Advisor clearance (advisor dashboard)

Start `users` with both throwaway codes (`MENTOR_INVITE_CODE=check-code
ADVISOR_INVITE_CODE=check-advise docker compose up -d users`), run
`MENTOR_INVITE_CODE=check-code ADVISOR_INVITE_CODE=check-advise uv run --with playwright python .claude/skills/ui-check/advising_check.py <scratch-dir>`,
then restart `users` without them. The advisor signs up through the form ("AUI advisor") and lands on
`/advising` without the student tools in the bar or menu (no "Add a student" box); a student with
a mentor-approved plan chooses that advisor on Profile ("Choose your advisor") and appears under
"Ready to clear", also on Home (`/` is the advisor home: "1 student is ready for you to clear"
with its Clear button; the advisor's Profile shows "Your students", no "Saved plan"); the advisor opens View plan, and clears the next semester (the
student moves to "Cleared"); the student sees it in the planner header and the advisor on Profile,
then signs out from the account button (initials) in the top bar; a change to the cleared semester
shows under "Not ready yet".

## Exchange courses (Profile and mentor approval)

Same throwaway-code setup as the mentor check, then
`MENTOR_INVITE_CODE=check-code uv run --with playwright python .claude/skills/ui-check/exchange_check.py <scratch-dir>`.
A student (made through the API, with a plan and that mentor) adds two exchange courses by hand
on Profile (a free elective and an AUI course), both "Pending mentor check"; the mentor uses
"Approve all" on /mentor; the student sees "Approved by", changes one match and sees it pending
again. For the import dialog's exchange section, build an invented Transcript report with
`buildReport` (a row with `organization`) and render it with `make_transcript.py` at a 5 pt font:
at 9 pt pdf.js joins that layout's tight header words and nothing is read.

## Category bar

`uv run --with playwright python .claude/skills/ui-check/category_check.py <scratch-dir>` (audit and
users services and `make web-dev`; no invite codes). An invented plan with some courses dated as
taken: the chips above the semesters count courses per category, picking one lights its courses in
planned and taken semesters and fades the rest, picking it again clears, and "Counts toward nothing"
lights only the courses no requirement uses.

## Advisor page and shared concerns

With the full stack running (`MENTOR_INVITE_CODE` and `LLM_API_KEY` in `.env`), run
`uv run --with playwright python .claude/skills/ui-check/advisor_chat_check.py <scratch-dir>`.
A student with a real four-semester plan asks about failing CSC2302 on `/advisor`, checks the
"Lumen checked your plan" fact, shares the conversation, and the mentor reads and resolves it on
`/mentor`. Each run spends a few of the free tier's daily requests.

## Advisor tab (recommendations service)

With the recommendations service up as well (`docker compose up -d audit recommendations`,
port 8003; the first start downloads the embedding model), run
`uv run --with playwright python .claude/skills/ui-check/advisor_check.py <scratch-dir>`.
It opens `?tool=advisor`, asks for suggestions, adds one and checks the menu link. Without
`LLM_API_KEY` the cards are ranked by similarity and show an info note; that is expected.

## Transcript import with an invented student

`transcript_check.py` needs a real PDF. For a student at a chosen point in the degree, without a
real record, build an invented transcript with the parser's own fixture geometry:
`node --experimental-strip-types dump.mjs > pieces.json` (call `buildTranscript` from
`frontend/src/lib/transcript/fixture.ts` and print `JSON.stringify`), then
`uv run --with reportlab python .claude/skills/ui-check/make_transcript.py pieces.json out.pdf`.
Import it in the planner (set the French placement first, or the rest of the plan cannot be built).

Planner layout (user's pick B, 2026-10-21): the setup controls fold into a "Plan settings" line
(open only for an empty plan; "Edit" opens it, Clear is inside). Completed courses and semesters
already taken are always open (user's request, 2026-10-27, no Show/Hide): a "Completed courses" line
above the card and a "Taken" line per year above its semesters. A check that changes setup on a plan
with semesters clicks "Edit" first; read the choices from the summary line.

## Email verification

`EMAIL_VERIFICATION=on docker compose up -d users`, then `uv run --with playwright python
.claude/skills/ui-check/verify_email_check.py <scratch-dir>` (web app on :3000, Mailpit on :8025; the code
is read from the test inbox), then `docker compose up -d users` to switch it off again and delete the
`check%@aui.ma` accounts (`delete from users.account where email like 'check%@aui.ma'`). A new `@aui.ma`
account lands on `/confirm-email` from every page; a wrong code says how many tries are left; a new code
cannot be asked for within a minute; the right code goes on to `/setup`. The other checks run with it off.

## Setup page (new students and mentors)

`uv run --with playwright python .claude/skills/ui-check/setup_check.py <scratch-dir> <invented.pdf>`
(audit and users services, web app on :3000; make the PDF with `make_transcript.py` from
`buildTranscript` pieces, invented data only). A new student or mentor (`setup_done` false in the users
service; accounts made before 2026-11-01 and advisors count as done) is sent to `/setup` from every page
(`SetupGate`; `RequireAuth` renders nothing meanwhile) until they fill in, on one page: student ID,
baccalaureate, the three Plan settings cards and the transcript (or "I am a new student", which asks for the courses taken in the first semester and
puts them in the plan's first semester).
`setup_check.py` also changes the major on Profile > Academic information (BSCSC to BSEMS) and checks the
saved plan. Other checks skip it: `session.skip_setup(token)` after an API sign-up, `session.finish_setup_ui(pg)`
after a sign-up through the page.

## Plan settings (testing only)

The planner no longer shows Plan settings (the setup page asks for it, 2026-11-01); open
`/planner?testing=1` to get the folded Plan settings row back (Catalog, Program, specialization, minor,
first semester, placements, Clear the whole plan), which is quicker than the setup page when a check
needs a certain plan. `ui_check.py`, `transcript_check.py` and `editions_check.py` use it. The three
cards tick when filled (`lib/setup.ts`); the old glide to the semesters after the third tick was removed
(it made the scrolling crooked). The dropdowns are Apple-style menus in Chrome/Edge/Safari 27 (customizable
select, desktop pointers only); they are still real selects, so `select_option` works. "Add semester" is a
gold button after the last semester, not in the green header.

## Eclipse buttons

`uv run --with playwright python .claude/skills/ui-check/eclipse_check.py <scratch-dir>` (audit and
users services, web app on :3000). `components/ui/EclipseButton.tsx` (adapted from 21st.dev, see
docs/THIRD_PARTY.md; `EclipseButton` is a button, `EclipseLink` a real Next.js link) is the planner
header's Fix problems and Download plan, the Add semester button after the last semester, the send-to-mentor button, the sign-in/create-account
button, Home's two hero buttons, the top bar's Planner and Ask Lumen links, and every other `.btn` button
and button-styled link in the app (user's request, 2026-10-27; sizes `xs`/`sm`/default/`lg`/`icon`, variants
`primary`, `outline` (the old white `.btn`), `panel` on the green panel, `gold`). A test (`eclipse-usage.test.ts`)
keeps the plain `.btn` class to Home's demo buttons and the baccalaureate choices (`auth/BacPicker.tsx`). Left plain on
purpose: tabs, category chips and the sign-in/create switch, text-style links and ✕ / + icon buttons in
lists (dozens per screen), the account avatar and its menu rows, the top bar's Menu toggle (its label is
animated by GSAP) and cards that act as buttons. A mouse over it opens an inverted circle
that follows the pointer and leans the button; the check reads the computed clip-path and transform.
The label is drawn twice (the copy is `aria-hidden`), so find these by role and name
(`get_by_role("button"|"link", name=...)`), not by exact text; `aria-disabled` ones stay inactive. Home also
has text links of the same names in "One plan, three people": the hero's is the first.

## GPA (header, taken semesters, GPA tab)

`uv run --with playwright python .claude/skills/ui-check/gpa_check.py <scratch-dir>`. A student with
two taken semesters of invented grades: the header's GPA, the "Taken" line's per-semester GPA and
the GPA tab (expected grades, new CGPA, the semester GPA needed for a target) are compared with
values the script works out from the catalog's grade points (A62).

## Pre-registration form (advisor review, PDF, verification)

Same two throwaway codes as the advisor check, then
`MENTOR_INVITE_CODE=check-code ADVISOR_INVITE_CODE=check-advise uv run --with playwright --with pypdf python .claude/skills/ui-check/prereg_check.py <scratch-dir>`.
The student adds an alternate on the next semester's card and sends the plan; the mentor approves
(API); the advisor opens "Review form", denies with a reason (the student sees it), undoes, approves
and downloads the PDF (code and signed payload read from its Keywords); `/verify?code=…` (signed
out) shows the record and accepts the PDF, reports a copy with an added course as edited, and no
longer accepts the code or the PDF once the approval is withdrawn (A63).

