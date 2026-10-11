import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { whatIf, type Course, type Plan, type PlanChange, type WhatIfChange } from "@/lib/audit";
import { applyChanges, termKey, termLabel } from "@/lib/plan";

type Kind = WhatIfChange["type"];

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "switch_specialization", label: "Switch specialization" },
  { kind: "fail_course", label: "Fail a course" },
  { kind: "drop_course", label: "Drop a course" },
  { kind: "add_course", label: "Add a course" },
];

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
  specializations: { code: string; title: string }[];
  allowSummer: boolean;
  onApply: (plan: Plan) => void;
}

const field = "w-full rounded-md border border-border bg-background px-2 py-1 text-sm";
const button =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-background disabled:opacity-50";

export default function WhatIfPanel({ plan, catalog, specializations, allowSummer, onApply }: Props) {
  const [changes, setChanges] = useState<WhatIfChange[]>([]);
  const [kind, setKind] = useState<Kind>("switch_specialization");
  const [value, setValue] = useState("");
  const [term, setTerm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: (input: { plan: Plan; changes: WhatIfChange[] }) =>
      whatIf(input.plan, input.changes, { allow_summer: allowSummer }),
  });
  // The result belongs to the plan it was run on; editing the plan makes it stale.
  const stale = run.data && run.variables?.plan !== plan;

  const planned = plan.terms.flatMap((t) => t.courses);
  const specName = (code: string) => specializations.find((s) => s.code === code)?.title ?? code;

  const addChange = (e: React.FormEvent) => {
    e.preventDefault();
    const code = value.replace(/\s+/g, "").toUpperCase();
    let change: WhatIfChange;
    if (kind === "switch_specialization") {
      if (!value) return setError("Pick a specialization.");
      change = { type: kind, specialization: value };
    } else if (!catalog.has(code)) {
      return setError(code ? `${code} is not in the catalog.` : "Pick a course.");
    } else if (kind === "add_course") {
      const t = plan.terms.find((t) => termKey(t) === term);
      change = { type: kind, course: code, term: t ? { term: t.term, year: t.year } : null };
    } else {
      change = { type: kind, course: code };
    }
    setChanges((cs) => [...cs, change]);
    setValue("");
    setError(null);
  };

  const result = run.data;
  const scenario = result?.scenario;
  // Additions the mentor asked for; everything else the solver added only finishes the
  // degree, and Apply leaves those for the mentor to plan.
  const asked = new Set(
    (run.variables?.changes ?? []).flatMap((c) => (c.type === "add_course" ? [c.course] : [])),
  );
  const apply = () => {
    const base = run.variables!.plan;
    const next = applyChanges(base, scenario!.changes, asked);
    onApply({ ...next, specialization: scenario!.plan!.specialization });
    setChanges([]);
    run.reset();
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">What-If</h2>
      <p className="mt-1 text-xs text-muted">
        Try changes without touching the plan. Lumen re-plans around them, moving as little as
        possible.
      </p>

      <form onSubmit={addChange} className="mt-3 flex flex-col gap-2">
        <select
          aria-label="Kind of change"
          className={field}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Kind);
            setValue("");
            setError(null);
          }}
        >
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>

        {kind === "switch_specialization" ? (
          <select
            aria-label="Specialization"
            className={field}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          >
            <option value="">Choose…</option>
            {specializations
              .filter((s) => s.code !== plan.specialization)
              .map((s) => (
                <option key={s.code} value={s.code}>
                  {s.title}
                </option>
              ))}
          </select>
        ) : kind === "add_course" ? (
          <div className="flex gap-2">
            <input
              list="lumen-courses"
              aria-label="Course to add"
              placeholder="Course code"
              className={`${field} font-mono`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <select
              aria-label="Semester for the added course"
              className={field}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            >
              <option value="">Any semester</option>
              {plan.terms.map((t) => (
                <option key={termKey(t)} value={termKey(t)}>
                  {termLabel(t)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <select
            aria-label="Course"
            className={`${field} font-mono`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          >
            <option value="">Choose a planned course…</option>
            {planned.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        {error && <p className="text-xs text-danger">{error}</p>}
        <button type="submit" className={button}>
          Add change
        </button>
      </form>

      {changes.length > 0 && (
        <>
          <ul className="mt-3 flex flex-col gap-1 text-xs">
            {changes.map((c, n) => (
              <li key={n} className="flex items-center justify-between rounded-md bg-background px-2 py-1">
                <span>{describeChange(c, specName)}</span>
                <button
                  type="button"
                  aria-label="Remove change"
                  className="text-muted hover:text-danger"
                  onClick={() => setChanges((cs) => cs.filter((_, i) => i !== n))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-3 w-full rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:opacity-90 disabled:opacity-50"
            disabled={run.isPending}
            onClick={() => run.mutate({ plan, changes })}
          >
            {run.isPending ? "Re-planning…" : "Run scenario"}
          </button>
        </>
      )}

      {run.error && <p className="mt-3 text-xs text-danger">{run.error.message}</p>}

      {result && (
        <div className="mt-4 border-t border-border pt-3">
          {stale && (
            <p className="mb-2 rounded-md bg-warning-soft px-2 py-1 text-xs text-warning">
              The plan has changed since this scenario ran. Run it again to compare.
            </p>
          )}
          {scenario?.plan && scenario.validation ? (
            <>
              <table className="w-full text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="text-left font-normal" />
                    <th className="text-right font-normal">Now</th>
                    <th className="text-right font-normal">Scenario</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  <Row label="Graduates" now={graduation(run.variables!.plan)} then={graduation(scenario.plan)} />
                  <Row
                    label="Credits"
                    now={result.baseline.total_credits}
                    then={scenario.validation.total_credits}
                  />
                  <Row
                    label="Valid"
                    now={result.baseline.valid ? "yes" : "no"}
                    then={scenario.validation.valid ? "yes" : "no"}
                  />
                </tbody>
              </table>
              <ChangeList changes={scenario.changes} asked={asked} />
              <button
                type="button"
                className={`${button} mt-3 w-full`}
                disabled={stale}
                onClick={apply}
              >
                Apply to my plan
              </button>
              <p className="mt-1.5 text-[11px] text-muted">
                Applies the removals and moves, and courses you added. Courses marked “to
                plan” are left for you; they will show in Still needed.
              </p>
            </>
          ) : (
            <p className="text-xs text-danger">
              {scenario?.message ?? "No plan satisfies these changes."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function describeChange(c: WhatIfChange, specName: (code: string) => string): string {
  switch (c.type) {
    case "switch_specialization":
      return `Switch to ${specName(c.specialization)}`;
    case "fail_course":
      return `Fail ${c.course}`;
    case "drop_course":
      return `Drop ${c.course}`;
    case "add_course":
      return `Add ${c.course}${c.term ? ` in ${termLabel(c.term)}` : ""}`;
  }
}

// Last term that still has courses in it.
function graduation(plan: Plan): string {
  const last = plan.terms.findLast((t) => t.courses.length > 0);
  return last ? termLabel(last) : "–";
}

function Row({ label, now, then }: { label: string; now: string | number; then: string | number }) {
  return (
    <tr>
      <td className="py-0.5 text-muted">{label}</td>
      <td className="py-0.5 text-right">{now}</td>
      <td className={`py-0.5 text-right ${now !== then ? "font-semibold" : ""}`}>{then}</td>
    </tr>
  );
}

function ChangeList({ changes, asked }: { changes: PlanChange[]; asked: Set<string> }) {
  if (changes.length === 0) {
    return <p className="mt-3 text-xs text-muted">No courses move.</p>;
  }
  const sign = { added: "+", removed: "−", moved: "→" };
  const tone = { added: "text-accent", removed: "text-danger", moved: "text-warning" };
  return (
    <ul className="mt-3 flex max-h-56 flex-col gap-0.5 overflow-y-auto text-xs">
      {changes.map((c, n) => (
        <li key={n} className="flex gap-2">
          <span className={`w-3 ${tone[c.kind]}`}>{sign[c.kind]}</span>
          <span className="font-mono">{c.course}</span>
          <span className="text-muted">
            {c.kind === "moved" ? `${c.before} → ${c.after}` : (c.after ?? c.before)}
          </span>
          {c.kind === "added" && !asked.has(c.course) && (
            <span className="ml-auto text-[11px] text-muted">to plan</span>
          )}
        </li>
      ))}
    </ul>
  );
}
