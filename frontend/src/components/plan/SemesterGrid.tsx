// A read-only view of a plan's semesters, in order, as the mentor and advisor dashboards show it.

import type { PlannedTerm } from "@/lib/audit";
import { compareTerms, termKey, termLabel } from "@/lib/plan";

export default function SemesterGrid({ terms, highlight }: { terms: PlannedTerm[]; highlight?: string }) {
  const sorted = [...terms].sort(compareTerms);
  if (sorted.length === 0) return <p className="mt-4 text-sm text-mute">No semesters planned yet.</p>;
  // Columns follow the space it has (a side panel or the full page), not the window.
  return (
    <div className="@container mt-5">
      <div className="grid gap-3 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
        {sorted.map((t) => (
          <div
            key={termKey(t)}
            className={`rounded-[10px] border bg-card ${highlight === termKey(t) ? "border-ink" : "border-line"}`}
          >
            <p className="border-b border-line px-3 py-2 text-sm font-semibold">
              {termLabel(t)}
              {highlight === termKey(t) && <span className="font-normal text-mute"> · next</span>}
            </p>
            <ul className="px-3 py-2 text-sm">
              {t.courses.length === 0 && <li className="text-mute">Empty</li>}
              {t.courses.map((c) => (
                <li key={c} className="py-0.5 tabular-nums">
                  {c}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
