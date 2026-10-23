"use client";

// Mentor dashboard: the students who chose this mentor, each with their latest saved plan
// checked against the catalog (so problems show without opening the plan). Laid out like the
// advisor's (user's pick for advisors, 2026-10-23, applied here for one look): a green overview
// (counts, plans approved so far), the students grouped by what they need from the mentor on the
// left, the open student's approval, exchange courses and semesters on the right (a side panel
// on narrow screens), and after an answer the way on to the next student waiting.

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { initials, SidePanel, useWide } from "@/components/advising/AdvisorDashboard";
import MeetingFields, { MeetingLine } from "@/components/meetings/MeetingFields";
import { EASE, Enter, Stagger, Words } from "@/components/motion/Enter";
import { getCatalogs, getCourses, getDegrees, validatePlan, type Degree, type Plan, type ValidationResult } from "@/lib/audit";
import { withEdition } from "@/lib/catalog";
import { useAuth } from "@/lib/auth";
import { countsAs, describeCountsAs, exchangeEntries, exchangeKey, statusOf } from "@/lib/exchange";
import { buildSheet, exportBlocker } from "@/lib/export/degreePlan";
import { EMPTY_MEETING, meetingReady, meetingWhen } from "@/lib/meetings";
import { compareTerms, termLabel } from "@/lib/plan";
import { planChanges, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import {
  decidePlanReview,
  listStudents,
  setApproval,
  type Approval,
  type Meeting,
  type MeetingIn,
  type PlanReview,
  type Student,
} from "@/lib/users";

import SemesterGrid from "@/components/plan/SemesterGrid";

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

// The plan the student sent for approval: approve it, or send it back saying what to fix and
// calling a meeting (A65).
function PlanReviewSection({ row, onReview }: { row: Row; onReview: (r: PlanReview, meeting?: Meeting) => void }) {
  const { token, user } = useAuth();
  const [comment, setComment] = useState("");
  const [call, setCall] = useState<MeetingIn>(EMPTY_MEETING);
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
      const back = decision === "return";
      const review = await decidePlanReview(token, row.student.id, decision, back ? comment : "", back ? call : undefined);
      // The meeting just called, as the dashboard will list it on the next load.
      const meeting: Meeting | undefined = back
        ? {
            id: "new",
            host_name: user?.name ?? "",
            host_role: "mentor",
            about: "plan",
            starts_at: call.starts_at,
            place: call.place,
            note: call.note ?? "",
            status: "proposed",
            created_at: new Date().toISOString(),
            confirmed_at: null,
          }
        : undefined;
      onReview(review, meeting);
      setReturning(false);
      setComment("");
      setCall(EMPTY_MEETING);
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
      {state === "returned" && row.student.meeting?.about === "plan" && (
        <div className="mt-2">
          <MeetingLine
            starts={meetingWhen(row.student.meeting.starts_at)}
            place={row.student.meeting.place}
            confirmed={row.student.meeting.status === "confirmed"}
          />
        </div>
      )}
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
          <label className="flex flex-col gap-1.5 text-sm" htmlFor={`return-${row.student.id}`}>
            What should the student change?
            <textarea
              id={`return-${row.student.id}`}
              className="field min-h-20"
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <MeetingFields value={call} onChange={setCall} />
          <span className="flex gap-2">
            <button type="submit" className="btn btn-primary px-2.5 py-1 text-xs" disabled={busy || !comment.trim() || !meetingReady(call)}>
              Send back and call a meeting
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

type Group = "review" | "waiting" | "approved";
const GROUPS: { id: Group; title: string; empty: string }[] = [
  { id: "review", title: "To review", empty: "Nothing waiting for you." },
  { id: "waiting", title: "Waiting for the student", empty: "Nobody is still working on their plan." },
  { id: "approved", title: "Approved", empty: "No plan approved yet." },
];

// What the student needs from the mentor: a sent plan or exchange courses to check come first.
function groupOf(row: Row): Group {
  const plan = savedPlan(row);
  const state = plan && row.student.review ? reviewState(row.student.review, plan) : "none";
  if (state === "submitted" || (state === "changed" && row.student.review?.status === "submitted") || pendingExchange(row).length) return "review";
  if (state === "approved") return "approved";
  return "waiting";
}

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-tint text-[12px] font-semibold text-ink">
      {initials(name)}
    </span>
  );
}

// One student in the list: who, their program and credits, where the plan stands, the button.
function StudentLine({ row, selected, onOpen }: { row: Row; selected: boolean; onOpen: () => void }) {
  const { student, plan, degree, check } = row;
  const finish = plan ? lastTerm(plan) : null;
  const exchange = pendingExchange(row).length;
  return (
    <div className={`flex items-center gap-x-4 px-4 py-3.5 transition-colors md:px-5 ${selected ? "bg-tint" : ""}`} aria-current={selected ? "true" : undefined}>
      <Avatar name={student.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {student.name}
          <span className="ml-2 font-normal text-mute">{student.student_id ?? ""}</span>
        </p>
        <p className="truncate text-[13px] text-mute">
          {degree?.title.replace(/^Bachelor of (Science|Arts) in /, "").replace(/^Bachelor of /, "") ?? plan?.program ?? "No plan saved yet"}
          {check ? ` · ${check.total_credits}${degree ? ` of ${degree.min_credits}` : ""} credits` : ""}
          {finish ? ` · finishes ${finish}` : ""}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Status row={row} />
          <ReviewChip row={row} />
          {exchange > 0 && (
            <span className="text-[12px] text-warn">
              {exchange} exchange {exchange === 1 ? "course" : "courses"} to check
            </span>
          )}
        </div>
      </div>
      {plan && (
        <button
          type="button"
          className={`btn shrink-0 px-2.5 py-1 text-xs ${groupOf(row) === "review" && !selected ? "btn-primary" : ""}`}
          aria-expanded={selected}
          onClick={onOpen}
        >
          View plan
        </button>
      )}
    </div>
  );
}

// The open student: the plan to approve or send back, exchange courses, problems, the semesters,
// and the way on to the next student waiting.
function StudentDetail({
  row,
  next,
  onApprovals,
  onReview,
  onNext,
  onClose,
}: {
  row: Row;
  next: Row | null;
  onApprovals: (a: Approval[]) => void;
  onReview: (r: PlanReview, meeting?: Meeting) => void;
  onNext: () => void;
  onClose?: () => void;
}) {
  const [answered, setAnswered] = useState(false);
  const plan = row.plan!;
  const { student } = row;
  // Unplanned requirements are progress, not problems (the planner's Still needed list
  // shows them); list errors and warnings a mentor should act on.
  const problems = (row.check?.issues ?? []).filter((i) => i.severity !== "info" && !PROGRESS_CODES.has(i.code));
  return (
    <div id={`plan-${student.id}`} role="region" aria-label={`${student.name}'s plan`}>
      <div className="flex items-start gap-3">
        <Avatar name={student.name} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">{student.name}</h2>
          <p className="text-[13px] text-mute">
            {[student.student_id, student.email, student.plan ? `saved ${new Date(student.plan.updated_at).toLocaleDateString()}` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {onClose && (
          <button type="button" className="btn px-2.5 py-1 text-xs" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mute">
          {row.degree?.title ?? plan.program}
          {plan.specialization ? ` · ${plan.specialization}` : " · no specialization chosen"}
          {plan.minor ? ` · minor ${plan.minor}` : ""}
          {` · ${plan.completed?.length ?? 0} completed courses`}
          {plan.internship === "combined" ? " · combined internship and capstone" : ""}
        </p>
        <DownloadPlan row={row} />
      </div>
      <PlanReviewSection
        row={row}
        onReview={(r, m) => {
          onReview(r, m);
          setAnswered(true);
        }}
      />
      <AnimatePresence>
        {answered && next && (
          <motion.div
            ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] border border-ok-line bg-ok-soft px-4 py-3 text-sm text-ok"
          >
            <span>Answer saved. Next waiting: {next.student.name}.</span>
            <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" onClick={onNext}>
              Next student
            </button>
          </motion.div>
        )}
      </AnimatePresence>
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
      <h3 className="mt-7 text-sm font-semibold">Semesters</h3>
      <SemesterGrid terms={plan.terms} />
    </div>
  );
}

// The green overview: the three counts and how many plans are approved so far.
function Overview({ rows }: { rows: Row[] | null }) {
  const count = (g: Group) => rows?.filter((r) => groupOf(r) === g).length ?? 0;
  const total = rows?.length ?? 0;
  const approved = count("approved");
  return (
    <Enter as="section" from="scale" duration={0.9} aria-label="Overview" className="mx-3 mt-3 rounded-[28px] bg-panel px-6 py-9 text-on-panel md:mx-5 md:px-12 md:py-11">
      <div className="mx-auto max-w-[1180px]">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Enter as="p" from="fade" className="text-[13px] font-medium text-on-panel/65">
              Mentor dashboard
            </Enter>
            <Words as="h1" step={1} text="Your students" className="mt-2 font-display text-[clamp(2.2rem,4.6vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.025em]" />
            <Enter as="p" from="fade" step={3} className="mt-3 max-w-md text-[15px] text-on-panel/75">
              Approve freshmen’s and sophomores’ plans, or send them back with what to change and a meeting.
            </Enter>
          </div>
          <Stagger as="dl" from="up" step={4} className="grid grid-cols-3 gap-6 sm:gap-10">
            {GROUPS.map((g) => (
              <div key={g.id}>
                <dt className="text-[13px] font-medium text-on-panel/60">{g.title}</dt>
                <dd className="mt-1 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-semibold leading-none tabular-nums">{rows ? count(g.id) : "—"}</dd>
              </div>
            ))}
          </Stagger>
        </div>
        <div className="mt-9 border-t border-on-panel/15 pt-5">
          <div className="flex items-baseline justify-between text-[13px] text-on-panel/70">
            <span>Plans approved</span>
            <span className="tabular-nums">
              {approved} of {total}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-on-panel/12">
            <motion.div
              className="h-full rounded-full bg-gold"
              initial={{ width: 0 }}
              animate={{ width: total ? `${(approved / total) * 100}%` : 0 }}
              transition={{ duration: 0.9, ease: EASE, delay: 0.5 }}
            />
          </div>
        </div>
      </div>
    </Enter>
  );
}

export default function MentorDashboard() {
  const { status, user, token } = useAuth();
  const wide = useWide();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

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

  if (status === "loading" || !isMentor)
    return (
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
        <Enter as="p" className="eyebrow">
          Mentor dashboard
        </Enter>
        <Words as="h1" step={1} text="Your students" className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.025em]" />
        {status === "loading" ? (
          <p className="mt-8 text-sm text-mute">Loading…</p>
        ) : (
          <div className="mt-8 flex flex-col items-start gap-5">
            <p className="max-w-xl text-base leading-relaxed text-mute">
              This dashboard is for peer mentors. To share your plan with your mentor, choose them on your profile.
            </p>
            <Link href="/profile" className="btn btn-primary">
              Choose your mentor
            </Link>
          </div>
        )}
      </main>
    );

  const update = (id: string, change: (r: Row) => Row) => setRows((all) => all?.map((r) => (r.student.id === id ? change(r) : r)) ?? all);
  const groups = GROUPS.map((g) => ({ ...g, members: rows?.filter((r) => groupOf(r) === g.id) ?? [] }));
  const toReview = groups[0].members;
  const open = rows?.find((r) => r.student.id === openId && r.plan) ?? null;
  const nextAfter = (id: string) => toReview.find((r) => r.student.id !== id) ?? null;
  const toggle = (id: string) => setOpenId(openId === id ? null : id);
  const detail = (row: Row, closable: boolean) => (
    <StudentDetail
      key={row.student.id}
      row={row}
      next={nextAfter(row.student.id)}
      onApprovals={(approvals) => update(row.student.id, (r) => ({ ...r, student: { ...r.student, approvals } }))}
      onReview={(review, meeting) => update(row.student.id, (r) => ({ ...r, student: { ...r.student, review, ...(meeting ? { meeting } : {}) } }))}
      onNext={() => setOpenId(nextAfter(row.student.id)?.student.id ?? null)}
      onClose={closable ? () => setOpenId(null) : undefined}
    />
  );

  return (
    <main className="flex-1 pb-16">
      <Overview rows={rows} />
      <div className="mx-auto mt-10 max-w-[1240px] px-5 md:px-8">
        {error && (
          <p role="alert" className="mb-6 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}
        {rows === null && <p className="text-sm text-mute">Loading your students…</p>}
        {rows?.length === 0 && <p className="text-sm text-mute">No students yet. Students choose you as their mentor on their profile page.</p>}
        {rows && rows.length > 0 && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            <div className="flex flex-col gap-8">
              {token && <Concerns token={token} />}
              <Stagger as="div" from="up" gap={0.1} className="flex flex-col gap-8" aria-label="Students" role="group">
                {groups.map((g) => (
                  <section key={g.id} aria-labelledby={`group-${g.id}`}>
                    <h2 id={`group-${g.id}`} className="flex items-baseline gap-2 text-base font-semibold">
                      {g.title}
                      <span className="rounded-full bg-tint px-2 py-0.5 text-[12px] font-medium text-mute tabular-nums">{g.members.length}</span>
                    </h2>
                    {g.members.length === 0 ? (
                      <p className="mt-2 text-sm text-mute">{g.empty}</p>
                    ) : (
                      <ul aria-label={g.title} className="card mt-3 divide-y divide-line overflow-hidden">
                        {g.members.map((row) => (
                          <li key={row.student.id} id={`student-${row.student.id}`}>
                            <StudentLine row={row} selected={openId === row.student.id} onOpen={() => toggle(row.student.id)} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </Stagger>
            </div>
            {wide && (
              <div className="card lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto" data-lenis-prevent>
                {open ? (
                  <motion.div key={open.student.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: EASE }} className="p-6 md:p-8">
                    {detail(open, false)}
                  </motion.div>
                ) : (
                  <div className="grid min-h-[420px] place-items-center p-8 text-center">
                    <div>
                      <p className="font-display text-lg font-semibold">Choose a student</p>
                      <p className="mt-1 text-sm text-mute">
                        {toReview.length ? `${toReview.length} ${toReview.length === 1 ? "has" : "have"} something for you to review.` : "Nothing waiting for you."}
                      </p>
                      {toReview[0]?.plan && (
                        <button type="button" className="btn btn-primary mt-5" onClick={() => setOpenId(toReview[0].student.id)}>
                          Start with {toReview[0].student.name}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {!wide && (
        <SidePanel open={open !== null} label={open ? `${open.student.name}'s plan` : ""} onClose={() => setOpenId(null)}>
          {open && detail(open, true)}
        </SidePanel>
      )}
    </main>
  );
}
