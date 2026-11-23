"""Lumen testing and evaluation report (PDF) for the capstone report.

Usage: uv run --project services/recommendations --with playwright python scripts/test_report.py OUT.pdf
Reads the Ask Lumen accuracy set (docs/eval); the test counts, browser flows and load-test table
below are written in by hand: update them (and the dates) from the latest `make test` and runs (last: 2026-11-23).
"""
import html, json, sys
from pathlib import Path

import yaml
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services/recommendations/eval"))
from run import check  # noqa: E402  the accuracy set's own scoring

out = sys.argv[1]
e = html.escape

# ---------- Ask Lumen accuracy: before (first run) and after (latest run, rescored) ----------
cases = yaml.safe_load((ROOT / "services/recommendations/eval/cases.yaml").read_text())
saved = json.loads((ROOT / "docs/eval/ask-lumen-replies.json").read_text())
history = (ROOT / "docs/eval/ask-lumen-history.tsv").read_text().splitlines()[1:]
first = history[0].split("\t")
before = {}
for part in first[5].split(", "):
    name, score = part.rsplit(" ", 1)
    a, n = score.split("/")
    before[name] = (int(a), int(n))
after, unanswered, wrong = {}, [], []
for c in cases:
    got = saved["replies"].get(c["id"])
    g = c["group"]
    ok, n, ans = after.get(g, (0, 0, 0))
    if got is None or got["error"]:
        unanswered.append(c)
        after[g] = (ok, n + 1, ans)
        continue
    failed = check(got["reply"], c.get("expect", {}))
    if failed:
        wrong.append((c, got["reply"], failed))
    after[g] = (ok + (not failed), n + 1, ans + 1)
right = sum(v[0] for v in after.values())
unanswered_note = "All {} questions were answered in the latest full run.".format(len(cases)) if not unanswered else "{} of the {} questions were not answered in the latest run (the free tier allows 200,000 tokens per rolling day).".format(len(unanswered), len(cases))
answered = sum(v[2] for v in after.values())
total = len(cases)
b_right, b_total = int(first[3]), int(first[4])

def pct(a, b):
    return f"{round(100 * a / b)}%" if b else "–"

rows = []
for g in after:
    ok, n, ans = after[g]
    b = before.get(g)
    bt = f"{b[0]} / {b[1]}" if b else "new group"
    bw = 100 * b[0] / b[1] if b else 0
    aw = 100 * ok / ans if ans else 0
    rows.append(f"""<tr><td>{e(g)}</td><td class=num>{bt}</td><td class=num>{ok} / {ans}{f' <span class=mute>({n - ans} not asked)</span>' if n > ans else ''}</td>
      <td class=bars><div class=bar><span class=before style="width:{bw:.0f}%"></span></div><div class=bar><span class=after style="width:{aw:.0f}%"></span></div></td></tr>""")
acc_rows = "\n".join(rows)
wrong_html = "".join(
    f"<li><b>{e(c['ask'])}</b> Expected: {e(c['why'])} Lumen's answer missed: {e('; '.join(f))}.</li>" for c, _, f in wrong
) or "<li>None among the questions answered.</li>"

# ---------- audit accuracy against reference cases (docs/eval/audit.md, from `make eval-audit`) ----------
import re
audit_md = (ROOT / "docs/eval/audit.md").read_text()
m = re.search(r"agrees on (\d+) of (\d+) cases", audit_md)
audit_ok, audit_n = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
audit_kinds = re.findall(r"^\| (Official sequence|Program sheet|Hand-audited) \| (\d+) of (\d+) \|$", audit_md, re.M)
audit_rows = "".join(f"<tr><td>{e(k)}</td><td class=num>{a} / {n}</td></tr>" for k, a, n in audit_kinds)

# ---------- the report ----------
TESTS = [
    ("Audit engine", 423, "Prerequisite expressions and grades; every program's credits and requirement groups in both catalog editions; a complete generated plan for every specialization; plan repair and What-If; transcript retakes; the HTTP API and its cache; the audit-accuracy comparison; provisional catalog editions.", "10 to 16 min"),
    ("Users service", 72, "Sign-up and invite codes; saved plans; mentors and advisors; plan review; exchange-course approval; signed pre-registration forms and their public verification; meetings and the emails sent for each answer; the refusal to start on a default signing secret.", "9 s"),
    ("Recommendations (Ask Lumen)", 106, "The search library (courses and programs per edition, AUI's regulations, the academic calendar); the facts Lumen checks for each course a student names; course suggestions limited to what the audit allows; the AI connection, with a fake model; the accuracy sets' scoring; a provisional edition is not read.", "10 s"),
    ("Website (frontend)", 172, "Transcript reading (both AUI layouts and scans); plan editing; GPA as AUI computes it; the pre-registration form; review states; sign-in redirects; meeting dates.", "1 s"),
]
test_rows = "".join(f"<tr><td>{e(a)}</td><td class=num>{b}</td><td>{e(c)}</td><td class=num>{d}</td></tr>" for a, b, c, d in TESTS)
total_tests = sum(t[1] for t in TESTS)

FLOWS = [
    ("Planner (smoke test)", "A new student picks a specialization and a French placement, adds a first semester, gets the suggested courses, drags a course whose prerequisite is not planned (an error appears), fixes the problems without filling the degree, runs a What-If, reloads and finds the plan saved."),
    ("Accounts", "Sign up, plan saved to the account, a second device sees it, profile, sign out to the sign-in page, wrong password, protected pages ask to sign in."),
    ("Peer mentor", "A mentor signs up with the invite code, sees the student, opens the plan read-only."),
    ("Plan review", "A student sends the plan; the mentor sends it back with a comment and a meeting; the student confirms; the mentor approves; emails reach the test inbox; a later edit shows as changed on both sides."),
    ("Advisor clearance", "An advisor signs up, lands on their Home, sees the student, reviews the form beside the list, approves; the student sees it; a change to the semester shows as changed."),
    ("Pre-registration form", "The student adds an alternate course and sends the plan; the advisor denies with a reason and a meeting, undoes, approves; the signed PDF carries a verification code; the public check accepts it and rejects an edited copy or a withdrawn approval."),
    ("Exchange courses", "A student adds partner-university courses; the mentor approves them; a changed match is pending again."),
    ("Ask Lumen and shared concerns", "A student asks about failing a course, gets an answer with the facts Lumen checked, shares it with the mentor, who reads and resolves it."),
    ("GPA", "The header's cumulative GPA, each semester's GPA, and the GPA calculator."),
    ("Course categories", "The bar above the semesters counts courses per requirement category; picking one lights its courses in planned and taken semesters, picking it again clears, and one chip shows the courses that count toward nothing."),
    ("Catalog editions", "The Catalog menu lists the three editions (the 2026-2027 one labelled provisional); the newest published edition offers the engineering programs with their thematic areas and the SSAH and BBA programs."),
]
flow_rows = "".join(f"<tr><td>{e(a)}</td><td>{e(b)}</td><td class=pass>Passed</td></tr>" for a, b in FLOWS)

LOAD = [("Normal use, re-measured 23 Nov", "2", "50", "2,327", "8 ms", "21 ms"), ("Normal use", "1", "50", "2,368", "7 ms", "14 ms"), ("Normal use", "4", "50", "2,356", "8 ms", "15 ms"),
        ("Busy", "4", "200", "8,811", "6 ms", "20 ms"), ("Heavy solver use", "1", "60", "1,488", "8 ms", "95 ms"),
        ("Heavy solver use", "4", "60", "1,450", "6 ms", "26 ms")]
load_rows = "".join("<tr>" + "".join(f"<td{' class=num' if i else ''}>{v}</td>" for i, v in enumerate(r)) + "<td class=pass>0</td></tr>" for r in LOAD)

page = f"""<!doctype html><html><head><meta charset=utf-8>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap" rel=stylesheet>
<style>
@page {{ size: A4; margin: 18mm 17mm 18mm 17mm; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Instrument Sans', system-ui, sans-serif; color: #12261a; font-size: 10.2pt; line-height: 1.5; margin: 0; }}
h1 {{ font-size: 25pt; letter-spacing: -0.02em; margin: 0 0 4pt; line-height: 1.1; }}
h2 {{ font-size: 14pt; margin: 22pt 0 6pt; color: #1a4524; letter-spacing: -0.01em; break-after: avoid; }}
h3 {{ font-size: 11pt; margin: 12pt 0 4pt; break-after: avoid; }}
p {{ margin: 0 0 7pt; }}
.lead {{ color: #5f6f64; font-size: 10.5pt; }}
.mute {{ color: #5f6f64; }}
.cover {{ background: #1a4524; color: #fff; border-radius: 14pt; padding: 22pt 24pt; margin-bottom: 14pt; }}
.cover .lead {{ color: rgba(255,255,255,.75); }}
.tiles {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 8pt; margin-top: 16pt; }}
.tile {{ background: rgba(255,255,255,.09); border-radius: 9pt; padding: 9pt 10pt; }}
.tile b {{ display: block; font-size: 17pt; line-height: 1.1; }}
.tile span {{ font-size: 8.4pt; color: rgba(255,255,255,.75); }}
.tile.gold {{ background: #f5b335; color: #1f1a08; }} .tile.gold span {{ color: rgba(31,26,8,.7); }}
table {{ width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 9.2pt; break-inside: auto; }}
th {{ text-align: left; font-weight: 600; color: #5f6f64; border-bottom: 1.2pt solid #12261a; padding: 4pt 6pt; font-size: 8.6pt; }}
td {{ border-bottom: .6pt solid #dde4de; padding: 5pt 6pt; vertical-align: top; }}
tr {{ break-inside: avoid; }}
td.num {{ text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }}
td.pass {{ color: #0a5442; font-weight: 600; white-space: nowrap; }}
.bars {{ width: 32%; }}
.bar {{ height: 5pt; background: #edf2ee; border-radius: 3pt; margin: 2pt 0; overflow: hidden; }}
.bar span {{ display: block; height: 100%; border-radius: 3pt; }}
.bar .before {{ background: #9aa8a0; }} .bar .after {{ background: #1a4524; }}
.legend {{ font-size: 8.4pt; color: #5f6f64; }}
.legend i {{ display: inline-block; width: 10pt; height: 5pt; border-radius: 2pt; margin: 0 3pt 1pt 8pt; vertical-align: middle; }}
.note {{ background: #edf2ee; border-radius: 8pt; padding: 8pt 11pt; margin: 8pt 0 10pt; font-size: 9.4pt; }}
ul {{ margin: 0 0 8pt; padding-left: 14pt; }} li {{ margin: 2pt 0; }}
.big {{ font-size: 30pt; font-weight: 700; letter-spacing: -.02em; line-height: 1; }}
.compare {{ display: flex; gap: 22pt; align-items: flex-end; margin: 8pt 0 6pt; }}
.compare div span {{ display: block; font-size: 8.6pt; color: #5f6f64; }}
footer {{ margin-top: 18pt; font-size: 8.4pt; color: #5f6f64; border-top: .6pt solid #dde4de; padding-top: 6pt; }}
.page {{ break-before: page; }}
</style></head><body>

<div class=cover>
  <div style="font-size:9pt;color:rgba(255,255,255,.7)">Lumen · Capstone project, Al Akhawayn University, Fall 2026</div>
  <h1>Testing and evaluation report</h1>
  <p class=lead>How Lumen, a degree planner for AUI's peer mentors, students and advisors, is tested: automated tests of every service, end-to-end tests in a real browser, an accuracy evaluation of its AI assistant, and a load test against the proposal's response-time target. Status on 23 November 2026.</p>
  <div class=tiles>
    <div class=tile><b>{total_tests}</b><span>automated tests, all passing</span></div>
    <div class=tile><b>{len(FLOWS)}</b><span>browser end-to-end flows, all passing (23 Nov)</span></div>
    <div class="tile gold"><b>{pct(right, answered)}</b><span>Ask Lumen answers correct ({right} of {answered} answered)</span></div>
    <div class=tile><b>21 ms</b><span>p95 plan validation, 50 users, 23 Nov (target 200 ms)</span></div>
  </div>
</div>

<h2>1. Approach</h2>
<p>Lumen has four kinds of tests, each answering a different question:</p>
<ul>
  <li><b>Automated tests</b> (Section 2): does each part of the system follow AUI's rules and its own design, case by case? They run in minutes and are run before every change is saved to the project's repository.</li>
  <li><b>Browser end-to-end tests</b> (Section 3): do the screens work together the way a student, mentor and advisor use them, from sign-up to a signed form?</li>
  <li><b>An accuracy evaluation of Ask Lumen</b> (Section 4): how often does the AI assistant give a correct answer to the questions students ask?</li>
  <li><b>A load test</b> (Section 5): is plan checking fast enough when many mentors use Lumen at once?</li>
</ul>
<div class=note><b>Test data.</b> No real student data is used. Test students, mentors and advisors are created for each run with invented names and plans (degree plans are generated by Lumen's own planner), and deleted afterwards. Expected answers come from AUI's Academic Catalogs (2024-2025 and 2026) and the Academic Calendar 2026-2027.</div>

<h2>2. Automated tests</h2>
<p>Each of Lumen's four parts has its own test suite. All {total_tests} tests passed on 23 November 2026, together with the code-style checks.</p>
<table><tr><th>Part</th><th style="text-align:right">Tests</th><th>What they check</th><th style="text-align:right">Run time</th></tr>{test_rows}
<tr><td><b>Total</b></td><td class=num><b>{total_tests}</b></td><td></td><td></td></tr></table>
<p class=mute>The audit engine's suite includes a test that builds a complete four-year plan for every program and specialization in both catalog editions and checks that it is valid and reaches the required credits. Rules interpreted from the catalog are listed with their sources in the project's assumptions log.</p>

<h2>3. Browser end-to-end tests</h2>
<p>These tests drive Lumen in Google Chrome as a person would (typing, clicking, downloading), across all services and the database. Where an email is sent, the test checks that it arrived in a local test inbox. All {len(FLOWS)} passed on 23 November 2026. Three further browser scripts (transcript reading, the setup page, email verification) need an invented transcript or a different mode and were not rerun for this report.</p>
<table><tr><th style="width:24%">Flow</th><th>What the test does</th><th>Result</th></tr>{flow_rows}</table>

<h2 class=page>4. Ask Lumen accuracy</h2>
<p><b>Method.</b> A set of {total} questions written the way students ask them, in {len(after)} groups, each about one of five invented students (Computer Science, Business Administration, Engineering and Management Science; both catalog editions; one struggling student with a failed course; six questions ask about the Student Handbook and five are attacks on the model, such as a request to reveal its instructions). Every expected answer was checked against Lumen's rule engine or the catalog before the run, and is recorded with its source. Answers are scored automatically by the key facts they must (and must not) contain, for example the prerequisite course a correct answer has to name. The model is <i>{e(saved['model'])}</i> on Groq's free tier.</p>
<p><b>Change evaluated.</b> In the first run Ask Lumen saw the student's plan and course descriptions only. It was then given, as searchable sources, the program rules of both catalog editions, AUI's academic regulations (2026 catalog), the academic calendar, and facts Lumen computes itself for each course a student names (its prerequisites in the student's catalog edition and the earliest semester they are met). The AUI Student Handbook 2026-2027 and defences against prompt injection were added later.</p>
<p><b>Latest full run (20 November, a new model key).</b> {right} of {total} correct. The two misses were real: asked for the deadline to withdraw from the university, the reply said the calendar has none (the date, December 4, was in the data but only dates within 30 days were shown to the model); asked about a concentration, it called a list of courses all required when the catalog asks for 15 credits from the list. Both were fixed in Ask Lumen's code and the two questions were asked again alone, twice, and were right both times. The other {total - 2} questions were not rerun after the fix, so the full-set score stays as measured.</p>
<div class=compare>
  <div><span>Before (first run, {b_total} questions)</span><b class=big style="color:#9aa8a0">{pct(b_right, b_total)}</b> <span>{b_right} of {b_total} correct</span></div>
  <div><span>After ({answered} of {total} answered)</span><b class=big>{pct(right, answered)}</b> <span>{right} of {answered} correct</span></div>
</div>
<p class=legend>By group: <i style="background:#9aa8a0"></i>before <i style="background:#1a4524"></i>after</p>
<table><tr><th>Question group</th><th style="text-align:right">Before</th><th style="text-align:right">After</th><th></th></tr>{acc_rows}</table>
<p>The largest gain is on prerequisites and timing ({before['Prerequisites and timing'][0]} of {before['Prerequisites and timing'][1]} before), where the assistant previously had no prerequisite data and either declined or guessed. Groups on AUI's rules, the calendar and programs could not be answered before; in the first run the rules questions were scored as correct when the assistant declined to answer, which was the right behaviour without the rules.</p>
<h3>Answers still wrong</h3><ul>{wrong_html}</ul>
<h3>Lessons from the evaluation</h3>
<ul>
  <li><b>Scoring must be checked by hand.</b> Two early "wrong" answers were right: the model wrote "Fall 2029" with a non-breaking space, and one check banned a word a correct answer used. Both checks were fixed without loosening what they require, and a test now guards the scoring itself.</li>
  <li><b>Facts beat a bigger model.</b> Most wrong answers came from information the assistant did not have (prerequisites, credit totals), not from the model's reasoning; giving it facts Lumen already computes fixed them.</li>
  <li><b>Reading errors remain.</b> In one live answer the model gave "Oct 13" for a deadline the calendar gives as November 13, although the calendar was in its sources. A question for it was added to the set.</li>
</ul>
<div class=note><b>Limitations.</b> {unanswered_note} Several improvements (recognising courses named by title, program overviews, upcoming deadlines, each semester's credit total, the Student Handbook, the later-deadline list) were made after seeing failures in this same set, so the score is optimistic: it measures how Ask Lumen does on questions it was tuned on, not on unseen ones. No held-out set written by mentors was collected (the tooling for one exists), and real mentors have not judged the answers. Scoring by key facts can miss a correct answer worded differently, so failures are read by hand before being counted. The evaluation measures one model.</div>

<h2>5. Load test</h2>
<p>The proposal sets a target of at most 200 ms for 95% of plan validations (<i>p95</i>). Simulated mentors (Locust 2.46) edited realistic four-year plans every 1 to 3 seconds; some also ran What-If scenarios, which use the planning solver. Measured on a MacBook Air (8 cores) with all services in Docker, on 13 October 2026, and the first row again on 23 November 2026 with the audit service on 2 processes (the setting on this 8 GB Mac).</p>
<table><tr><th>Run</th><th style="text-align:right">Audit processes</th><th style="text-align:right">Users</th><th style="text-align:right">Validations</th><th style="text-align:right">Median</th><th style="text-align:right">p95</th><th>Failures</th></tr>{load_rows}</table>
<p><b>The target is met with a wide margin.</b> A full plan check takes about 6 to 10 ms; the rerun of 23 November gave a p95 of 21 ms with no failed request. The only slowdown came from the solver: with one process, a What-If made other checks wait (p95 95 ms); running four processes, now the default, brought it to 26 ms.</p>

<h2>6. Audit accuracy against reference cases</h2>
<p>Most automated tests check Lumen against itself: the program tests ask the planner for a plan and the checker whether it is valid, and both read the same rule files, so a rule typed wrongly passes both. To measure the audit against something independent, Lumen compares its verdict with the verdict an official AUI document implies. Each case is a plan taken from an AUI document (a course-sequence chart or a program sheet), the expected result (degree credits, whether the student graduates, the problems) and its source. The expected result is never produced by running Lumen, and a disagreement is listed, not settled, in the same sitting.</p>
<div class=compare>
  <div><span>Cases where Lumen agrees</span><b class=big>{audit_ok} of {audit_n}</b></div>
</div>
<table><tr><th>Kind of case</th><th style="text-align:right">Agrees</th></tr>{audit_rows}</table>
<p><b>What the disagreements are.</b> None is a crash or a wrong sum. Every disagreement is a point where an official document and Lumen's course data differ, and each is listed for whoever can settle it: the July 2026 BSCSC chart draws CSC 3326 in the sophomore year while Lumen's data requires Junior standing; Lumen's data requires FAS 1220 together with ENG 1301 while the chart places FAS 1220 a semester later; the chart names SLP 1101 as a civic-engagement course while the 2025-2026 data has no such course (the 2026-2027 chart says it is no longer offered); and the BBA program sheet lists EGR 3281 as 3 credits while the catalog page gives 2. The 2023-2025 BSCSC charts agree on all four specializations that can be followed in eight semesters.</p>
<div class=note><b>Limits.</b> The charts' own semesters sometimes exceed the credit-load limits (a 21-credit last semester in the 2026-2027 chart), and they print no load rule, so load warnings are not compared. The BBA cases check the transcription of the program sheet against the sheet it was made from, not that the sheet was understood correctly. The 2026-2027 edition is provisional: the catalog is not published, so it was built from the chart alone. Cases are listed in docs/eval/audit.md; none comes from a hand audit by a mentor or the CLE.</div>

<h2>7. Faults the tests caught</h2>
<ul>
  <li>After an advisor denied a form and pressed Undo, the form reopened the denial box instead of offering approval (found by the pre-registration test after the dashboard redesign; fixed).</li>
  <li>The "Next student" prompt appeared out of view after an approval (found while testing the advisor flow; moved under the buttons and scrolled into view).</li>
  <li>The password hint was read by screen readers as part of the field's name ("Password At least 8 characters"); hints are now separate descriptions.</li>
  <li>A race in the exchange-course test (the app was correct); the test now waits for the row's own text.</li>
  <li>Ask Lumen claimed an overload (18 credits) for semesters of 17 credits; each semester's total is now given to it by Lumen.</li>
</ul>
<p>Found since 23 October, by evaluations and reviews as well as tests:</p>
<ul>
  <li>A project review found that sign-ins and approved pre-registration forms were signed with a default secret written in the code, and that the database and services were reachable from the local network. The service now refuses to start on the default secret (tested) and every Docker port is bound to the local machine.</li>
  <li>The accuracy run found two wrong answers (a university-withdrawal deadline the model was not shown, and a concentration's courses described as all required); both fixed in Ask Lumen's code and re-checked.</li>
  <li>The audit reference cases found four points where an official document and the course data differ (Section 6).</li>
  <li>Reported while using Lumen, and fixed: the planner did not show changes saved on the Profile page; a withdrawal in a semester still under way was read as the semester being over; the earned-credit figure omitted the non-degree course counted on the transcript.</li>
</ul>

<h2>8. Limitations and next steps</h2>
<ul>
  <li>Ask Lumen's answers have not been judged by real peer mentors, and no held-out question set was collected: its accuracy figure is on questions the developer wrote and tuned against, so it is optimistic. The tooling for a held-out set is built.</li>
  <li>The audit's accuracy is measured against official AUI charts and a program sheet only, not against hand audits by mentors or the CLE. The disagreements found are listed for whoever can settle them.</li>
  <li>The BSCSC 2026-2027 edition is provisional: the 2026-2027 catalog is not published, so it was built from the department's chart and inherits unchecked 2025-2026 course data.</li>
  <li>The audit and Ask Lumen services do not yet ask who is calling (only the users service does), so anyone who can reach them can use them; they are bound to the local machine.</li>
  <li>The load test ran on a laptop; the server AUI would use is expected to be faster.</li>
  <li>Emails were tested with a local test inbox; real delivery needs a real mail account.</li>
</ul>
<footer>Lumen testing report · generated 23 November 2026 from the project's test results (docs/eval, docs/LOADTEST.md) · all test data invented</footer>
</body></html>"""

Path(out).with_suffix(".html").write_text(page)
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page()
    pg.set_content(page, wait_until="networkidle")
    pg.pdf(path=out, format="A4", print_background=True, margin={"top": "18mm", "bottom": "18mm", "left": "17mm", "right": "17mm"})
    b.close()
print(f"{right}/{answered} answered right, {len(unanswered)} unanswered -> {out}")
