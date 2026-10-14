"use client";

// Home's hero panel: semester cards as the planner draws them, frozen on a real check. Object
// Oriented Programming is planned in the same semester as its prerequisite, Data Structures; the
// message is the audit service's own wording for this plan (2023-2025 catalog). "Move to Fall
// 2027" glides the course into the next semester the way the planner does (GSAP Flip) and the
// problem clears; nothing moves until it is clicked (user's pick of three treatments, 2026-10-14).

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/lib/motion";

gsap.registerPlugin(Flip, useGSAP);

type Course = { code: string; title: string; area: string; credits: number };

const OOP: Course = { code: "CSC2306", title: "Object Oriented Programming", area: "CS", credits: 3 };
const ERROR = "CSC2306 requires CSC2302.";

const SPRING: Course[] = [
  { code: "CSC2302", title: "Data Structures", area: "CS", credits: 3 },
  OOP,
  { code: "MTH2301", title: "Calculus II: Multivariable Calculus", area: "MSE", credits: 3 },
  { code: "PHY1401", title: "Physics I", area: "MSE", credits: 4 },
  { code: "COM1301", title: "Public Speaking", area: "GE", credits: 3 },
];
const FALL_NEXT: Course[] = [
  { code: "MTH2320", title: "Linear and Matrix Algebra", area: "MSE", credits: 3 },
  { code: "PHY1402", title: "Physics II", area: "MSE", credits: 4 },
  { code: "FYE1102", title: "First Year Experience II", area: "GE", credits: 1 },
];

const credits = (cs: Course[]) => cs.reduce((n, c) => n + c.credits, 0);

function Meter({ value }: { value: number }) {
  return (
    <div className="relative mt-2.5 h-1 bg-line">
      <div className="h-full bg-ink transition-[width] duration-500" style={{ width: `${(value / 19) * 100}%` }} />
      <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(12 / 19) * 100}%` }} />
      <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(17 / 19) * 100}%` }} />
    </div>
  );
}

// Compact rows put the code and title on one line (the next semester only needs to show what is there).
function Row({ c, error, compact, children }: { c: Course; error?: boolean; compact?: boolean; children?: React.ReactNode }) {
  return (
    <li
      data-sample-flip={c.code}
      className={`relative flex items-start gap-3 border-b border-line px-3.5 py-2 last:border-b-0 ${error ? "bg-danger-soft/60" : ""}`}
    >
      <span className="mt-0.5 w-10 shrink-0 rounded-[5px] border border-ink/25 px-1 py-0.5 text-center text-[9px] font-bold tracking-[0.08em]">
        {c.area}
      </span>
      <div className={`min-w-0 flex-1 ${compact ? "flex items-baseline gap-2" : ""}`}>
        <div className={`text-[11px] tracking-wide ${error ? "font-semibold text-danger" : "text-mute"}`}>{c.code}</div>
        <div className={`text-[13px] ${compact ? "truncate" : ""}`}>{c.title}</div>
        {error && <p className="mt-1 text-[11px] font-semibold text-danger">{ERROR}</p>}
        {children}
      </div>
      <span className="shrink-0 text-xs tabular-nums text-mute">{c.credits} SCH</span>
    </li>
  );
}

function Card({
  label,
  courses,
  errorCode,
  compact,
  rowExtra,
}: {
  label: string;
  courses: Course[];
  errorCode?: string;
  compact?: boolean;
  rowExtra?: (c: Course) => React.ReactNode;
}) {
  return (
    <div className="card text-ink">
      <header className="rounded-t-[13px] border-b border-line bg-paper px-3.5 pb-2 pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-display text-[15px] font-bold tracking-tight">{label}</p>
          <span className="text-xs tabular-nums text-mute">{credits(courses)} SCH</span>
        </div>
        <Meter value={credits(courses)} />
      </header>
      <ul>
        {courses.map((c) => (
          <Row key={c.code} c={c} error={c.code === errorCode} compact={compact}>
            {rowExtra?.(c)}
          </Row>
        ))}
      </ul>
    </div>
  );
}

function FixIt() {
  const [moved, setMoved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const flip = useRef<Flip.FlipState | null>(null);
  const clicked = useRef(false);
  const moveBtn = useRef<HTMLButtonElement>(null);
  const undoBtn = useRef<HTMLButtonElement>(null);

  // The button pressed disappears; keep keyboard focus on its counterpart.
  useEffect(() => {
    if (clicked.current) (moved ? undoBtn : moveBtn).current?.focus({ preventScroll: true });
  }, [moved]);

  const toggle = () => {
    clicked.current = true;
    if (!prefersReducedMotion()) flip.current = Flip.getState(root.current!.querySelectorAll("[data-sample-flip]"));
    setMoved((m) => !m);
  };
  useLayoutEffect(() => {
    const state = flip.current;
    if (!state) return;
    flip.current = null;
    Flip.from(state, { targets: root.current!.querySelectorAll("[data-sample-flip]"), duration: 0.6, ease: "power3.inOut" });
  }, [moved]);

  const spring = moved ? SPRING.filter((c) => c.code !== OOP.code) : SPRING;
  const fall = moved ? [...FALL_NEXT, OOP] : FALL_NEXT;

  return (
    <div ref={root} className="w-full max-w-lg">
      {/* Framed as a demo (user, 2026-10-14): a labelled invitation, then the cards on a tray. */}
      <p className="mb-3 flex items-center gap-2.5 text-[15px] font-semibold">
        <span className="rounded-full bg-gold px-2.5 py-0.5 text-[12px] font-bold text-on-gold">Demo</span>
        Try it: fix this example plan
      </p>
      <div className="rounded-[22px] border border-on-panel/15 bg-on-panel/[0.06] p-2.5">
      <div className="mb-2.5 flex items-center justify-between gap-3 px-1.5 pt-0.5">
        <p className="text-[13px] text-on-panel/70">Checked against the 2023-2025 catalog</p>
        <div className="flex shrink-0 items-center gap-3">
          {moved && (
            <button ref={undoBtn} type="button" className="text-[13px] font-semibold text-on-panel underline decoration-on-panel/40 underline-offset-4" onClick={toggle}>
              Undo
            </button>
          )}
          <span
            className={`rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors duration-300 ${
              moved ? "border-ok-line bg-ok-soft text-ok" : "border-danger-line bg-danger-soft text-danger"
            }`}
            aria-live="polite"
          >
            {moved ? "No problems" : "1 problem"}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Card
          label="Spring 2027"
          courses={spring}
          errorCode={moved ? undefined : OOP.code}
          rowExtra={(c) =>
            c.code === OOP.code && !moved ? (
              <button ref={moveBtn} type="button" className="btn mt-2 px-3 py-1 text-[13px]" onClick={toggle}>
                Move to Fall 2027
              </button>
            ) : null
          }
        />
        <Card label="Fall 2027" courses={fall} compact />
      </div>
      </div>
    </div>
  );
}

export default function SemesterSample() {
  return <FixIt />;
}
