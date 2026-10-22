"use client";

// The next semester's alternate courses (up to two), for the pre-registration form the advisor
// approves (A63): what the student would take if a course is closed or clashes. Each is checked
// for prerequisites as if it were planned in that semester.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { validatePlan, type Course, type Plan, type PlannedTerm } from "@/lib/audit";
import { termKey, termLabel } from "@/lib/plan";

const MAX = 2;

interface Props {
  plan: Plan; // with its catalog edition, as the planner checks it
  semester: PlannedTerm;
  catalog: Map<string, Course>;
  alternates: string[];
  onChange: (codes: string[]) => void;
}

// Whether the alternate could be taken in the semester: no prerequisite or corequisite error on it.
function useFits(plan: Plan, semester: PlannedTerm, code: string) {
  const trial: Plan = {
    ...plan,
    terms: plan.terms.map((t) => (termKey(t) === termKey(semester) ? { ...t, courses: [...t.courses, code] } : t)),
  };
  return useQuery({
    queryKey: ["alternate-fits", trial],
    queryFn: () => validatePlan(trial),
    select: (r) => r.issues.filter((i) => i.course === code && i.severity === "error").map((i) => i.message),
  });
}

function Alternate({ code, title, plan, semester, onRemove }: { code: string; title?: string; plan: Plan; semester: PlannedTerm; onRemove: () => void }) {
  const fits = useFits(plan, semester, code);
  return (
    <li className="flex items-start justify-between gap-3 py-1.5">
      <span className="min-w-0 text-sm">
        <span className="text-[11px] tracking-wide text-mute">{code}</span>
        <span className="block truncate">{title ?? code}</span>
        {fits.data && fits.data.length > 0 && <span className="block text-xs text-danger">{fits.data[0]}</span>}
      </span>
      <button type="button" aria-label={`Remove alternate ${code}`} className="shrink-0 text-mute hover:text-ink" onClick={onRemove}>
        ×
      </button>
    </li>
  );
}

export default function AlternatesBox({ plan, semester, catalog, alternates, onChange }: Props) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const planned = new Set(plan.terms.flatMap((t) => t.courses));

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const code = draft.replace(/\s+/g, "").toUpperCase();
    if (!catalog.has(code)) return setError(code ? `${code} is not in the catalog` : "Pick a course");
    if (planned.has(code)) return setError(`${code} is already in the plan`);
    if (alternates.includes(code)) return setError(`${code} is already an alternate`);
    onChange([...alternates, code]);
    setDraft("");
    setError(null);
  };

  return (
    <section className="border-t border-line bg-paper px-4 py-3" aria-label={`Alternate courses, ${termLabel(semester)}`}>
      <p className="text-[12px] font-medium text-mute">
        Alternates for registration <span className="font-normal">· if a course is closed or clashes</span>
      </p>
      {alternates.length > 0 && (
        <ul className="mt-1">
          {alternates.map((c) => (
            <Alternate
              key={c}
              code={c}
              title={catalog.get(c)?.title}
              plan={plan}
              semester={semester}
              onRemove={() => onChange(alternates.filter((a) => a !== c))}
            />
          ))}
        </ul>
      )}
      {alternates.length < MAX && (
        <form onSubmit={add} className="mt-1.5">
          <input
            list="lumen-courses"
            aria-label={`Add an alternate course for ${termLabel(semester)}`}
            placeholder="Add an alternate…"
            className="w-full border-0 bg-transparent p-0 text-sm placeholder:text-mute focus:outline-none"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
          />
          {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        </form>
      )}
    </section>
  );
}
