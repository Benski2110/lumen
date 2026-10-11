import { useState } from "react";

import type { Course, Issue, Plan } from "@/lib/audit";

// AUI grades, highest first (services/audit requirements.GRADE_SCALE plus pass/fail).
const GRADES = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "P", "NRP"];
const FAILED = new Set(["F", "NRP"]);

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
  issues: Issue[];
  onChange: (completed: NonNullable<Plan["completed"]>) => void;
}

const field = "rounded-md border border-border bg-background px-1.5 py-1 text-xs";

export default function CompletedColumn({ plan, catalog, issues, onChange }: Props) {
  const completed = plan.completed ?? [];
  const [code, setCode] = useState("");
  const [grade, setGrade] = useState("");
  const [error, setError] = useState<string | null>(null);

  const credits = completed
    .filter((c) => !FAILED.has(c.grade))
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
    onChange(completed.map((c) => (c.course === course ? { course, grade: g } : c)));

  return (
    <div className="flex flex-col rounded-lg border border-border bg-background">
      <div className="flex items-baseline justify-between border-b border-border px-3 py-2">
        <h2 className="text-sm font-semibold">Completed</h2>
        <span className="text-xs tabular-nums text-muted">{credits} SCH</span>
      </div>

      {completed.length === 0 ? (
        <p className="p-3 text-xs text-muted">
          Courses the student has already taken, with their grades. They count toward
          requirements and are never moved.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5 p-2">
          {completed.map((c) => {
            const course = catalog.get(c.course);
            const failed = FAILED.has(c.grade);
            const own = issues.filter((i) => i.course === c.course && !i.term);
            return (
              <li
                key={c.course}
                className={`group relative rounded-md border py-1.5 pl-2 pr-6 ${
                  failed || own.length ? "border-danger bg-danger-soft" : "border-border bg-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold">{c.course}</span>
                  <select
                    aria-label={`Grade for ${c.course}`}
                    className="rounded border border-border bg-surface px-1 text-[11px]"
                    value={c.grade}
                    onChange={(e) => setGradeOf(c.course, e.target.value)}
                  >
                    {GRADES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <p className="truncate text-xs text-muted">{course?.title ?? "Unknown course"}</p>
                {failed && (
                  <p className="mt-1 text-[11px] text-danger">Not passed: plan a retake.</p>
                )}
                {own.map((i, n) => (
                  <p key={n} className="mt-1 text-[11px] text-danger">
                    {i.message}
                  </p>
                ))}
                <button
                  type="button"
                  aria-label={`Remove ${c.course} from completed`}
                  className="absolute right-1 top-1 hidden rounded px-1 text-xs text-muted hover:text-danger group-hover:block group-focus-within:block"
                  onClick={() => onChange(completed.filter((x) => x.course !== c.course))}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={add} className="mt-auto border-t border-border p-2">
        <div className="flex gap-1.5">
          <input
            list="lumen-courses"
            aria-label="Completed course"
            placeholder="Course"
            className={`${field} min-w-0 flex-1 font-mono`}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
          />
          <select
            aria-label="Grade"
            className={field}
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
          <button
            type="submit"
            className="rounded-md border border-border bg-surface px-2 text-xs font-medium hover:border-accent hover:text-accent"
          >
            Add
          </button>
        </div>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </form>
    </div>
  );
}
