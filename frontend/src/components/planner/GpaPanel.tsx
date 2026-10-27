"use client";

// GPA calculator: expected grades for an upcoming semester give its GPA and the new cumulative
// GPA, and a target CGPA gives the semester GPA needed. Scratch paper: nothing is saved (A62).

import { useState } from "react";

import type { Course, Plan } from "@/lib/audit";
import { cumulative, EXPECTED_GRADES, formatGpa, gpaOf, neededGpa, projected, tally } from "@/lib/gpa";
import { termKey, termLabel } from "@/lib/plan";
import { EclipseButton } from "@/components/ui/EclipseButton";

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
}

const field = "field w-full";

export default function GpaPanel({ plan, catalog }: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [expected, setExpected] = useState<Record<string, string>>({});
  const [target, setTarget] = useState("");

  const now = cumulative(plan, catalog);
  const semester = plan.terms.find((t) => termKey(t) === chosen) ?? plan.terms.find((t) => t.courses.length) ?? plan.terms[0];
  if (!semester)
    return <p className="p-5 text-sm text-mute">Add a semester to work out the GPA it would give you.</p>;

  // Only courses the GPA counts can take a grade (not FAS 0210, which is non-degree credit).
  const graded = semester.courses.filter((c) => (catalog.get(c)?.credits ?? 0) > 0 && catalog.get(c)?.degree_credit !== false);
  const here = Object.fromEntries(graded.filter((c) => expected[c]).map((c) => [c, expected[c]]));
  const semesterGpa = gpaOf(tally(Object.entries(here).map(([course, grade]) => ({ course, grade })), catalog));
  const after = gpaOf(projected(plan, catalog, expected));
  const elsewhere = Object.keys(expected).filter((c) => !graded.includes(c)).length;

  // The CGPA to reach after this semester: what the semester's courses must average.
  const credits = graded.reduce((n, c) => n + (catalog.get(c)?.credits ?? 0), 0);
  const others = Object.fromEntries(Object.entries(expected).filter(([c]) => !graded.includes(c)));
  const base = projected(plan, catalog, others, graded);
  const goal = Number(target);
  const needed = target && goal > 0 && goal <= 4 ? neededGpa(base, credits, goal) : null;

  return (
    <section className="overflow-y-auto p-5" data-lenis-prevent aria-label="GPA calculator">
      <p className="text-sm text-mute">
        {gpaOf(now) === null
          ? "No graded courses yet."
          : `Your CGPA is ${formatGpa(gpaOf(now))} over ${now.credits} graded credits.`}{" "}
        Pick the grades you expect to see where they would take you. Nothing here is saved.
      </p>

      <select
        aria-label="Semester for the GPA calculator"
        className={`${field} mt-4`}
        value={termKey(semester)}
        onChange={(e) => setChosen(e.target.value)}
      >
        {plan.terms.map((t) => (
          <option key={termKey(t)} value={termKey(t)}>
            {termLabel(t)}
          </option>
        ))}
      </select>

      {graded.length === 0 ? (
        <p className="mt-4 text-sm text-mute">No graded courses planned in {termLabel(semester)} yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col" aria-label={`Expected grades, ${termLabel(semester)}`}>
          {graded.map((c) => (
            <li key={c} className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-t-0">
              <span className="min-w-0 text-sm">
                <span className="font-medium">{c}</span>
                <span className="text-mute"> · {catalog.get(c)?.credits} SCH</span>
                <span className="block truncate text-[13px] text-mute">{catalog.get(c)?.title}</span>
              </span>
              <select
                aria-label={`Expected grade in ${c}`}
                className="field w-20 shrink-0"
                value={expected[c] ?? ""}
                onChange={(e) =>
                  setExpected((all) => {
                    const next = { ...all };
                    if (e.target.value) next[c] = e.target.value;
                    else delete next[c];
                    return next;
                  })
                }
              >
                <option value="">—</option>
                {EXPECTED_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
        <div>
          <dt className="text-[13px] text-mute">{termLabel(semester)} GPA</dt>
          <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums">{formatGpa(semesterGpa)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-mute">New CGPA</dt>
          <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums">{formatGpa(after)}</dd>
        </div>
      </dl>
      {elsewhere > 0 && (
        <p className="mt-2 text-[13px] text-mute">
          The new CGPA includes {elsewhere} expected {elsewhere === 1 ? "grade" : "grades"} from other semesters.
        </p>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-[13px] text-mute">CGPA you want after {termLabel(semester)}</span>
          <input
            className={field}
            inputMode="decimal"
            placeholder="e.g. 3.00"
            value={target}
            onChange={(e) => setTarget(e.target.value.replace(",", "."))}
          />
        </label>
        {needed !== null && (
          <p className="mt-2 text-sm" role="status">
            {needed > 4
              ? `Out of reach this semester: it would take a ${formatGpa(needed)} semester GPA.`
              : needed <= 0
                ? "You'll stay above it whatever your grades this semester."
                : `You need a semester GPA of ${formatGpa(Math.ceil(needed * 100) / 100)} over its ${credits} graded credits.`}
          </p>
        )}
      </div>

      {Object.keys(expected).length > 0 && (
        <EclipseButton variant="outline" size="sm" className="mt-5" onClick={() => setExpected({})}>
          Clear expected grades
        </EclipseButton>
      )}
    </section>
  );
}
