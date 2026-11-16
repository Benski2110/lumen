// The advisor's view of a student's whole plan (A74's follow-up, user's request 2026-11-16): one list
// of semesters in order, the ones already taken first with each course's grade and the semester's
// GPA, then the planned ones, every course with its title and credits and every semester with its
// credit total. The semester under review is outlined and the one under way is tagged.

import type { CompletedEntry, Course, Plan, TermRef } from "@/lib/audit";
import { formatGpa, semesterGpas } from "@/lib/gpa";
import { compareTerms, currentTerm, takenSemesters, termKey, termLabel, type EarlierEntry } from "@/lib/plan";

interface Props {
  plan: Plan;
  catalog: ReadonlyMap<string, Course>;
  highlight?: string; // termKey of the semester under review
}

interface Block extends TermRef {
  taken: CompletedEntry[];
  earlier: EarlierEntry[];
  planned: string[];
}

const gradeClass = (g: string) => `grade grade-${g[0].toLowerCase()} !min-w-10 !px-1.5 !py-0.5`;

function blocks(plan: Plan): Block[] {
  const byKey = new Map<string, Block>();
  const block = (ref: TermRef) => {
    const found = byKey.get(termKey(ref)) ?? { term: ref.term, year: ref.year, taken: [], earlier: [], planned: [] };
    byKey.set(termKey(ref), found);
    return found;
  };
  for (const s of takenSemesters(plan.completed, plan.earlier_attempts)) {
    Object.assign(block(s), { taken: s.entries, earlier: s.earlier });
  }
  for (const t of plan.terms) block(t).planned = t.courses;
  return [...byKey.values()].sort(compareTerms);
}

export default function WholePlan({ plan, catalog, highlight }: Props) {
  const list = blocks(plan);
  const gpas = semesterGpas(plan, catalog);
  const now = termKey(currentTerm());
  // Completed courses the plan has no semester for (added by hand).
  const loose = (plan.completed ?? []).filter((c) => !c.term || !c.year);
  const credits = (code: string) => catalog.get(code)?.credits;
  const title = (code: string) => catalog.get(code)?.title ?? code;
  const total = (codes: string[]) => codes.reduce((n, c) => n + (credits(c) ?? 0), 0);

  if (list.length === 0 && loose.length === 0) return <p className="mt-4 text-sm text-mute">No semesters planned yet.</p>;
  return (
    // Columns follow the space the plan has (a side panel or the full page), not the window.
    <div className="@container mt-4">
      <div className="grid gap-3 @2xl:grid-cols-2">
        {list.map((b) => {
          const key = termKey(b);
          const courses = [...b.taken.map((c) => c.course), ...b.planned.filter((c) => !b.taken.some((t) => t.course === c))];
          const gpa = gpas.get(key);
          const status = highlight === key ? "Next" : key === now ? "Under way" : null;
          return (
            <section
              key={key}
              aria-label={termLabel(b)}
              className={`rounded-[10px] border bg-card ${highlight === key ? "border-ink" : "border-line"}`}
            >
              <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line px-3 py-2">
                <h4 className="text-sm font-semibold">
                  {termLabel(b)}
                  {status && <span className="font-normal text-mute"> · {status.toLowerCase()}</span>}
                </h4>
                <p className="text-[12px] tabular-nums text-mute">
                  {gpa != null && <span>GPA {formatGpa(gpa)} · </span>}
                  {courses.length} {courses.length === 1 ? "course" : "courses"} · {total(courses)} credits
                </p>
              </header>
              <ul className="divide-y divide-line px-3 text-[13px]">
                {courses.length === 0 && b.earlier.length === 0 && <li className="py-2 text-mute">Empty</li>}
                {b.taken.map((c) => (
                  <Row key={c.course} code={c.course} title={c.title ?? title(c.course)} credits={credits(c.course)}>
                    <span className={gradeClass(c.grade)}>{c.grade}</span>
                  </Row>
                ))}
                {b.planned
                  .filter((c) => !b.taken.some((t) => t.course === c))
                  .map((c) => (
                    <Row key={c} code={c} title={title(c)} credits={credits(c)} />
                  ))}
                {b.earlier.map((a) => (
                  <Row key={`${a.course}-earlier`} code={a.course} title={title(a.course)} credits={credits(a.course)} muted>
                    <span className={gradeClass(a.grade)}>{a.grade}</span>
                  </Row>
                ))}
              </ul>
              {b.earlier.length > 0 && <p className="border-t border-line px-3 py-1.5 text-[12px] text-mute">Faded rows were taken again later.</p>}
            </section>
          );
        })}
      </div>
      {loose.length > 0 && (
        <section aria-label="Other completed courses" className="mt-3 rounded-[10px] border border-line bg-card">
          <header className="border-b border-line px-3 py-2">
            <h4 className="text-sm font-semibold">Other completed courses</h4>
            <p className="text-[12px] text-mute">Added by hand, without a semester.</p>
          </header>
          <ul className="divide-y divide-line px-3 text-[13px]">
            {loose.map((c) => (
              <Row key={c.course} code={c.course} title={c.title ?? title(c.course)} credits={credits(c.course)}>
                <span className={gradeClass(c.grade)}>{c.grade}</span>
              </Row>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ code, title, credits, muted, children }: { code: string; title: string; credits?: number; muted?: boolean; children?: React.ReactNode }) {
  return (
    <li className={`flex items-start gap-2 py-1.5 ${muted ? "opacity-55" : ""}`}>
      <span className="w-[4.25rem] shrink-0 tabular-nums text-mute">{code}</span>
      <span className="min-w-0 flex-1">{title === code ? "" : title}</span>
      <span className="w-14 shrink-0 text-right">{children}</span>
      <span className="w-5 shrink-0 text-right tabular-nums text-mute">{credits ?? "—"}</span>
    </li>
  );
}
