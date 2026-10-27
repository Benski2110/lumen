import { useState } from "react";

import type { Course, Issue, Plan } from "@/lib/audit";
import TranscriptImport from "./TranscriptImport";
import { earnsCredit, needsRetake, retakeNote } from "@/lib/grades";
import { EclipseButton } from "@/components/ui/EclipseButton";

// AUI grades, highest first (services/audit requirements.GRADE_SCALE plus pass/fail).
const GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "P", "TR", "NRP", "W", "WF", "WP"];
// Not passed: the course is still needed. W (withdrawal) is not a fail, just not taken.

// Badge colour by letter: A green, B blue, C amber, D/F/NRP red, P green, W neutral.
const gradeClass = (g: string) => (g ? `grade grade-${g[0].toLowerCase()}` : "grade");

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
  issues: Issue[];
  onChange: (completed: NonNullable<Plan["completed"]>) => void;
  onImport: (plan: Plan, message: string) => void;
  allowSummer: boolean; // for the plan an import can build
}

export default function CompletedColumn({ plan, catalog, issues, onChange, onImport, allowSummer }: Props) {
  const completed = plan.completed ?? [];
  // Courses with a known semester are shown in that semester's card below; the rest are listed here.
  const listed = completed.filter((c) => !c.term);
  const inSemesters = completed.length - listed.length;
  const [code, setCode] = useState("");
  const [grade, setGrade] = useState("");
  const [error, setError] = useState<string | null>(null);

  const credits = completed
    .filter((c) => earnsCredit(c.grade))
    .reduce((sum, c) => sum + (catalog.get(c.course)?.credits ?? 0), 0);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const course = code.replace(/\s+/g, "").toUpperCase();
    if (!catalog.has(course)) return setError(course ? `${course} is not in the catalog` : "Pick a course");
    if (!grade) return setError("Pick a grade");
    // A retake replaces the earlier attempt's grade.
    onChange([...completed.filter((c) => c.course !== course), { course, grade }]);
    setCode("");
    setGrade("");
    setError(null);
  };

  const setGradeOf = (course: string, g: string) =>
    onChange(completed.map((c) => (c.course === course ? { ...c, grade: g } : c)));

  return (
    <article className="card flex flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-line bg-panel px-4 py-3 text-on-panel">
        <h3 className="text-sm font-bold">Completed</h3>
        <span className="text-xs tabular-nums text-on-panel/60">{credits} SCH</span>
      </header>

      {listed.length === 0 ? (
        <p className="px-4 py-6 text-sm text-mute">
          {inSemesters > 0
            ? `${inSemesters} courses are shown in the semesters they were taken, below. Courses without a known semester appear here.`
            : "Courses already taken, with their grades. They count toward requirements and are never moved."}
        </p>
      ) : (
        <ul className="flex flex-col">
          {listed.map((c) => {
            const failed = needsRetake(c.grade);
            const own = issues.filter((i) => i.course === c.course && !i.term);
            return (
              <li
                key={c.course}
                data-flip-id={`done:${c.course}`}
                className="group flex items-start justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="text-[11px] tracking-wide text-mute">{c.course}</div>
                  <div className="text-sm">{catalog.get(c.course)?.title ?? "Unknown course"}</div>
                  {failed && (
                    <p className="mt-1 text-[11px] font-semibold text-danger">
                      {retakeNote(c.grade)}
                    </p>
                  )}
                  {own.map((i, n) => (
                    <p key={n} className="mt-1 text-[11px] font-semibold text-danger">
                      {i.message}
                    </p>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <select
                    aria-label={`Grade for ${c.course}`}
                    className={`${gradeClass(c.grade)} cursor-pointer appearance-none`}
                    value={c.grade}
                    onChange={(e) => setGradeOf(c.course, e.target.value)}
                  >
                    {GRADES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove ${c.course} from completed`}
                    className="invisible text-xs text-mute hover:text-danger group-hover:visible group-focus-within:visible"
                    onClick={() => onChange(completed.filter((x) => x.course !== c.course))}
                  >
                    ✕
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={add} className="mt-auto border-t border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <input
            list="lumen-courses"
            aria-label="Completed course"
            placeholder="Add a completed course…"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm placeholder:text-mute focus:outline-none"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
          />
          <select
            aria-label="Grade"
            className="field px-1.5 py-1 text-xs"
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              setError(null);
            }}
          >
            <option value="">Grade</option>
            {GRADES.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <EclipseButton variant="outline" size="xs" type="submit">
            Add
          </EclipseButton>
        </div>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </form>
      <div className="border-t border-line px-4 pb-3 pt-1">
        <TranscriptImport plan={plan} catalog={catalog} onImport={onImport} allowSummer={allowSummer} />
      </div>
    </article>
  );
}
