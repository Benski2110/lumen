// The student's GPA and what it allows in the semester under review (A74): CGPA, the latest fall or
// spring semester's GPA, the standing, the load the catalog allows and what to look out for.
// Advice for the advisor: it never blocks an answer.

import type { Course, Plan, PlannedTerm } from "@/lib/audit";
import { formatGpa } from "@/lib/gpa";
import { termLabel } from "@/lib/plan";
import { loadAdvice, STANDING_LABEL } from "@/lib/standing";

interface Props {
  plan: Plan;
  catalog: ReadonlyMap<string, Course>;
  semester: PlannedTerm | null;
  earned: number | null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function StandingCard({ plan, catalog, semester, earned }: Props) {
  if (catalog.size === 0) return null; // the course list is still loading
  const { cgpa, last, standing, limit, planned, warnings, notes } = loadAdvice(plan, catalog, semester, earned);
  const troubled = standing !== "good" && standing !== "none";
  return (
    <section aria-label="GPA and course load" className="card mb-5 p-5">
      <dl className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <dt className="text-[13px] text-mute">CGPA</dt>
          <dd className="mt-0.5 font-display text-3xl font-semibold leading-none tabular-nums">{formatGpa(cgpa)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-mute">{last ? `${termLabel(last.semester)} GPA` : "Last semester GPA"}</dt>
          <dd className="mt-0.5 font-display text-xl font-semibold leading-none tabular-nums">{formatGpa(last?.gpa ?? null)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-mute">Standing</dt>
          <dd className={`mt-0.5 text-sm font-semibold ${troubled ? "text-warn" : ""}`}>{STANDING_LABEL[standing]}</dd>
        </div>
      </dl>
      {semester && (
        <p className="mt-4 text-sm">
          {limit ? (
            <>
              <span className="font-semibold">
                {termLabel(semester)}: up to {plural(limit.courses, "course")}
                {limit.credits ? `, ${limit.credits} credits` : ""}.
              </span>{" "}
              <span className="text-mute">
                Catalog p. {limit.page}: {limit.reason}.
              </span>
            </>
          ) : (
            <span className="font-semibold">{termLabel(semester)}: the catalog gives no load for this CGPA.</span>
          )}
          {planned && (
            <span className="text-mute">
              {" "}
              Planned: {plural(planned.courses, "course")}, {planned.credits} credits.
            </span>
          )}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="mt-3 space-y-1.5 rounded-[var(--radius-ctl)] border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn" aria-label="To look out for">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {notes.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-mute">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
