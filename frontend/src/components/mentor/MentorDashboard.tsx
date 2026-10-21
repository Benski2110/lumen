"use client";

// Mentor dashboard: the students who chose this mentor, each with their latest saved plan
// checked against the catalog (so problems show without opening the plan), and a read-only
// view of the plan's semesters.

import Link from "next/link";
import { useEffect, useState } from "react";

import { getCatalogs, getCourses, getDegrees, validatePlan, type Degree, type Plan, type ValidationResult } from "@/lib/audit";
import { withEdition } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";
import { countsAs, describeCountsAs, exchangeEntries, exchangeKey, statusOf } from "@/lib/exchange";
import { buildSheet, exportBlocker } from "@/lib/export/degreePlan";
import { compareTerms, termLabel } from "@/lib/plan";
import { planChanges, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import { decidePlanReview, listStudents, setApproval, type Approval, type PlanReview, type Student } from "@/lib/users";

import Concerns from "./Concerns";

interface Row {
  student: Student<Saved>;
  plan: Plan | null;
  degree: Degree | undefined;
  check: ValidationResult | null; // null when there is no plan or the audit service failed
}

async function load(token: string): Promise<Row[]> {
  const [students, catalogs] = await Promise.all([
    listStudents<Saved>(token),
    getCatalogs().catch(() => undefined),
  ]);
  const degrees = new Map<string, Promise<Degree[]>>();
  const degreesFor = (year: string | null | undefined) => {
    const key = year ?? "";
    if (!degrees.has(key)) degrees.set(key, getDegrees(year).catch(() => []));
    return degrees.get(key)!;
  };
  return Promise.all(
    students.map(async (student) => {
      // Checked against the edition the student's planner uses, so the numbers match it.
      const saved = student.plan?.data;
      const plan = saved?.plan ? withEdition(saved.plan, saved.start ?? { term: "fall", year: new Date().getFullYear() }, catalogs) : null;
      if (!plan) return { student, plan, degree: undefined, check: null };
      const [check, all] = await Promise.all([validatePlan(plan).catch(() => null), degreesFor(plan.catalog_year)]);
      return { student, plan, degree: all.find((d) => d.code === plan.program), check };
    }),
  );
}

const PROGRESS_CODES = new Set(["REQUIREMENT_UNMET", "CREDITS_SHORT"]);

function lastTerm(plan: Plan) {
  const terms = [...plan.terms].filter((t) => t.courses.length).sort(compareTerms);
  return terms.length ? termLabel(terms[terms.length - 1]) : null;
}

function Status({ row }: { row: Row }) {
  if (!row.plan) return <span className="text-sm text-mute">No plan saved yet</span>;
  if (!row.check) return <span className="text-sm text-mute">Could not check</span>;
  const errors = row.check.issues.filter((i) => i.severity === "error").length;
  if (errors)
    return (
      <span className="rounded-md border border-danger-line bg-danger-soft px-2 py-0.5 text-[13px] font-medium text-danger">
        {errors} {errors === 1 ? "problem" : "problems"}
      </span>
    );
  return (
    <span className="rounded-md border border-ok-line bg-ok-soft px-2 py-0.5 text-[13px] font-medium text-ok">Valid</span>
  );
}

// The degree-plan PDF for this student, once their plan reaches graduation.
function DownloadPlan({ row }: { row: Row }) {
  const reason = row.degree ? exportBlocker(row.check ?? undefined, row.degree.min_credits) : "Unknown program";
  const download = async () => {
    if (reason || !row.plan || !row.check || !row.degree) return;
    const [courses, { downloadSheet }] = await Promise.all([getCourses(row.plan.catalog_year), import("@/lib/export/pdf")]);
    const catalog = new Map(courses.map((c) => [c.code, c]));
    await downloadSheet(
      buildSheet({
        plan: row.plan,
        result: row.check,
        degree: row.degree,
        catalog,
        name: row.student.name,
        studentId: row.student.student_id,
      }),
    );
  };
  return (
    <button
      type="button"
      className="btn aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
      aria-disabled={!!reason}
      title={reason ? `Available once the plan reaches graduation: ${reason}.` : "Download the degree plan (PDF)"}
      onClick={download}
    >
      Download plan
    </button>
  );
}

// Exchange courses still waiting for this mentor's check.
const pendingExchange = (row: Row) =>
  row.plan ? exchangeEntries(row.plan).filter((c) => !statusOf(c, row.student.approvals ?? []).approved) : [];

// The student's exchange courses and what each counts as; the mentor approves each match (A56).
function ExchangeReview({ row, onApprovals }: { row: Row; onApprovals: (a: Approval[]) => void }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entries = exchangeEntries(row.plan!);
  if (entries.length === 0 || !token) return null;
  const approvals = row.student.approvals ?? [];
  const pending = pendingExchange(row);

  const send = async (items: { key: string; counts: string; approved: boolean }[]) => {
    setBusy(true);
    setError(null);
    try {
      let latest = approvals;
      for (const i of items) latest = await setApproval(token, row.student.id, i.key, i.counts, i.approved);
      onApprovals(latest);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-5 rounded-[10px] border border-line bg-card px-4 py-3" aria-label="Exchange courses">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          Exchange courses <span className="font-normal text-mute">· {pending.length ? `${pending.length} to check` : "all approved"}</span>
        </p>
        {pending.length > 1 && (
          <button
            type="button"
            className="btn px-2.5 py-1 text-xs"
            disabled={busy}
            onClick={() => void send(pending.map((c) => ({ key: exchangeKey(c), counts: countsAs(c), approved: true })))}
          >
            Approve all
          </button>
        )}
      </div>
      <ul className="mt-2">
        {entries.map((c) => {
          const status = statusOf(c, approvals);
          const item = { key: exchangeKey(c), counts: countsAs(c) };
          return (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2 text-sm">
              <span className="min-w-0">
                <span className="font-semibold">{c.exchange.code}</span>
                {c.exchange.title ? ` ${c.exchange.title}` : ""}
                <span className="text-mute">
                  {" "}
                  · {[c.exchange.school, c.term && c.year ? termLabel({ term: c.term, year: c.year }) : ""].filter(Boolean).join(", ")}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span>
                  <span className="text-mute">counts as </span>
                  {describeCountsAs(item.counts)}
                </span>
                {status.approved ? (
                  <>
                    <span className="rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-[12px] font-medium text-ok">
                      Approved {new Date(status.at).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      className="btn px-2.5 py-1 text-xs"
                      disabled={busy}
                      onClick={() => void send([{ ...item, approved: false }])}
                    >
                      Undo
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary px-2.5 py-1 text-xs"
                    disabled={busy}
                    onClick={() => void send([{ ...item, approved: true }])}
                  >
                    Approve
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

// The student's own saved plan (before the edition is filled in), as the review snapshot holds it.
const savedPlan = (row: Row) => row.student.plan?.data?.plan ?? null;

const REVIEW_LABEL = {
  submitted: ["Plan to approve", "border-warn-line bg-warn-soft text-warn"],
  changed: ["Changed since sent", "border-warn-line bg-warn-soft text-warn"],
  approved: ["Plan approved", "border-ok-line bg-ok-soft text-ok"],
  returned: ["Sent back", "border-line bg-paper text-mute"],
} as const;

function ReviewChip({ row }: { row: Row }) {
  const plan = savedPlan(row);
  if (!plan || !row.student.review) return null;
  const [label, tone] = REVIEW_LABEL[reviewState(row.student.review, plan) as keyof typeof REVIEW_LABEL];
  return <span className={`rounded-md border px-2 py-0.5 text-[13px] font-medium ${tone}`}>{label}</span>;
}

// The plan the student sent for approval: approve it, or send it back saying what to fix.
function PlanReviewSection({ row, onReview }: { row: Row; onReview: (r: PlanReview) => void }) {
  const { token } = useAuth();
  const [comment, setComment] = useState("");
  const [returning, setReturning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const review = row.student.review;
  const plan = savedPlan(row);
  if (!review || !plan || !token) return null;
  const state = reviewState(review, plan);
  const changes = planChanges(review.snapshot.plan, plan);
  const day = (iso: string) => new Date(iso).toLocaleDateString();

  const decide = async (decision: "approve" | "return") => {
    setBusy(true);
    setError(null);
    try {
      onReview(await decidePlanReview(token, row.student.id, decision, decision === "return" ? comment : ""));
      setReturning(false);
      setComment("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const summary = {
    submitted: `Sent ${day(review.submitted_at)} · waiting for your approval`,
    changed:
      review.status === "approved"
        ? `You approved it ${day(review.reviewed_at ?? review.submitted_at)}; the student has changed it since`
        : `Sent ${day(review.submitted_at)}; the student has changed it since`,
    approved: `You approved it ${day(review.reviewed_at ?? review.submitted_at)}`,
    returned: `You sent it back ${day(review.reviewed_at ?? review.submitted_at)}${review.comment ? `: “${review.comment}”` : ""}`,
    none: "",
  }[state];

  return (
    <section className="mt-5 rounded-[10px] border border-line bg-card px-4 py-3" aria-label="Degree plan approval">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          Degree plan <span className="font-normal text-mute">· {summary}</span>
        </p>
        {state === "submitted" && !returning && (
          <span className="flex gap-2">
            <button type="button" className="btn btn-primary px-2.5 py-1 text-xs" disabled={busy} onClick={() => void decide("approve")}>
              Approve plan
            </button>
            <button type="button" className="btn px-2.5 py-1 text-xs" disabled={busy} onClick={() => setReturning(true)}>
              Send back
            </button>
          </span>
        )}
      </div>
      {changes.length > 0 && state !== "returned" && (
        <ul className="mt-2 border-t border-line pt-2 text-sm text-mute" aria-label="Changes since it was sent">
          {changes.slice(0, 8).map((c) => (
            <li key={c} className="py-0.5">{c}</li>
          ))}
          {changes.length > 8 && <li className="py-0.5">and {changes.length - 8} more</li>}
        </ul>
      )}
      {returning && (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void decide("return");
          }}
        >
          <label className="text-sm" htmlFor={`return-${row.student.id}`}>
            What should the student change?
          </label>
          <textarea
            id={`return-${row.student.id}`}
            className="field min-h-20"
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <span className="flex gap-2">
            <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs" disabled={busy || !comment.trim()}>
              Send back
            </button>
            <button type="button" className="btn px-2.5 py-1 text-xs" disabled={busy} onClick={() => setReturning(false)}>
              Cancel
            </button>
          </span>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

function PlanView({
  row,
  onApprovals,
  onReview,
}: {
  row: Row;
  onApprovals: (a: Approval[]) => void;
  onReview: (r: PlanReview) => void;
}) {
  const plan = row.plan!;
  // Unplanned requirements are progress, not problems (the planner's Still needed list
  // shows them); list errors and warnings a mentor should act on.
  const problems = (row.check?.issues ?? []).filter(
    (i) => i.severity !== "info" && !PROGRESS_CODES.has(i.code),
  );
  const terms = [...plan.terms].sort(compareTerms);
  return (
    <div className="border-t border-line bg-paper px-5 py-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mute">
          {plan.completed?.length ?? 0} completed courses
          {plan.specialization ? ` · specialization ${plan.specialization}` : " · no specialization chosen"}
          {plan.minor ? ` · minor ${plan.minor}` : ""}
          {plan.internship === "combined" ? " · combined internship and capstone" : ""}
        </p>
        <DownloadPlan row={row} />
      </div>
      <PlanReviewSection row={row} onReview={onReview} />
      <ExchangeReview row={row} onApprovals={onApprovals} />
      {problems.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1.5" aria-label="Problems and warnings">
          {problems.slice(0, 8).map((i, n) => (
            <li key={n} className={`text-sm ${i.severity === "error" ? "text-danger" : "text-warn"}`}>
              {i.term ? `${i.term}: ` : ""}
              {i.message}
            </li>
          ))}
          {problems.length > 8 && <li className="text-sm text-mute">and {problems.length - 8} more</li>}
        </ul>
      )}
      {terms.length === 0 ? (
        <p className="mt-4 text-sm text-mute">No semesters planned yet.</p>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {terms.map((t) => (
            <div key={`${t.term}-${t.year}`} className="rounded-[10px] border border-line bg-card">
              <p className="border-b border-line px-3 py-2 text-sm font-semibold">{termLabel(t)}</p>
              <ul className="px-3 py-2 text-sm">
                {t.courses.length === 0 && <li className="text-mute">Empty</li>}
                {t.courses.map((c) => (
                  <li key={c} className="py-0.5 tabular-nums">
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MentorDashboard() {
  const { status, user, token } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const isMentor = user?.role === "mentor";
  useEffect(() => {
    if (!token || !isMentor) return;
    let live = true;
    load(token)
      .then((r) => live && setRows(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token, isMentor]);

  const shell = (body: React.ReactNode) => (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <p className="eyebrow">Mentor dashboard</p>
      <h1 className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.025em]">
        Your students
      </h1>
      {body}
    </main>
  );

  if (status === "loading") return shell(<p className="mt-8 text-sm text-mute">Loading…</p>);
  if (!isMentor)
    return shell(
      <div className="mt-8 flex flex-col items-start gap-5">
        <p className="max-w-xl text-base leading-relaxed text-mute">
          This dashboard is for peer mentors. To share your plan with your mentor, choose them on
          your profile.
        </p>
        <Link href="/profile" className="btn btn-primary">
          Choose your mentor
        </Link>
      </div>,
    );

  return shell(
    <>
      <p className="mt-4 text-sm text-mute">
        {rows === null
          ? "Loading your students…"
          : rows.length === 0
            ? "No students yet. Students choose you as their mentor on their profile page."
            : `${rows.length} ${rows.length === 1 ? "student" : "students"} chose you as their mentor.`}
      </p>
      {error && (
        <p role="alert" className="mt-6 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      {token && <Concerns token={token} />}
      {rows && rows.length > 0 && (
        <ul className="card mt-10" aria-label="Students">
          {rows.map((row) => {
            const { student, plan, degree, check } = row;
            const expanded = open === student.id;
            const finish = plan ? lastTerm(plan) : null;
            return (
              <li key={student.id} className="border-b border-line last:border-b-0">
                <div className="grid items-center gap-x-6 gap-y-2 px-5 py-5 md:px-6 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_auto]">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold">{student.name}</p>
                    <p className="truncate text-sm text-mute">{student.email}</p>
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="truncate">{degree?.title ?? plan?.program ?? "—"}</p>
                    <p className="text-mute">
                      {check ? `${check.total_credits}${degree ? ` of ${degree.min_credits}` : ""} credits` : ""}
                      {finish ? `${check ? " · " : ""}finishes ${finish}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-col items-start gap-1">
                    <Status row={row} />
                    <ReviewChip row={row} />
                    {pendingExchange(row).length > 0 && (
                      <span className="text-[13px] text-warn">
                        {pendingExchange(row).length} exchange {pendingExchange(row).length === 1 ? "course" : "courses"} to check
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 md:justify-end">
                    {student.plan && (
                      <span className="text-[13px] text-mute">
                        Saved {new Date(student.plan.updated_at).toLocaleDateString()}
                      </span>
                    )}
                    {plan && (
                      <button
                        type="button"
                        className="btn"
                        aria-expanded={expanded}
                        aria-controls={`plan-${student.id}`}
                        onClick={() => setOpen(expanded ? null : student.id)}
                      >
                        {expanded ? "Hide plan" : "View plan"}
                      </button>
                    )}
                  </div>
                </div>
                {expanded && plan && (
                  <div id={`plan-${student.id}`}>
                    <PlanView
                      row={row}
                      onApprovals={(approvals) =>
                        setRows((all) =>
                          all?.map((r) => (r.student.id === student.id ? { ...r, student: { ...r.student, approvals } } : r)) ?? all,
                        )
                      }
                      onReview={(review) =>
                        setRows(
                          (all) =>
                            all?.map((r) => (r.student.id === student.id ? { ...r, student: { ...r.student, review } } : r)) ?? all,
                        )
                      }
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>,
  );
}
