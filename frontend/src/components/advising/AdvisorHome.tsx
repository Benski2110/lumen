"use client";

// Home for a signed-in advisor, on the same layout as the student Home (HomeHero, Roles). The green
// panel (user's pick, 2026-11-17, after "too stale" and "too basic"): a ring of students cleared, a thin
// line of the four stages (student, peer mentor, you, cleared) with a count each, and a table of every
// student with their stage and CGPA, over arcs of light from the corner; a white card per form waiting
// for the advisor under it (A61, A63). Below the hero: every student on the CGPA scale with the
// catalog's course-load zones, who to look out for, and the meetings called (A74).

import Link from "next/link";
import { useEffect, useState } from "react";

import HomeHero, { PANEL } from "@/components/home/HomeHero";
import Roles from "@/components/home/Roles";
import { Enter, Stagger } from "@/components/motion/Enter";
import { getCourses, type Course } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { formatGpa } from "@/lib/gpa";
import { meetingWhen } from "@/lib/meetings";
import { termLabel } from "@/lib/plan";
import { loadAdvice, STANDING_LABEL, type LoadAdvice } from "@/lib/standing";

import { initials, loadRows, standing, type Row } from "./AdvisorDashboard";
import { ButtonLink } from "@/components/ui/Button";

const LINK = "text-sm font-bold underline decoration-on-panel/40 underline-offset-[6px] hover:decoration-on-panel";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const first = (name: string) => name.split(" ")[0];
const open = (row: Row) => `/advising?review=${row.student.id}`;

type Catalogs = Map<string, Map<string, Course>>;

function greeting(name: string) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${name}.`;
}

// "Spring 2027 · 5 courses · Approved by Karim Benali, 23 Oct"
function details(row: Row) {
  const { semester } = standing(row);
  const r = row.student.review;
  const approved = r?.status === "approved" && r.mentor_name ? `Approved by ${r.mentor_name}${r.reviewed_at ? `, ${day(r.reviewed_at)}` : ""}` : "";
  return [semester ? `${termLabel(semester)} · ${semester.courses.length} courses` : "No semester planned", approved].filter(Boolean).join(" · ");
}

function ReadyCards({ ready }: { ready: Row[] }) {
  return (
    <Stagger as="ul" from="up" step={5} className="mt-3 flex flex-col gap-2.5" aria-label="Ready to clear">
      {ready.map((row) => (
        <li key={row.student.id} className="flex items-center gap-3.5 rounded-[var(--radius-card)] bg-card px-4 py-3.5 text-ink">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-[13px] font-semibold text-ink">
            {initials(row.student.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {row.student.name} <span className="font-normal text-mute">{row.student.student_id}</span>
            </p>
            <p className="truncate text-[13px] text-mute">{details(row)}</p>
          </div>
          <ButtonLink size="sm" className="shrink-0" href={open(row)}>
            Review form
          </ButtonLink>
        </li>
      ))}
    </Stagger>
  );
}

// The panel's backdrop: a soft glow (white top right, a glint of gold bottom left) and thin arcs of
// light from the top-right corner, one in gold. Inline SVG and CSS in the panel's own colours, static.
const GLOW =
  "radial-gradient(120% 70% at 100% 0%, rgb(255 255 255 / 0.11), transparent 60%), radial-gradient(90% 55% at 0% 100%, rgb(245 179 53 / 0.10), transparent 65%)";

function PanelBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ background: GLOW }} />
      <svg viewBox="0 0 600 800" preserveAspectRatio="xMaxYMin slice" className="absolute inset-0 size-full" fill="none">
        {Array.from({ length: 11 }, (_, i) => (
          <circle key={i} cx="600" cy="0" r={90 + i * 62} stroke={i === 4 ? "rgb(245 179 53 / 0.28)" : "rgb(255 255 255 / 0.075)"} strokeWidth="1" />
        ))}
      </svg>
    </div>
  );
}

// Whose turn it is for each student, on the way to being cleared.
type Stage = "student" | "mentor" | "you" | "cleared";
const STAGES: { id: Stage; title: string; hint: string }[] = [
  { id: "student", title: "Student", hint: "Planning or changing" },
  { id: "mentor", title: "Peer mentor", hint: "Plan sent for approval" },
  { id: "you", title: "You", hint: "Form to review" },
  { id: "cleared", title: "Cleared", hint: "Free to register" },
];
const TURN: Record<Stage, number> = { you: 0, mentor: 1, student: 2, cleared: 3 }; // the roster's order

function stageOf(row: Row): Stage {
  const s = standing(row);
  if (s.group === "cleared") return "cleared";
  if (s.group === "ready") return "you";
  return s.mentor === "submitted" ? "mentor" : "student";
}

interface Advised {
  row: Row;
  advice: LoadAdvice | null;
}

// The cleared share as a thin ring that draws itself.
function Ring({ done, total }: { done: number; total: number }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const left = total ? C * (1 - done / total) : C;
  return (
    <div className="relative size-[96px] shrink-0" role="img" aria-label={`${done} of ${total} students cleared`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={R} fill="none" strokeWidth="7" className="stroke-on-panel/12" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={C}
          className="ring-draw stroke-gold"
          style={{ "--ring-from": C, "--ring-to": left, strokeDashoffset: left } as React.CSSProperties}
        />
      </svg>
      <p className="absolute inset-0 grid place-items-center font-display text-[1.5rem] font-semibold leading-none tabular-nums">
        {done}
        <span className="sr-only"> of {total}</span>
      </p>
    </div>
  );
}

// The four stages as a thin line with a node and a count each; yours is gold.
function Stepper({ list }: { list: Advised[] }) {
  return (
    <ol className="grid grid-cols-4" aria-label="Where your students are">
      {STAGES.map((stage, i) => {
        const n = list.filter((a) => stageOf(a.row) === stage.id).length;
        const yours = stage.id === "you";
        return (
          <li key={stage.id} className="min-w-0 pr-3">
            <div className="flex items-center" aria-hidden>
              <span className={`size-2.5 shrink-0 rounded-full ${yours ? "bg-gold" : n ? "bg-on-panel" : "border border-on-panel/40"}`} />
              {i < STAGES.length - 1 && <span className="h-px flex-1 bg-on-panel/20" />}
            </div>
            <p className={`mt-2.5 text-[13px] font-medium ${yours ? "text-gold" : "text-on-panel/85"}`}>{stage.title}</p>
            <p className="mt-1.5 font-display text-2xl font-semibold leading-none tabular-nums">{n}</p>
            <p className="mt-1.5 hidden text-[12px] leading-snug text-on-panel/50 xl:block">{stage.hint}</p>
          </li>
        );
      })}
    </ol>
  );
}

// Every student, those who need you first: name, where they are, CGPA.
function Roster({ list }: { list: Advised[] }) {
  if (list.length === 0) {
    return <p className="max-w-sm text-sm leading-relaxed text-on-panel/70">No students yet. They appear here once they choose you on their Profile.</p>;
  }
  const sorted = [...list].sort((a, b) => TURN[stageOf(a.row)] - TURN[stageOf(b.row)]);
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_3.5rem] gap-x-4 border-b border-on-panel/15 pb-2 text-[12px] text-on-panel/50">
        <span>Student</span>
        <span>Stage</span>
        <span className="text-right">CGPA</span>
      </div>
      <Stagger as="ul" from="up" step={6} className="divide-y divide-on-panel/10" aria-label="Your students">
        {sorted.slice(0, 7).map(({ row, advice }) => {
          const stage = STAGES.find((x) => x.id === stageOf(row))!;
          const yours = stage.id === "you";
          const concern = advice && (advice.warnings.length > 0 || (advice.standing !== "good" && advice.standing !== "none"));
          return (
            <li key={row.student.id}>
              <Link href={open(row)} className="group -mx-3 grid grid-cols-[1fr_auto_3.5rem] items-center gap-x-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-on-panel/[0.07]">
                <span className="flex min-w-0 items-center gap-3">
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-on-panel/12 text-[11px] font-semibold">
                    {initials(row.student.name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{row.student.name}</span>
                    <span className="block truncate text-[12px] text-on-panel/55">{row.student.student_id}</span>
                  </span>
                </span>
                <span className={`flex items-center gap-2 whitespace-nowrap text-[13px] ${yours ? "font-semibold text-gold" : "text-on-panel/75"}`}>
                  <span aria-hidden className={`size-1.5 rounded-full ${yours ? "bg-gold" : stage.id === "cleared" ? "bg-on-panel/55" : "bg-on-panel/30"}`} />
                  {stage.title}
                </span>
                <span className="flex items-center justify-end gap-1.5 text-sm tabular-nums">
                  {concern && <span aria-label="Needs a look" title="GPA or course load needs a look" className="size-1.5 rounded-full bg-gold" />}
                  {advice?.cgpa != null ? formatGpa(advice.cgpa) : "—"}
                </span>
              </Link>
            </li>
          );
        })}
      </Stagger>
      {sorted.length > 7 && <p className="mt-2.5 text-[13px] text-on-panel/60">and {sorted.length - 7} more on your dashboard</p>}
    </div>
  );
}

function RichPanel({ list }: { list: Advised[] }) {
  const rows = list.map((a) => a.row);
  const n = (s: Stage) => rows.filter((r) => stageOf(r) === s).length;
  const ready = rows.filter((r) => stageOf(r) === "you");
  const elsewhere = [n("mentor") && `${n("mentor")} with their mentor`, n("student") && `${n("student")} still working on their plan`].filter(Boolean).join(", ");
  return (
    <div className="flex flex-1 flex-col gap-7">
      <div className="flex items-center gap-5">
        <Ring done={n("cleared")} total={rows.length} />
        <div>
          <p className="text-[13px] font-medium text-on-panel/60">Cleared to register · {n("cleared")} of {rows.length}</p>
          <p className="mt-1 font-display text-xl font-semibold leading-tight tracking-[-0.01em]">
            {ready.length ? `${plural(ready.length, "form is", "forms are")} waiting for you` : rows.length && n("cleared") === rows.length ? "Everyone is cleared" : "Nothing is waiting for you"}
          </p>
          {elsewhere && <p className="mt-1 text-sm text-on-panel/65">{elsewhere}.</p>}
        </div>
      </div>
      <Stepper list={list} />
      <Roster list={list} />
      {ready.length > 0 && <ReadyCards ready={ready.slice(0, 2)} />}
    </div>
  );
}

// Where the course-load rules change (catalog p. 104 and p. 108, A74), on a CGPA scale from 0 to 4.
const BANDS: { from: number; to: number; label: string; tone: string }[] = [
  { from: 0, to: 2, label: "Under 2.00: reduced load", tone: "bg-danger-soft text-danger" },
  { from: 2, to: 2.5, label: "5 courses", tone: "bg-tint text-mute" },
  { from: 2.5, to: 3, label: "6 · 19 cr", tone: "bg-ok-soft/60 text-ok" },
  { from: 3, to: 4, label: "6 · 20 cr", tone: "bg-ok-soft text-ok" },
];

function GpaScale({ list }: { list: Advised[] }) {
  const placed = list.filter((a): a is { row: Row; advice: LoadAdvice } => a.advice?.cgpa != null).sort((a, b) => a.advice.cgpa! - b.advice.cgpa!);
  const without = list.filter((a) => a.advice?.cgpa == null);
  return (
    <div className="card p-6">
      <h3 className="font-display text-lg font-semibold tracking-[-0.01em]">Your students by CGPA</h3>
      <p className="mt-1 text-sm text-mute">Courses and credits allowed in a regular semester at each level (catalog pp. 104 and 108).</p>
      <div className="relative mt-6" style={{ paddingTop: `${Math.min(placed.length, 3) * 30 + 6}px` }}>
        {placed.map(({ row, advice }, i) => (
          <Link
            key={row.student.id}
            href={open(row)}
            title={`${row.student.name} · CGPA ${formatGpa(advice.cgpa)} · ${STANDING_LABEL[advice.standing]}`}
            className="gpa-dot absolute z-10 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${(advice.cgpa! / 4) * 100}%`, top: `${(i % 3) * 30}px`, bottom: 36, animationDelay: `${0.25 + i * 0.08}s` }}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-[10px] font-semibold text-paper ring-2 ring-card transition-transform duration-200 ease-out hover:scale-110 motion-reduce:transition-none">
              {initials(row.student.name)}
            </span>
            <span aria-hidden className="w-px flex-1 bg-ink/30" />
          </Link>
        ))}
        <div className="flex h-9 overflow-hidden rounded-lg">
          {BANDS.map((b) => (
            <div key={b.label} className={`flex items-center justify-center overflow-hidden whitespace-nowrap px-1 text-[11px] font-medium ${b.tone}`} style={{ width: `${((b.to - b.from) / 4) * 100}%` }}>
              {b.label}
            </div>
          ))}
        </div>
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] tabular-nums text-mute" aria-hidden>
        {[0, 2, 2.5, 3, 4].map((t) => (
          <span key={t} className={`absolute ${t === 0 ? "" : t === 4 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${(t / 4) * 100}%` }}>
            {t.toFixed(2)}
          </span>
        ))}
      </div>
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
        {placed.map(({ row, advice }) => (
          <li key={row.student.id} className="flex items-baseline gap-1.5">
            <span className="font-semibold">{first(row.student.name)}</span>
            <span className="tabular-nums text-mute">{formatGpa(advice.cgpa)}</span>
          </li>
        ))}
        {without.map(({ row }) => (
          <li key={row.student.id} className="text-mute">
            {first(row.student.name)}: no grades yet
          </li>
        ))}
      </ul>
    </div>
  );
}

function LookOut({ list }: { list: Advised[] }) {
  const flagged = list.filter((a): a is { row: Row; advice: LoadAdvice } => !!a.advice && ((a.advice.standing !== "good" && a.advice.standing !== "none") || a.advice.warnings.length > 0));
  return (
    <div className="card p-6">
      <h3 className="font-display text-lg font-semibold tracking-[-0.01em]">To look out for</h3>
      {flagged.length === 0 ? (
        <p className="mt-2 text-sm text-mute">No GPA or course-load concerns among your students.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {flagged.slice(0, 4).map(({ row, advice }) => {
            const troubled = advice.standing !== "good" && advice.standing !== "none";
            return (
              <li key={row.student.id}>
                <Link href={open(row)} className="group block py-3">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    <span className="underline-offset-4 group-hover:underline">{row.student.name}</span>
                    <span className="font-normal tabular-nums text-mute">CGPA {formatGpa(advice.cgpa)}</span>
                    {troubled && <span className="rounded-md border border-warn-line bg-warn-soft px-1.5 py-px text-[12px] font-medium text-warn">{STANDING_LABEL[advice.standing]}</span>}
                  </p>
                  <p className="mt-1 text-[13px] leading-snug text-mute">{advice.warnings[0] ?? advice.notes[0]}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Meetings({ rows }: { rows: Row[] }) {
  const called = rows.filter((r) => r.student.meeting);
  return (
    <div className="card p-6">
      <h3 className="font-display text-lg font-semibold tracking-[-0.01em]">Meetings you called</h3>
      {called.length === 0 ? (
        <p className="mt-2 text-sm text-mute">None. Denying a form calls a meeting with the student.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {called.slice(0, 4).map((row) => {
            const m = row.student.meeting!;
            return (
              <li key={row.student.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <span>
                  <span className="font-semibold">{row.student.name}</span>
                  <span className="text-mute"> · {meetingWhen(m.starts_at)} · {m.place}</span>
                </span>
                <span className={`text-[13px] ${m.status === "confirmed" ? "text-ok" : "text-mute"}`}>{m.status === "confirmed" ? "Confirmed" : "Not confirmed yet"}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Overview({ rows, list }: { rows: Row[]; list: Advised[] }) {
  return (
    <section className="mx-auto max-w-[1500px] px-5 pt-10 md:px-10 md:pt-14" aria-label="Your students at a glance">
      <Enter inView>
        <h2 className="font-display text-2xl font-semibold tracking-[-0.015em]">Students at a glance</h2>
        <p className="mt-1 text-sm text-mute">GPA, course load and meetings across the students who chose you.</p>
      </Enter>
      <Enter inView step={1} className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <GpaScale list={list} />
          <Meetings rows={rows} />
        </div>
        <LookOut list={list} />
      </Enter>
    </section>
  );
}

export default function AdvisorHome() {
  const { token, user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalogs, setCatalogs] = useState<Catalogs>(new Map());

  useEffect(() => {
    if (!token) return;
    let live = true;
    loadRows(token)
      .then((r) => live && setRows(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  // Course lists per catalog edition, for the GPA and course-load notes.
  useEffect(() => {
    if (!rows) return;
    let live = true;
    const years = [...new Set(rows.map((r) => r.plan?.catalog_year).filter((y): y is string => !!y))];
    Promise.all(years.map(async (y) => [y, new Map((await getCourses(y)).map((c) => [c.code, c]))] as const))
      .then((entries) => live && setCatalogs(new Map(entries)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [rows]);

  // Each student with the GPA and course-load advice of their catalog edition (A74), once the lists are in.
  const list: Advised[] = (rows ?? []).map((row) => {
    const catalog = row.plan && catalogs.get(row.plan.catalog_year ?? "");
    return { row, advice: row.plan && catalog ? loadAdvice(row.plan, catalog, standing(row).semester, row.check?.earned_credits ?? null) : null };
  });
  const ready = (rows ?? []).filter((r) => standing(r).group === "ready");
  const total = rows?.length ?? 0;

  const summary =
    rows === null
      ? "Loading your students…"
      : ready.length
        ? `${ready.length} ${ready.length === 1 ? "student is" : "students are"} ready for you to clear.`
        : "Nobody is waiting for your clearance right now.";

  return (
    <main>
      <HomeHero
        headline={greeting(user?.name ?? "")}
        text={`${summary} Review a student's pre-registration form once their peer mentor has approved the plan.`}
        actions={
          <>
            <ButtonLink href="/advising">
              Open your dashboard
            </ButtonLink>
            <ButtonLink variant="outline" href="/profile">
              Profile
            </ButtonLink>
          </>
        }
        aside={
          <aside className={`${PANEL} relative isolate overflow-hidden`} aria-label="Students to clear">
            <PanelBackdrop />
            {rows ? <RichPanel list={list} /> : <p className="text-sm text-on-panel/70">Loading your students…</p>}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-on-panel/15 pt-5">
              <p className="text-[13px] text-on-panel/60">{error ?? (rows ? `${plural(total, "student", "students")} chose you as their advisor.` : "")}</p>
              <Link href="/advising" className={LINK}>
                All your students
              </Link>
            </div>
          </aside>
        }
      />
      {rows && rows.length > 0 && <Overview rows={rows} list={list} />}
      <Roles advisor />
    </main>
  );
}
