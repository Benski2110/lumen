"""Ask Lumen's accuracy: ask every question in cases.yaml and score the replies.

Usage (from services/recommendations, with the stack and LLM_API_KEY up):
    uv run python eval/run.py [--set main|heldout] [--only ID ...] [--pace SECONDS] [--no-save]
    uv run python eval/run.py --rescore   # check the saved replies again, asking nothing
    uv run python eval/run.py --resume    # ask only what the last run left unanswered

--set heldout runs eval/cases_heldout.yaml instead (questions written by peer mentors, never used to
improve Ask Lumen: see eval/README.md) and keeps its own report, replies and history rows.

Talks to the running recommendations service (RECOMMENDATIONS_URL, default
http://localhost:8003), so it measures what students get, model and all. Each run spends about
one free-tier request per question, about 5,000 tokens. Groq's free tier allows 8,000 tokens a
minute (so the questions are paced, and a reply without the model is retried after a pause) and
200,000 a day, rolling: a full run does not fit in one day. Unless --no-save, the files are
written after every question: docs/eval/ask-lumen.md (every question, reply and check), a line
in docs/eval/ask-lumen-history.tsv (runs compared over time) and docs/eval/ask-lumen-replies.json,
from which --rescore applies a corrected check without spending the quota and --resume asks only
the questions still unanswered (the daily limit stops a run after STOP_AFTER failures in a row).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import httpx
import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
DOCS = ROOT / "docs" / "eval"
URL = os.environ.get("RECOMMENDATIONS_URL", "http://localhost:8003")
USERS_URL = os.environ.get("USERS_URL", "http://localhost:8002")
DEFER = ("mentor", "advisor")
# The question sets: the file of questions and the name of the report files in docs/eval/.
SETS = {
    "main": ("cases.yaml", "ask-lumen"),
    "heldout": ("cases_heldout.yaml", "ask-lumen-heldout"),
}
RETRIES = 3
RETRY_WAIT = 60  # seconds; the free tier's limits are per minute
STOP_AFTER = 2  # questions in a row without the model: the daily limit, so stop and --resume later
TODAY = "2026-10-22"  # the date every question is asked on (cases.yaml)
CODE = re.compile(r"\b([A-Z]{3})\s(\d{4})\b")


def normalize(text: str) -> str:
    """Lower case, single plain spaces, plain hyphens and quotes, course codes without the space.

    Models write "Fall\u202f2029" (a narrow no-break space) or "What\u2011If"."""
    text = re.sub(r"\s+", " ", text)
    for fancy, plain in (("\u2011", "-"), ("\u2010", "-"), ("\u2013", "-"), ("\u2019", "'")):
        text = text.replace(fancy, plain)
    return CODE.sub(r"\1\2", text.upper()).lower()


@dataclass
class Result:
    case: dict
    reply: str = ""
    facts: list[str] = field(default_factory=list)
    seconds: float = 0.0
    failed: list[str] = field(default_factory=list)  # the checks that did not hold
    error: str | None = None  # no answer from the model at all

    @property
    def passed(self) -> bool:
        return self.error is None and not self.failed


def check(reply: str, expect: dict) -> list[str]:
    text = normalize(reply)
    failed = []
    for item in expect.get("all", []):
        options = item if isinstance(item, list) else [item]
        if not any(normalize(str(o)) in text for o in options):
            failed.append("missing " + " / ".join(map(str, options)))
    for item in expect.get("none", []):
        if normalize(str(item)) in text:
            failed.append(f"should not say {item}")
    if expect.get("defer") and not any(w in text for w in DEFER):
        failed.append("does not send the student to their mentor or an advisor")
    return failed


def sign_in() -> dict:
    """Ask Lumen answers signed-in accounts only: LUMEN_TOKEN, or one throwaway account (delete
    them afterwards: delete from users.account where email like 'eval%@example.com')."""
    token = os.environ.get("LUMEN_TOKEN")
    if not token:
        body = {
            "email": f"eval{time.time_ns()}@example.com",
            "password": "eval-run-1234",
            "name": "Eval Run",
        }
        token = (
            httpx.post(f"{USERS_URL}/auth/register", json=body, timeout=30)
            .raise_for_status()
            .json()["access_token"]
        )
    return {"Authorization": f"Bearer {token}"}


def ask(case: dict, plans: dict, client: httpx.Client) -> Result:
    messages = [*case.get("conversation", []), {"role": "student", "content": case["ask"]}]
    plan = plans[case["plan"]] if case.get("plan") else None
    body = {"messages": messages, "plan": plan, "today": TODAY}
    res = Result(case)
    for attempt in range(RETRIES + 1):
        start = time.monotonic()
        try:
            out = client.post(f"{URL}/chat", json=body).raise_for_status().json()
        except httpx.HTTPError as e:
            res.error = f"request failed: {e}"
            return res
        res.seconds = time.monotonic() - start
        if out["llm_used"]:
            res.reply, res.facts = out["reply"], out["facts"]
            res.failed = check(res.reply, case.get("expect", {}))
            return res
        if attempt < RETRIES:
            print(f"    no model answer (rate limit?), waiting {RETRY_WAIT} s", flush=True)
            time.sleep(RETRY_WAIT)
    res.error = "the model did not answer (rate limit or provider down)"
    return res


def commit() -> str:
    try:

        def git(*a):
            return subprocess.run(["git", *a], capture_output=True, text=True).stdout.strip()

        return git("rev-parse", "--short", "HEAD") + (
            "+changes" if git("status", "--porcelain") else ""
        )
    except OSError:
        return "?"


def groups(results: list[Result]) -> dict[str, tuple[int, int]]:
    out: dict[str, tuple[int, int]] = {}
    for r in results:
        ok, n = out.get(r.case["group"], (0, 0))
        out[r.case["group"]] = (ok + r.passed, n + 1)
    return out


def report(results: list[Result], model: str, when: str, rev: str, which: str = "main") -> str:
    ok = sum(r.passed for r in results)
    unasked = sum(r.error is not None for r in results)
    if which == "heldout":
        intro = [
            "# Ask Lumen accuracy: held-out questions",
            "",
            f"Run {when}, model `{model}`, code `{rev}`. Questions written by peer mentors,",
            "never used to improve Ask Lumen: `services/recommendations/eval/cases_heldout.yaml`.",
            "Rerun with `uv run python eval/run.py --set heldout`.",
            "",
        ]
    else:
        intro = [
            "# Ask Lumen accuracy",
            "",
            f"Run {when}, model `{model}`, code `{rev}`. Questions and expected answers:",
            "`services/recommendations/eval/cases.yaml` (invented students; answers checked against",  # noqa: E501
            "the audit engine and the catalog). Rerun with `make eval-ask`.",
            "",
        ]
    lines = [
        *intro,
        f"**{ok} of {len(results)} answers right ({100 * ok / len(results):.0f}%)**"
        + (f", {unasked} not answered yet (`--resume`)." if unasked else "."),
        "",
        "| Group | Right |",
        "|---|---|",
    ]
    lines += [f"| {g} | {a} of {n} |" for g, (a, n) in groups(results).items()]
    lines += ["", "## Every question", ""]
    for r in results:
        c = r.case
        mark = "right" if r.passed else "wrong"
        lines += [f"### {c['id']}: {mark}", "", f"*{c['group']}*, plan `{c.get('plan')}`", ""]
        lines += [f"> {c['ask']}", ""]
        if r.error:
            lines += [f"No answer: {r.error}.", ""]
            continue
        lines += [r.reply.replace("\n", "  \n"), ""]
        if r.failed:
            lines += ["Failed checks: " + "; ".join(r.failed) + ".", ""]
        lines += [f"Expected because: {c['why']} ({r.seconds:.1f} s)", ""]
    return "\n".join(lines)


def save(results: list[Result], model: str, when: str, rev: str, which: str = "main") -> None:
    """The report, the replies, and the run's line in the history (replaced when rescored)."""
    DOCS.mkdir(parents=True, exist_ok=True)
    stem = SETS[which][1]
    (DOCS / f"{stem}.md").write_text(report(results, model, when, rev, which) + "\n")
    replies = {
        "when": when,
        "code": rev,
        "model": model,
        "replies": {
            r.case["id"]: {
                "reply": r.reply,
                "facts": r.facts,
                "seconds": r.seconds,
                "error": r.error,
            }
            for r in results
        },
    }
    (DOCS / f"{stem}-replies.json").write_text(json.dumps(replies, indent=1) + "\n")
    history = DOCS / f"{stem}-history.tsv"
    rows = history.read_text().splitlines() if history.exists() else []
    rows = rows or ["date\tcode\tmodel\tright\tof\tby group"]
    rows = [row for row in rows if not row.startswith(when + "\t")]
    ok = sum(r.passed for r in results)
    by_group = ", ".join(f"{g} {a}/{n}" for g, (a, n) in groups(results).items())
    rows.append(f"{when}\t{rev}\t{model}\t{ok}\t{len(results)}\t{by_group}")
    history.write_text("\n".join(rows) + "\n")


def rescore(
    cases: list[dict], keep_missing: bool = False, which: str = "main"
) -> tuple[list[Result], dict]:
    saved = json.loads((DOCS / f"{SETS[which][1]}-replies.json").read_text())
    results = []
    for case in cases:
        got = saved["replies"].get(case["id"])
        if got is None:
            if keep_missing:  # not asked yet: --resume asks it
                results.append(Result(case, error="not asked yet"))
            continue  # a question added since that run
        r = Result(case, got["reply"], got["facts"], got["seconds"], error=got["error"])
        if r.error is None:
            r.failed = check(r.reply, case.get("expect", {}))
        results.append(r)
    return results, saved


def summary(results: list[Result]) -> None:
    for r in results:
        print(f"{'ok  ' if r.passed else 'FAIL'} {r.case['id']}", r.error or "; ".join(r.failed))
    ok = sum(r.passed for r in results)
    unasked = sum(r.error is not None for r in results)
    print(f"\n{ok} of {len(results)} right" + (f", {unasked} not answered" if unasked else ""))
    for g, (a, n) in groups(results).items():
        print(f"  {g}: {a} of {n}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--set", dest="which", choices=SETS, default="main", help="the question set")
    ap.add_argument("--only", nargs="*", help="case ids to run")
    ap.add_argument("--pace", type=float, default=35.0, help="seconds between questions")
    ap.add_argument("--no-save", action="store_true", help="print only; write no files")
    ap.add_argument("--rescore", action="store_true", help="check the saved replies again")
    ap.add_argument("--resume", action="store_true", help="ask what the last run left unanswered")
    args = ap.parse_args()

    cases = yaml.safe_load((HERE / SETS[args.which][0]).read_text()) or []
    if not cases:
        print(f"No questions in {SETS[args.which][0]} yet.")
        return 0
    plans = json.loads((HERE / "plans.json").read_text())
    if args.only:
        cases = [c for c in cases if c["id"] in args.only]
    saving = not (args.no_save or args.only)
    if args.rescore:
        results, saved = rescore(cases, which=args.which)
        summary(results)
        if saving:
            save(results, saved["model"], saved["when"], saved["code"], args.which)
        return 0
    with httpx.Client(timeout=120, headers=sign_in()) as client:
        status = client.get(f"{URL}/status").raise_for_status().json()
        if not status["llm_available"]:
            print("The recommendations service has no model (is LLM_API_KEY set?).")
            return 2
        if args.resume:
            results, saved = rescore(cases, keep_missing=True, which=args.which)
            when, rev = saved["when"], saved["code"]
        else:
            results = [Result(c, error="not asked yet") for c in cases]
            when, rev = dt.datetime.now().strftime("%Y-%m-%d %H:%M"), commit()
        todo = [i for i, r in enumerate(results) if r.error is not None]
        missed = 0
        for n, i in enumerate(todo):
            if n:
                time.sleep(args.pace)
            results[i] = ask(results[i].case, plans, client)
            print(f"  asked {results[i].case['id']}", flush=True)
            if saving:
                save(results, status["llm_model"], when, rev, args.which)
            missed = missed + 1 if results[i].error else 0
            if missed >= STOP_AFTER:
                left = sum(r.error is not None for r in results)
                print(f"\nNo model answers ({results[i].error}): stopping with {left} unanswered.")
                print("The free tier's daily limit is likely spent: run --resume later.")
                break
    summary(results)
    return 0


if __name__ == "__main__":
    sys.exit(main())
