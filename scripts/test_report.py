"""Lumen testing and evaluation report (PDF) for the capstone report.

Usage: uv run --project services/recommendations --with playwright python scripts/test_report.py OUT.pdf
Reads the Ask Lumen accuracy set (docs/eval); the test counts, browser flows and load-test table
below are written in by hand: update them (and the dates) from the latest `make test` and runs.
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

# ---------- the report ----------
TESTS = [
    ("Audit engine", 362, "Prerequisite expressions and grades; every program's credits and requirement groups in both catalog editions; a complete generated plan for every specialization; plan repair and What-If; transcript retakes; the HTTP API and its cache.", "about 9 min"),
    ("Users service", 56, "Sign-up and invite codes; saved plans; mentors and advisors; plan review; exchange-course approval; signed pre-registration forms and their public verification; meetings and the emails sent for each answer.", "5 s"),
    ("Recommendations (Ask Lumen)", 63, "The search library (courses and programs per edition, AUI's regulations, the academic calendar); the facts Lumen checks for each course a student names; course suggestions limited to what the audit allows; the AI connection, with a fake model; the accuracy set's scoring.", "4 s"),
    ("Website (frontend)", 131, "Transcript reading (both AUI layouts and scans); plan editing; GPA as AUI computes it; the pre-registration form; review states; sign-in redirects; meeting dates.", "1 s"),
]
test_rows = "".join(f"<tr><td>{e(a)}</td><td class=num>{b}</td><td>{e(c)}</td><td class=num>{d}</td></tr>" for a, b, c, d in TESTS)
total_tests = sum(t[1] for t in TESTS)

FLOWS = [
    ("Accounts", "Sign up, plan saved to the account, a second device sees it, profile, sign out to the sign-in page, wrong password, protected pages ask to sign in."),
    ("Peer mentor", "A mentor signs up with the invite code, sees the student, opens the plan read-only."),
    ("Plan review", "A student sends the plan; the mentor sends it back with a comment and a meeting; the student confirms; the mentor approves; emails reach the test inbox; a later edit shows as changed on both sides."),
    ("Advisor clearance", "An advisor signs up, lands on their Home, sees the student, reviews the form beside the list, approves; the student sees it; a change to the semester shows as changed."),
    ("Pre-registration form", "Deny with a reason and a meeting, undo, approve; the signed PDF carries a verification code; the public check accepts it and rejects an edited copy or a withdrawn approval."),
    ("Exchange courses", "A student adds partner-university courses; the mentor approves them; a changed match is pending again."),
    ("Ask Lumen and shared concerns", "A student asks about failing a course, gets an answer with the facts Lumen checked, shares it with the mentor, who reads and resolves it."),
    ("GPA", "The header's cumulative GPA, each semester's GPA, and the GPA calculator."),
]
flow_rows = "".join(f"<tr><td>{e(a)}</td><td>{e(b)}</td><td class=pass>Passed</td></tr>" for a, b in FLOWS)

LOAD = [("Normal use", "1", "50", "2,368", "7 ms", "14 ms"), ("Normal use", "4", "50", "2,356", "8 ms", "15 ms"),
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
  <p class=lead>How Lumen, a degree planner for AUI's peer mentors, students and advisors, is tested: automated tests of every service, end-to-end tests in a real browser, an accuracy evaluation of its AI assistant, and a load test against the proposal's response-time target. Status on 23 October 2026.</p>
  <div class=tiles>
    <div class=tile><b>{total_tests}</b><span>automated tests, all passing</span></div>
    <div class=tile><b>{len(FLOWS)}</b><span>browser end-to-end flows, all passing</span></div>
    <div class="tile gold"><b>{pct(right, answered)}</b><span>Ask Lumen answers correct ({right} of {answered} answered)</span></div>
    <div class=tile><b>15 ms</b><span>p95 plan validation, 50 users (target 200 ms)</span></div>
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
<p>Each of Lumen's four parts has its own test suite. All {total_tests} tests passed on 23 October 2026, together with the code-style checks.</p>
<table><tr><th>Part</th><th style="text-align:right">Tests</th><th>What they check</th><th style="text-align:right">Run time</th></tr>{test_rows}
<tr><td><b>Total</b></td><td class=num><b>{total_tests}</b></td><td></td><td></td></tr></table>
<p class=mute>The audit engine's suite includes a test that builds a complete four-year plan for every program and specialization in both catalog editions and checks that it is valid and reaches the required credits. Rules interpreted from the catalog are listed with their sources in the project's assumptions log.</p>

<h2>3. Browser end-to-end tests</h2>
<p>These tests drive Lumen in Google Chrome as a person would (typing, clicking, downloading), across all services and the database. Where an email is sent, the test checks that it arrived in a local test inbox. All passed on 23 October 2026.</p>
<table><tr><th style="width:24%">Flow</th><th>What the test does</th><th>Result</th></tr>{flow_rows}</table>

<h2 class=page>4. Ask Lumen accuracy</h2>
<p><b>Method.</b> A set of {total} questions written the way students ask them, in {len(after)} groups, each about one of five invented students (Computer Science, Business Administration, Engineering and Management Science; both catalog editions; one struggling student with a failed course). Every expected answer was checked against Lumen's rule engine or the catalog before the run, and is recorded with its source. Answers are scored automatically by the key facts they must (and must not) contain, for example the prerequisite course a correct answer has to name. The model is <i>{e(saved['model'])}</i> on Groq's free tier.</p>
<p><b>Change evaluated.</b> In the first run Ask Lumen saw the student's plan and course descriptions only. It was then given, as searchable sources, the program rules of both catalog editions, AUI's academic regulations (2026 catalog), the academic calendar, and facts Lumen computes itself for each course a student names (its prerequisites in the student's catalog edition and the earliest semester they are met).</p>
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
<div class=note><b>Limitations.</b> {len(unanswered)} of the {total} questions were not answered in the latest run because the free tier allows 200,000 tokens per rolling day; they will be completed in the next run. Several improvements (recognising courses named by title, program overviews, upcoming deadlines, each semester's credit total) were made after seeing failures in this same set, so the latest score is optimistic: a fair measure needs new questions, ideally collected from mentors, that Lumen was not tuned on. Scoring by key facts can miss a correct answer worded differently, so failures are read by hand before being counted. The evaluation measures one model; real mentors have not yet judged the answers.</div>

<h2>5. Load test</h2>
<p>The proposal sets a target of at most 200 ms for 95% of plan validations (<i>p95</i>). Simulated mentors (Locust 2.46) edited realistic four-year plans every 1 to 3 seconds; some also ran What-If scenarios, which use the planning solver. Measured on a MacBook Air (8 cores) with all services in Docker, on 13 October 2026.</p>
<table><tr><th>Run</th><th style="text-align:right">Audit processes</th><th style="text-align:right">Users</th><th style="text-align:right">Validations</th><th style="text-align:right">Median</th><th style="text-align:right">p95</th><th>Failures</th></tr>{load_rows}</table>
<p><b>The target is met with a wide margin.</b> A full plan check takes about 6 to 8 ms. The only slowdown came from the solver: with one process, a What-If made other checks wait (p95 95 ms); running four processes, now the default, brought it to 26 ms.</p>

<h2>6. Faults the tests caught</h2>
<ul>
  <li>After an advisor denied a form and pressed Undo, the form reopened the denial box instead of offering approval (found by the pre-registration test after the dashboard redesign; fixed).</li>
  <li>The "Next student" prompt appeared out of view after an approval (found while testing the advisor flow; moved under the buttons and scrolled into view).</li>
  <li>The password hint was read by screen readers as part of the field's name ("Password At least 8 characters"); hints are now separate descriptions.</li>
  <li>A race in the exchange-course test (the app was correct); the test now waits for the row's own text.</li>
  <li>Ask Lumen claimed an overload (18 credits) for semesters of 17 credits; each semester's total is now given to it by Lumen.</li>
</ul>

<h2>7. Limitations and next steps</h2>
<ul>
  <li>Ask Lumen's answers have not yet been judged by real peer mentors; that study is planned for the evaluation phase.</li>
  <li>The accuracy set is written by the developer from the catalog, and Lumen was improved against it; a held-out set of questions collected from mentors would give an unbiased accuracy figure.</li>
  <li>The load test ran on a laptop; the server AUI would use is expected to be faster.</li>
  <li>Emails were tested with a local test inbox; real delivery awaits the CLE's data approval.</li>
</ul>
<footer>Lumen testing report · generated 23 October 2026 from the project's test results (docs/eval, docs/LOADTEST.md) · all test data invented</footer>
</body></html>"""

Path(out).with_suffix(".html").write_text(page)
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page()
    pg.set_content(page, wait_until="networkidle")
    pg.pdf(path=out, format="A4", print_background=True, margin={"top": "18mm", "bottom": "18mm", "left": "17mm", "right": "17mm"})
    b.close()
print(f"{right}/{answered} answered right, {len(unanswered)} unanswered -> {out}")
