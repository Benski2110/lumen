"use client";

// Advisor dashboard: the students assigned to this AUI advisor, each with their mentor's
// approval of the degree plan and the next semester to register for, which the advisor clears.

import Link from "next/link";
import { useEffect, useState } from "react";

import { getCatalogs, getDegrees, validatePlan, type Degree, type Plan, type ValidationResult } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { withEdition } from "@/lib/catalog";
import { clearanceState, nextSemester } from "@/lib/clearance";
import SemesterGrid from "@/components/plan/SemesterGrid";
import { termKey, termLabel } from "@/lib/plan";
import { needsReview, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import { addAdvisee, listAdvisees, removeAdvisee, setClearance, type Advisee, type Clearance } from "@/lib/users";

interface Row {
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

async function loadRows(token: string): Promise<Row[]> {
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
function standing(row: Row) {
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

function StudentRow({ row, onChange, onRemove }: { row: Row; onChange: (c: Clearance[]) => void; onRemove: () => void }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { student, check: result, degree } = row;
  const { saved, mentor, semester, clearance, blocker } = standing(row);
  const junior = result ? !needsReview(result.earned_credits) : false;

  const send = async (cleared: boolean) => {
    if (!token || !semester) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await setClearance(token, student.id, semester, semester.courses, cleared));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const [label, tone] = MENTOR_LABEL[mentor];
  return (
    <li className="border-t border-line first:border-t-0">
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
                <p className="text-[13px] text-ok">Cleared {day(clearance.clearance.cleared_at)}</p>
              )}
              {clearance?.status === "changed" && <p className="text-[13px] text-warn">Changed since you cleared it</p>}
            </>
          ) : (
            <span className="text-mute">—</span>
          )}
        </div>
        <div className="flex items-center gap-2 md:justify-end">
          {clearance?.status === "cleared" ? (
            <button type="button" className="btn px-2.5 py-1 text-xs" disabled={busy} onClick={() => void send(false)}>
              Undo
            </button>
          ) : (
            !blocker &&
            semester && (
              <button type="button" className="btn btn-primary px-2.5 py-1 text-xs" disabled={busy} onClick={() => void send(true)}>
                {clearance?.status === "changed" ? "Clear again" : `Clear for ${termLabel(semester)}`}
              </button>
            )
          )}
          {saved && (
            <button
              type="button"
              className="btn px-2.5 py-1 text-xs"
              aria-expanded={open}
              aria-controls={`advisee-${student.id}`}
              onClick={() => setOpen(!open)}
            >
              {open ? "Hide plan" : "View plan"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="px-5 pb-3 text-sm text-danger md:px-6">{error}</p>}
      {open && saved && (
        <div id={`advisee-${student.id}`} className="border-t border-line bg-paper px-5 py-5 md:px-6">
          <p className="text-sm text-mute">
            {degree?.title ?? saved.program}
            {saved.specialization ? ` · ${saved.specialization}` : ""}
            {result ? ` · ${result.total_credits} of ${degree?.min_credits ?? "?"} credits, ${result.earned_credits} earned` : ""}
            {` · mentor ${student.mentor_name ?? "none chosen"} · ${student.email}`}
          </p>
          <SemesterGrid terms={saved.terms} highlight={semester ? termKey(semester) : undefined} />
          <button
            type="button"
            className="mt-4 text-[13px] text-mute underline-offset-2 hover:text-ink hover:underline"
            onClick={() => window.confirm(`Remove ${student.name} from your students?`) && onRemove()}
          >
            Remove from my students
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
  const [who, setWho] = useState("");
  const [adding, setAdding] = useState(false);
  const isAdvisor = user?.role === "advisor";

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

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !who.trim()) return;
    setAdding(true);
    setError(null);
    try {
      await addAdvisee(token, who);
      setWho("");
      setRows(await loadRows(token));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const update = (id: string, change: (r: Row) => Row) => setRows((all) => all?.map((r) => (r.student.id === id ? change(r) : r)) ?? all);

  const shell = (body: React.ReactNode) => (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <p className="eyebrow">Advisor dashboard</p>
      <h1 className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.025em]">
        Your advisees
      </h1>
      {body}
    </main>
  );

  if (status === "loading") return shell(<p className="mt-8 text-sm text-mute">Loading…</p>);
  if (!isAdvisor)
    return shell(
      <div className="mt-8 flex flex-col items-start gap-5">
        <p className="max-w-xl text-base leading-relaxed text-mute">
          This dashboard is for AUI advisors. Your advisor adds you to their list; you can see who it is on your profile.
        </p>
        <Link href="/profile" className="btn btn-primary">
          Open your profile
        </Link>
      </div>,
    );

  return shell(
    <>
      <p className="mt-4 max-w-2xl text-sm text-mute">
        Freshmen and sophomores need your clearance to register. You can clear the next semester once their peer mentor has
        approved the plan; a change to that semester’s courses needs clearing again.
      </p>
      <form onSubmit={add} className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex min-w-64 flex-1 flex-col gap-1.5 sm:max-w-md">
          <span className="eyebrow">Add a student</span>
          <input
            className="field"
            placeholder="Student ID or email"
            value={who}
            onChange={(e) => setWho(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={adding || !who.trim()}>
          {adding ? "Adding…" : "Add"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-4 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      <p className="mt-8 text-sm text-mute">
        {rows === null
          ? "Loading your students…"
          : rows.length === 0
            ? "No students yet. Add the students assigned to you by their AUI student ID or email."
            : `${rows.length} ${rows.length === 1 ? "student" : "students"}.`}
      </p>
      {rows && rows.length > 0 && (
        <div className="mt-4 flex flex-col gap-8">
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
        </div>
      )}
    </>,
  );
}
