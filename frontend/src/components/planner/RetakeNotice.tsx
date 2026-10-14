import type { Course, Plan } from "@/lib/audit";
import { RETAKE_FOR_REQUIREMENT, needsRetake } from "@/lib/grades";
import { termLabel } from "@/lib/plan";

// Failed, withdrawn and D courses at a glance: each still has to be taken again, and says
// whether a retake is already planned. A D or D+ keeps its credits, which count only once.
export default function RetakeNotice({ plan, catalog }: { plan: Plan; catalog: Map<string, Course> }) {
  const rows = (plan.completed ?? []).filter((c) => needsRetake(c.grade));
  if (rows.length === 0) return null;

  const plannedIn = new Map<string, string>();
  for (const t of plan.terms) for (const c of t.courses) if (!plannedIn.has(c)) plannedIn.set(c, termLabel(t));

  return (
    <section aria-label="Courses to retake" className="card mt-4 px-4 py-3">
      <h2 className="text-sm font-bold">
        Courses to retake <span className="font-normal text-mute">({rows.length})</span>
      </h2>
      <ul className="mt-2 flex flex-col">
        {rows.map((c) => {
          const retake = plannedIn.get(c.course);
          const keepsCredit = RETAKE_FOR_REQUIREMENT.has(c.grade);
          return (
            <li
              key={c.course}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line py-2 text-sm last:border-b-0"
            >
              <span className="min-w-0">
                <span className="text-xs text-mute">{c.course}</span> {catalog.get(c.course)?.title ?? c.title ?? ""}
                <span className="ml-2 text-xs text-mute">
                  {c.term && c.year ? `${termLabel({ term: c.term, year: c.year })} · ` : ""}
                  {c.grade === "W" ? "withdrawn" : keepsCredit ? "credits earned, count once" : "no credit"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className={`grade grade-${c.grade[0].toLowerCase()}`}>{c.grade}</span>
                <span className={`text-xs font-semibold ${retake ? "text-ok" : "text-danger"}`}>
                  {retake ? `Retake in ${retake}` : "Not planned yet"}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
