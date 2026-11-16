"use client";

// Advisor dashboard: the students who chose this AUI advisor as theirs (A61), each with their mentor's
// approval of the degree plan and the next semester's pre-registration form, which the advisor
// approves or denies (A63). Laid out like an inbox (user's pick of three, 2026-10-23): a green
// overview (counts, cleared so far), the students grouped by where they stand on the left, the
// open student's form and plan on the right (a side panel on narrow screens), and after an answer
// the way on to the next student waiting.

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { EASE, Enter, Stagger, Words } from "@/components/motion/Enter";
import { getCatalogs, getCourses, getDegrees, validatePlan, type Degree, type Plan, type ValidationResult } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { withEdition } from "@/lib/catalog";
import { clearanceState, nextSemester } from "@/lib/clearance";
import { termKey } from "@/lib/plan";
import { needsReview, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import { draftForm, formDetails, signedForm } from "@/lib/prereg";
import { listAdvisees, removeAdvisee, setClearance, type Advisee, type Clearance, type ClearanceAnswer, type Meeting } from "@/lib/users";

import ClearanceForm from "./ClearanceForm";
import StandingCard from "./StandingCard";
import WholePlan from "./WholePlan";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";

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

// The next semester's alternates the student gave, if they are for that semester.
const alternatesFor = (row: Row, semester: { term: string; year: number } | null) => {
  const alt = row.student.plan?.data?.alternates;
  return alt && semester && alt.term === semester.term && alt.year === semester.year ? alt.courses : [];
};

// Wide screens keep the open student beside the list; narrower ones use the side panel.
export function useWide() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-tint text-[12px] font-semibold text-ink">
      {initials(name)}
    </span>
  );
}

// The program in a few words: "Computer Science · SE".
function programLine(row: Row) {
  const saved = row.student.plan?.data?.plan;
  if (!saved) return "No plan saved yet";
  const title = row.degree?.title.replace(/^Bachelor of (Science|Arts|Business Administration) in /, "") ?? saved.program;
  const short = row.degree?.title.startsWith("Bachelor of Business Administration") ? "Business Administration" : title;
  return saved.specialization ? `${short} · ${saved.specialization}` : short;
}

function actionLabel(row: Row) {
  const { clearance, blocker } = standing(row);
  return clearance?.status === "cleared" ? "View form" : !blocker ? "Review form" : "View plan";
}

// Where the student stands, as a small chip.
function StatusChip({ row }: { row: Row }) {
  const { mentor, clearance, blocker } = standing(row);
  if (clearance?.status === "cleared")
    return <span className="inline-block rounded-md border border-ok-line bg-ok-soft px-2 py-0.5 text-[12px] font-medium text-ok">Cleared {day(clearance.clearance.cleared_at)}</span>;
  const [label, tone] = MENTOR_LABEL[mentor];
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`inline-block rounded-md border px-2 py-0.5 text-[12px] font-medium ${tone}`}>{label}</span>
      {blocker && mentor === "approved" && <span className="text-[12px] text-danger">{blocker}</span>}
      {clearance?.status === "changed" && <span className="text-[12px] text-warn">Changed since you answered</span>}
      {clearance?.status === "denied" && <span className="text-[12px] text-mute">Denied {day(clearance.clearance.cleared_at)}</span>}
    </span>
  );
}

// One student in the list: who, their program, where they stand, and the button that opens them.
function StudentLine({ row, selected, onOpen }: { row: Row; selected: boolean; onOpen: () => void }) {
  const { student } = row;
  const { blocker, clearance } = standing(row);
  const primary = !blocker && clearance?.status !== "cleared";
  return (
    <div
      className={`flex items-center gap-x-4 px-4 py-3.5 transition-colors md:px-5 ${selected ? "bg-tint" : ""}`}
      aria-current={selected ? "true" : undefined}
    >
      <Avatar name={student.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {student.name}
          <span className="ml-2 font-normal text-mute">{student.student_id ?? ""}</span>
        </p>
        <p className="truncate text-[13px] text-mute">{programLine(row)}</p>
        <div className="mt-1.5">
          <StatusChip row={row} />
        </div>
      </div>
      <Button
        variant={primary && !selected ? "primary" : "outline"}
        size="xs"
        className="shrink-0"
        aria-expanded={selected}
        onClick={onOpen}
        disabled={!row.student.plan?.data?.plan}
      >
        {actionLabel(row)}
      </Button>
    </div>
  );
}

// The open student: the pre-registration form, the whole plan, and the way on to the next one.
function StudentDetail({
  row,
  next,
  onChange,
  onRemove,
  onNext,
  onClose,
}: {
  row: Row;
  next: Row | null; // the next student ready to clear, if any
  onChange: (c: Clearance[], meeting?: Meeting) => void;
  onRemove: () => void;
  onNext: () => void;
  onClose?: () => void;
}) {
  const { token, user } = useAuth();
  const ask = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answeredNow, setAnsweredNow] = useState(false);
  const { student, check: result, degree } = row;
  const { saved, mentor, semester, clearance, blocker } = standing(row);
  const junior = result ? !needsReview(result.earned_credits) : false;
  const courses = useQuery({
    queryKey: ["courses", row.plan?.catalog_year],
    queryFn: () => getCourses(row.plan?.catalog_year),
    enabled: !!row.plan,
  });
  const catalog = new Map((courses.data ?? []).map((c) => [c.code, c]));

  const answer = async (body: Partial<ClearanceAnswer>) => {
    if (!token || !semester || !row.plan) return;
    setBusy(true);
    setError(null);
    try {
      const base = { term: semester.term, year: semester.year, courses: semester.courses };
      const clearances = await setClearance(token, student.id, {
        ...base,
        alternates: alternatesFor(row, semester),
        form: formDetails(row.plan, degree),
        ...body,
      });
      // The meeting just called, as the dashboard will list it on the next load.
      const meeting: Meeting | undefined = body.meeting && {
        id: "new",
        host_name: user?.name ?? "",
        host_role: "advisor",
        about: "form",
        starts_at: body.meeting.starts_at,
        place: body.meeting.place,
        note: body.meeting.note ?? "",
        status: "proposed",
        created_at: new Date().toISOString(),
        confirmed_at: null,
      };
      onChange(clearances, meeting);
      setAnsweredNow(body.cleared !== false);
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

  if (!saved) return null;
  return (
    <div id={`advisee-${student.id}`} aria-label={`${student.name}'s form and plan`} role="region">
      <div className="flex items-start gap-3">
        <Avatar name={student.name} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold tracking-[-0.015em]">{student.name}</h2>
          <p className="text-[13px] text-mute">
            {[student.student_id, junior ? "junior or senior" : null, student.email].filter(Boolean).join(" · ")}
          </p>
        </div>
        {onClose && (
          <Button variant="outline" size="xs" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="mt-5">
        {row.plan && <StandingCard plan={row.plan} catalog={catalog} semester={semester} earned={result?.earned_credits ?? null} />}
        {form && (
          <ClearanceForm
            // A new answer starts the form afresh (the deny box closed): it stays open across answers.
            key={clearance?.status ?? "none"}
            form={form}
            state={clearance?.status ?? "none"}
            comment={answered?.comment ?? ""}
            meeting={student.meeting ?? null}
            blocker={blocker}
            busy={busy}
            onApprove={() => void answer({ decision: "approve" })}
            onDeny={(reason, meeting) => void answer({ decision: "deny", comment: reason, meeting })}
            onUndo={() => void answer({ cleared: false })}
            onDownload={download}
          />
        )}
      </div>
      {/* Right under the answer buttons, where the eyes are. */}
      <AnimatePresence>
        {answeredNow && next && (
          <motion.div
            // Brought into view: the panel scrolls on its own, and the answer was given at its foot.
            ref={(el) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-ctl)] border border-ok-line bg-ok-soft px-4 py-3 text-sm text-ok"
          >
            <span>Answer saved. Next waiting: {next.student.name}.</span>
            <Button size="sm" onClick={onNext}>
              Next student
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      <h3 className="mt-7 text-sm font-semibold">Whole plan</h3>
      <p className="mt-1 text-sm text-mute">
        {degree?.title ?? saved.program}
        {saved.specialization ? ` · ${saved.specialization}` : ""}
        {result ? ` · ${result.total_credits} of ${degree?.min_credits ?? "?"} credits, ${result.earned_credits} earned` : ""}
        {` · mentor ${student.mentor_name ?? "none chosen"}`}
      </p>
      <WholePlan plan={row.plan ?? saved} catalog={catalog} highlight={semester ? termKey(semester) : undefined} />
      <button
        type="button"
        className="mt-4 text-[13px] text-mute underline-offset-2 hover:text-ink hover:underline"
        title="For a student who chose you by mistake; they can choose their advisor again on Profile"
        onClick={async () => {
          const sure = await ask({
            title: `Remove ${student.name} from your list?`,
            message: "Use this if they chose you by mistake. They can choose their advisor again on Profile.",
            confirmLabel: "Remove",
            destructive: true,
          });
          if (sure) onRemove();
        }}
      >
        Not my student
      </button>
    </div>
  );
}

// A panel that slides in from the right over the page; Escape or the backdrop closes it.
export function SidePanel({ open, label, onClose, children }: { open: boolean; label: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="backdrop"
              aria-hidden
              className="fixed inset-0 z-[70] bg-black/35"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
            <motion.div
              key="panel"
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label={label}
              tabIndex={-1}
              data-lenis-prevent
              className="fixed inset-y-0 right-0 z-[71] w-full overflow-y-auto bg-paper px-5 py-6 shadow-2xl outline-none sm:w-[min(820px,92vw)] md:px-8 md:py-8"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.45, ease: EASE }}
            >
              {children}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

// The green overview: the three counts and how many are cleared so far.
function Overview({ rows }: { rows: Row[] | null }) {
  const count = (g: Group) => rows?.filter((r) => standing(r).group === g).length ?? 0;
  const total = rows?.length ?? 0;
  const cleared = count("cleared");
  return (
    <Enter
      as="section"
      from="scale"
      duration={0.9}
      aria-label="Overview"
      className="mx-3 mt-3 rounded-[28px] bg-panel px-6 py-9 text-on-panel md:mx-5 md:px-12 md:py-11"
    >
      <div className="mx-auto max-w-[1180px]">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Enter as="p" from="fade" className="text-[13px] font-medium text-on-panel/65">
              Advisor dashboard
            </Enter>
            <Words as="h1" step={1} text="Your advisees" className="mt-2 font-display text-[clamp(2.2rem,4.6vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.025em]" />
            <Enter as="p" from="fade" step={3} className="mt-3 max-w-md text-[15px] text-on-panel/75">
              Clear freshmen and sophomores to register, one semester at a time.
            </Enter>
            <Enter from="fade" step={4}>
              <details className="mt-2 max-w-xl text-[13px] text-on-panel/70">
                <summary className="cursor-pointer font-medium text-on-panel/85 underline-offset-4 hover:underline">How clearance works</summary>
                <p className="mt-2 leading-relaxed">
                  Once a student’s peer mentor has approved the plan, review the next semester’s pre-registration form and
                  approve it, or deny it with a reason the student sees. A change to that semester’s courses needs a new answer.
                </p>
              </details>
            </Enter>
          </div>
          <Stagger as="dl" from="up" step={4} className="grid grid-cols-3 gap-6 sm:gap-10">
            {GROUPS.map((g) => (
              <div key={g.id}>
                <dt className="text-[13px] font-medium text-on-panel/60">{g.title}</dt>
                <dd className="mt-1 font-display text-[clamp(2rem,3.6vw,2.75rem)] font-semibold leading-none tabular-nums">
                  {rows ? count(g.id) : "—"}
                </dd>
              </div>
            ))}
          </Stagger>
        </div>
        <div className="mt-9 border-t border-on-panel/15 pt-5">
          <div className="flex items-baseline justify-between text-[13px] text-on-panel/70">
            <span>Cleared this semester</span>
            <span className="tabular-nums">
              {cleared} of {total}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-on-panel/12">
            <motion.div
              className="h-full rounded-full bg-gold"
              initial={{ width: 0 }}
              animate={{ width: total ? `${(cleared / total) * 100}%` : 0 }}
              transition={{ duration: 0.9, ease: EASE, delay: 0.5 }}
            />
          </div>
        </div>
      </div>
    </Enter>
  );
}

export default function AdvisorDashboard() {
  const { status, user, token } = useAuth();
  const wide = useWide();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdvisor = user?.role === "advisor";
  // The student whose form is open; Home's "Review form" opens one here (?review=<id>). Read after
  // the page has arrived: on a link from Home the address changes only once the page is shown.
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("review");
    if (id) queueMicrotask(() => setOpenId(id));
  }, []);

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

  if (status === "loading" || !isAdvisor)
    return (
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
        <Enter as="p" className="eyebrow">
          Advisor dashboard
        </Enter>
        <Words as="h1" step={1} text="Your advisees" className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4rem)] font-semibold leading-[1.05] tracking-[-0.025em]" />
        {status === "loading" ? (
          <p className="mt-8 text-sm text-mute">Loading…</p>
        ) : (
          <div className="mt-8 flex flex-col items-start gap-5">
            <p className="max-w-xl text-base leading-relaxed text-mute">This dashboard is for AUI advisors. Choose your advisor on your profile.</p>
            <ButtonLink href="/profile">
              Open your profile
            </ButtonLink>
          </div>
        )}
      </main>
    );

  const groups = GROUPS.map((g) => ({ ...g, members: rows?.filter((r) => standing(r).group === g.id) ?? [] }));
  const ready = groups[0].members;
  const open = rows?.find((r) => r.student.id === openId) ?? null;
  const nextAfter = (id: string) => ready.find((r) => r.student.id !== id) ?? null;
  const detail = (row: Row, closable: boolean) => (
    <StudentDetail
      key={row.student.id}
      row={row}
      next={nextAfter(row.student.id)}
      onChange={(clearances, meeting) =>
        update(row.student.id, (r) => ({ ...r, student: { ...r.student, clearances, ...(meeting ? { meeting } : {}) } }))
      }
      onRemove={() =>
        token &&
        removeAdvisee(token, row.student.id)
          .then(() => {
            setRows((all) => all?.filter((r) => r.student.id !== row.student.id) ?? all);
            setOpenId(null);
          })
          .catch((e) => setError((e as Error).message))
      }
      onNext={() => setOpenId(nextAfter(row.student.id)?.student.id ?? null)}
      onClose={closable ? () => setOpenId(null) : undefined}
    />
  );
  const toggle = (id: string) => setOpenId(openId === id ? null : id);
  const status_ = (
    <>
      {error && (
        <p role="alert" className="mb-6 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
      {rows === null && <p className="text-sm text-mute">Loading your students…</p>}
      {rows?.length === 0 && <p className="text-sm text-mute">No students yet. Students choose you as their advisor on their profile.</p>}
    </>
  );
  const list = (
    <Stagger from="up" gap={0.1} className="flex flex-col gap-8">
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
  );
  const panel = (
    <SidePanel open={open !== null} label={open ? `${open.student.name}'s form and plan` : ""} onClose={() => setOpenId(null)}>
      {open && detail(open, true)}
    </SidePanel>
  );

  return (
    <main className="flex-1 pb-16">
      <Overview rows={rows} />
      <div className="mx-auto mt-10 max-w-[1240px] px-5 md:px-8">
        {status_}
        {rows && rows.length > 0 && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            {list}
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
                        {ready.length ? `${ready.length} ${ready.length === 1 ? "is" : "are"} ready for you to clear.` : "Nobody is waiting for you."}
                      </p>
                      {ready[0] && (
                        <Button className="mt-5" onClick={() => setOpenId(ready[0].student.id)}>
                          Start with {ready[0].student.name}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {!wide && panel}
    </main>
  );
}
