"use client";

// Advisor dashboard: the students who chose this AUI advisor as theirs (A61), each with their mentor's
// approval of the degree plan and the next semester's pre-registration form, which the advisor
// approves or denies (A63).

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Enter, Stagger, Words } from "@/components/motion/Enter";
import { getCatalogs, getCourses, getDegrees, validatePlan, type Degree, type Plan, type ValidationResult } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { withEdition } from "@/lib/catalog";
import { clearanceState, nextSemester } from "@/lib/clearance";
import SemesterGrid from "@/components/plan/SemesterGrid";
import { termKey, termLabel } from "@/lib/plan";
import { needsReview, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import { draftForm, formDetails, signedForm } from "@/lib/prereg";
import { listAdvisees, removeAdvisee, setClearance, type Advisee, type Clearance, type ClearanceAnswer } from "@/lib/users";

import ClearanceForm from "./ClearanceForm";

export interface Row {
  student: Advisee<Saved>;
  plan: Plan | null; // with the edition filled in, for checking
  degree: Degree | undefined;
  check: ValidationResult | null;
}

async function check(student: Advisee<Saved>, catalogs: Awaited<ReturnType<typeof getCatalogs>> | undefined): Promise<Row> {
  const saved = student.plan?.data;
  const plan = saved?.plan ? withEdition(saved.plan, saved.start ?? { term: "fall", year: new Date().getFullYear() }, catalogs) : null;
  if (!plan) return { student, plan, degree: undefined, check: null };
  const [result, degrees] = await Promise.all([validatePlan(plan).catch(() => null), getDegrees(plan.catalog_year).catch(() => [])]);
  return { student, plan, degree: degrees.find((d) => d.code === plan.program), check: result };
}

export async function loadRows(token: string): Promise<Row[]> {
  const [students, catalogs] = await Promise.all([listAdvisees<Saved>(token), getCatalogs().catch(() => undefined)]);
  return Promise.all(students.map((s) => check(s, catalogs)));
}

const day = (iso: string) => new Date(iso).toLocaleDateString();

const MENTOR_LABEL = {
  none: ["Not sent to the mentor", "border-line bg-paper text-mute"],
  submitted: ["Waiting for the mentor", "border-line bg-paper text-mute"],
  returned: ["Sent back by the mentor", "border-line bg-paper text-mute"],
  changed: ["Changed since the mentor saw it", "border-warn-line bg-warn-soft text-warn"],
  approved: ["Approved by the mentor", "border-ok-line bg-ok-soft text-ok"],
} as const;

// Where a student stands for the advisor: everything the row shows, worked out once.
export function standing(row: Row) {
  const saved = row.student.plan?.data?.plan ?? null;
  const mentor = saved ? reviewState(row.student.review, saved) : "none";
  const semester = saved ? nextSemester(saved) : null;
  const clearance = semester ? clearanceState(row.student.clearances, semester) : null;
  const errors = row.check?.issues.filter((i) => i.severity === "error").length ?? 0;
  const blocker = !saved
    ? "No plan saved yet"
    : mentor !== "approved"
      ? MENTOR_LABEL[mentor][0]
      : errors
        ? `${errors} ${errors === 1 ? "problem" : "problems"} to fix`
        : !semester
          ? "No semester planned"
          : clearance?.status === "denied"
            ? "Denied, waiting for the student's changes"
            : null;
  const group: Group = clearance?.status === "cleared" ? "cleared" : blocker ? "waiting" : "ready";
  return { saved, mentor, semester, clearance, blocker, group };
}

type Group = "ready" | "waiting" | "cleared";
const GROUPS: { id: Group; title: string; empty: string }[] = [
  { id: "ready", title: "Ready to clear", empty: "Nobody is waiting for you." },
  { id: "waiting", title: "Not ready yet", empty: "Nobody is waiting on their mentor." },
  { id: "cleared", title: "Cleared", empty: "Nobody is cleared yet." },
];

const COLUMNS = "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1.5fr)_auto]";

// The next semester's alternates the student gave, if they are for that semester.
const alternatesFor = (row: Row, semester: { term: string; year: number } | null) => {
  const alt = row.student.plan?.data?.alternates;
  return alt && semester && alt.term === semester.term && alt.year === semester.year ? alt.courses : [];
};

function StudentRow({
  row,
  open,
  onToggle,
  onChange,
  onRemove,
}: {
  row: Row;
  open: boolean; // kept by the dashboard, so the form stays open when the student changes group
  onToggle: () => void;
  onChange: (c: Clearance[]) => void;
  onRemove: () => void;
}) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { student, check: result, degree } = row;
  const { saved, mentor, semester, clearance, blocker } = standing(row);
  const junior = result ? !needsReview(result.earned_credits) : false;
  const courses = useQuery({
    queryKey: ["courses", row.plan?.catalog_year],
    queryFn: () => getCourses(row.plan?.catalog_year),
    enabled: open && !!row.plan,
  });
  const catalog = new Map((courses.data ?? []).map((c) => [c.code, c]));

  const answer = async (body: Partial<ClearanceAnswer>) => {
    if (!token || !semester || !row.plan) return;
    setBusy(true);
    setError(null);
    try {
      const base = { term: semester.term, year: semester.year, courses: semester.courses };
      onChange(
        await setClearance(token, student.id, {
          ...base,
          alternates: alternatesFor(row, semester),
          form: formDetails(row.plan, degree),
          ...body,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const review = student.review;
  const answered = clearance && clearance.status !== "none" ? clearance.clearance : null;
  const form =
    answered?.status === "cleared" && answered.payload && clearance?.status === "cleared"
      ? signedForm(answered.payload, catalog, review?.submitted_at ?? null)
      : semester && row.plan
        ? draftForm({
            plan: row.plan,
            degree,
            semester,
            alternates: alternatesFor(row, semester),
            catalog,
            student: { name: student.name, studentId: student.student_id ?? null },
            sentAt: review?.submitted_at ?? null,
            mentor: { name: review?.mentor_name ?? null, approvedAt: mentor === "approved" ? (review?.reviewed_at ?? null) : null },
          })
        : null;
  const download =
    answered?.status === "cleared" && answered.payload && answered.signature && clearance?.status === "cleared"
      ? async () => {
          const { downloadPreregForm } = await import("@/lib/export/preregPdf");
          await downloadPreregForm(signedForm(answered.payload!, catalog, review?.submitted_at ?? null), answered.payload!, answered.signature!);
        }
      : null;

  const [label, tone] = MENTOR_LABEL[mentor];
  return (
    <li className="border-t border-line first:border-t-0" id={`student-${student.id}`}>
      <div className={`grid items-center gap-x-5 gap-y-1.5 px-5 py-3.5 md:px-6 ${COLUMNS}`}>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{student.name}</p>
          <p className="truncate text-[13px] text-mute">
            {student.student_id ?? student.email}
            {junior ? " · junior or senior" : ""}
          </p>
        </div>
        <div className="min-w-0">
          <span className={`inline-block rounded-md border px-2 py-0.5 text-[12px] font-medium ${tone}`}>{label}</span>
          {blocker && mentor === "approved" && <p className="mt-1 text-[13px] text-danger">{blocker}</p>}
        </div>
        <div className="min-w-0 text-sm">
          {semester ? (
            <>
              <span className="font-medium">{termLabel(semester)}</span>
              <span className="text-mute"> · {semester.courses.length} courses</span>
              {clearance?.status === "cleared" && (
                <p className="text-[13px] text-ok">Approved {day(clearance.clearance.cleared_at)}</p>
              )}
              {clearance?.status === "denied" && <p className="text-[13px] text-mute">Denied {day(clearance.clearance.cleared_at)}</p>}
              {clearance?.status === "changed" && <p className="text-[13px] text-warn">Changed since you answered</p>}
            </>
          ) : (
            <span className="text-mute">—</span>
          )}
        </div>
        <div className="flex items-center gap-2 md:justify-end">
          {saved && (
            <button
              type="button"
              className={`btn px-2.5 py-1 text-xs ${!blocker && clearance?.status !== "cleared" && !open ? "btn-primary" : ""}`}
              aria-expanded={open}
              aria-controls={`advisee-${student.id}`}
              onClick={onToggle}
            >
              {open ? "Close" : clearance?.status === "cleared" ? "View form" : !blocker ? "Review form" : "View plan"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="px-5 pb-3 text-sm text-danger md:px-6">{error}</p>}
      {open && saved && (
        <div id={`advisee-${student.id}`} className="border-t border-line bg-paper px-5 py-5 md:px-6">
          {form && (
            <ClearanceForm
              form={form}
              state={clearance?.status ?? "none"}
              comment={answered?.comment ?? ""}
              blocker={blocker}
              busy={busy}
              onApprove={() => void answer({ decision: "approve" })}
              onDeny={(reason) => void answer({ decision: "deny", comment: reason })}
              onUndo={() => void answer({ cleared: false })}
              onDownload={download}
            />
          )}
          <h3 className="mt-6 text-sm font-semibold">Whole plan</h3>
          <p className="mt-1 text-sm text-mute">
            {degree?.title ?? saved.program}
            {saved.specialization ? ` · ${saved.specialization}` : ""}
            {result ? ` · ${result.total_credits} of ${degree?.min_credits ?? "?"} credits, ${result.earned_credits} earned` : ""}
            {` · mentor ${student.mentor_name ?? "none chosen"} · ${student.email}`}
          </p>
          <SemesterGrid terms={saved.terms} highlight={semester ? termKey(semester) : undefined} />
          <button
            type="button"
            className="mt-4 text-[13px] text-mute underline-offset-2 hover:text-ink hover:underline"
            title="For a student who chose you by mistake; they can choose their advisor again on Profile"
            onClick={() => window.confirm(`${student.name} is not your advisee? They will be removed from your list.`) && onRemove()}
          >
            Not my student
          </button>
        </div>
      )}
    </li>
  );
}

export default function AdvisorDashboard() {
  const { status, user, token } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdvisor = user?.role === "advisor";
  // The student whose form is open; Home's "Review form" opens one here (?review=<id>).
  const [openId, setOpenId] = useState(() => new URLSearchParams(window.location.search).get("review"));

  useEffect(() => {
    if (!token || !isAdvisor) return;
    let live = true;
    loadRows(token)
      .then((r) => live && setRows(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token, isAdvisor]);

  const update = (id: string, change: (r: Row) => Row) => setRows((all) => all?.map((r) => (r.student.id === id ? change(r) : r)) ?? all);

  const shell = (body: React.ReactNode) => (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <Enter as="p" className="eyebrow">
        Advisor dashboard
      </Enter>
      <Words as="h1" step={1} text={"Your advisees"} className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.025em]" />
      {body}
    </main>
  );

  if (status === "loading") return shell(<p className="mt-8 text-sm text-mute">Loading…</p>);
  if (!isAdvisor)
    return shell(
      <div className="mt-8 flex flex-col items-start gap-5">
        <p className="max-w-xl text-base leading-relaxed text-mute">
          This dashboard is for AUI advisors. Choose your advisor on your profile.
        </p>
        <Link href="/profile" className="btn btn-primary">
          Open your profile
        </Link>
      </div>,
    );

  return shell(
    <>
      <p className="mt-4 max-w-2xl text-sm text-mute">
        Freshmen and sophomores need your clearance to register. Once their peer mentor has approved the plan, review the
        next semester’s pre-registration form and approve it, or deny it with a reason. A change to that semester’s
        courses needs a new answer.
      </p>
      {error && (
        <p role="alert" className="mt-6 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      <p className="mt-8 text-sm text-mute">
        {rows === null
          ? "Loading your students…"
          : rows.length === 0
            ? "No students yet. Students choose you as their advisor on their profile."
            : `${rows.length} ${rows.length === 1 ? "student" : "students"}.`}
      </p>
      {rows && rows.length > 0 && (
        <Stagger from="up" gap={0.12} className="mt-4 flex flex-col gap-8">
          {GROUPS.map((g) => {
            const members = rows.filter((r) => standing(r).group === g.id);
            return (
              <section key={g.id} aria-labelledby={`group-${g.id}`}>
                <h2 id={`group-${g.id}`} className="text-base font-semibold">
                  {g.title} <span className="font-normal text-mute">· {members.length}</span>
                </h2>
                {members.length === 0 ? (
                  <p className="mt-2 text-sm text-mute">{g.empty}</p>
                ) : (
                  <div className="card mt-3 overflow-hidden">
                    <div className={`hidden gap-x-5 border-b border-line bg-paper px-6 py-2 text-[12px] font-medium text-mute md:grid ${COLUMNS}`}>
                      <span>Student</span>
                      <span>Mentor</span>
                      <span>Next semester</span>
                      <span className="text-right">Action</span>
                    </div>
                    <ul aria-label={g.title}>
                      {members.map((row) => (
                        <StudentRow
                          key={row.student.id}
                          row={row}
                          open={openId === row.student.id}
                          onToggle={() => setOpenId(openId === row.student.id ? null : row.student.id)}
                          onChange={(clearances) => update(row.student.id, (r) => ({ ...r, student: { ...r.student, clearances } }))}
                          onRemove={() =>
                            token &&
                            removeAdvisee(token, row.student.id)
                              .then(() => setRows((all) => all?.filter((r) => r.student.id !== row.student.id) ?? all))
                              .catch((e) => setError((e as Error).message))
                          }
                        />
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </Stagger>
      )}
    </>,
  );
}
