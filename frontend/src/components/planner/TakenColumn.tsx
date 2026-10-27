import type { Course, CompletedEntry, Issue } from "@/lib/audit";
import { inCategory } from "@/lib/areas";
import { isPlaceholder, termLabel, type EarlierEntry, type TakenSemester } from "@/lib/plan";
import { formatGpa } from "@/lib/gpa";
import { earnsCredit, needsRetake, retakeNote } from "@/lib/grades";

// AUI grades, highest first (the same list the Completed card uses).
const GRADES = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "P", "TR", "NRP", "W", "WF", "WP"];
const gradeClass = (g: string) => (g ? `grade grade-${g[0].toLowerCase()}` : "grade");

interface Props {
  semester: TakenSemester;
  catalog: Map<string, Course>;
  issues: Issue[];
  onGrade: (course: string, grade: string) => void;
  onRemove: (course: string) => void;
  gpa?: number | null; // this semester's GPA (lib/gpa.ts)
  areaOf: Map<string, string>; // course -> requirement area it counts toward
  focus: string | null; // the category picked in the category bar ("—": counts toward nothing)
}

// A semester already taken: its courses with the grades earned. Unlike a planned semester
// nothing can be dragged in or out; a grade can still be corrected.
export default function TakenColumn({ semester, catalog, issues, onGrade, onRemove, gpa, areaOf, focus }: Props) {
  const label = termLabel(semester);
  // Passed courses count toward the semester's credits (failed and withdrawn ones earn none).
  const credits = [...semester.entries, ...semester.earlier]
    .filter((e) => earnsCredit(e.grade))
    .reduce((sum, e) => sum + (catalog.get(e.course)?.credits ?? 0), 0);

  return (
    <article className="card flex flex-col" aria-label={`${label}, taken`}>
      <header className="flex items-center justify-between gap-2 border-b border-line bg-tint px-4 py-3">
        <h3 className="text-sm font-bold">{label}</h3>
        <span className="flex items-center gap-2 text-xs tabular-nums text-mute">
          <span className="border border-line px-1.5 py-0.5 text-[12px] font-medium">
            Taken
          </span>
          {credits} SCH
          {gpa !== undefined && gpa !== null && <span>· GPA {formatGpa(gpa)}</span>}
        </span>
      </header>
      <ul className="flex flex-col">
        {semester.entries.map((e) => (
          <Row
            key={e.course}
            entry={e}
            catalog={catalog}
            problems={issues.filter((i) => i.course === e.course && !i.term)}
            onGrade={onGrade}
            onRemove={onRemove}
            area={areaOf.get(e.course)}
            focus={focus}
          />
        ))}
        {semester.earlier.map((e) => (
          <EarlierRow key={`earlier:${e.course}`} entry={e} catalog={catalog} />
        ))}
      </ul>
    </article>
  );
}

// A failed or withdrawn attempt the student repeated later: read-only, kept so the history
// shows every attempt.
function EarlierRow({ entry: e, catalog }: { entry: EarlierEntry; catalog: Map<string, Course> }) {
  const withdrawn = ["W", "WF", "WP"].includes(e.grade);
  const later = e.later?.term && e.later.year ? ` in ${termLabel({ term: e.later.term, year: e.later.year })}` : "";
  return (
    <li className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="text-[11px] tracking-wide text-mute">{e.course}</div>
        <div className="text-sm">{catalog.get(e.course)?.title ?? "Unknown course"}</div>
        <p className="mt-1 text-[11px] font-semibold text-danger">
          {withdrawn ? "Withdrawn" : e.grade === "F" ? "Failed" : "Below C-"}
          {e.later ? `, repeated${later} (${e.later.grade})` : ", repeated later"}
        </p>
      </div>
      <span className={`${gradeClass(e.grade)} shrink-0`} aria-label={`Grade for ${e.course}: ${e.grade}`}>
        {e.grade}
      </span>
    </li>
  );
}

function Row({
  entry: e,
  catalog,
  problems,
  onGrade,
  onRemove,
  area,
  focus,
}: {
  area?: string;
  focus: string | null;
  entry: CompletedEntry;
  catalog: Map<string, Course>;
  problems: Issue[];
  onGrade: Props["onGrade"];
  onRemove: Props["onRemove"];
}) {
  const course = catalog.get(e.course);
  // A slot stands for a course outside the catalog; its real name came from the transcript.
  const slot = isPlaceholder(e.course);
  const title = slot ? (e.title ?? course?.title ?? e.course) : (course?.title ?? e.title ?? "Unknown course");
  return (
    <li
      className={`group flex items-start justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0 ${
        focus ? (inCategory(area, focus) ? "bg-tint" : "opacity-30") : ""
      }`}
    >
      <div className="min-w-0">
        <div className="text-[11px] tracking-wide text-mute">
          {slot ? (course?.title ?? e.course) : e.course}
        </div>
        <div className="text-sm">{title}</div>
        {needsRetake(e.grade) && (
          <p className="mt-1 text-[11px] font-semibold text-danger">
            {retakeNote(e.grade)}
          </p>
        )}
        {problems.map((i, n) => (
          <p key={n} className="mt-1 text-[11px] font-semibold text-danger">
            {i.message}
          </p>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <select
          aria-label={`Grade for ${e.course}`}
          className={`${gradeClass(e.grade)} cursor-pointer appearance-none`}
          value={e.grade}
          onChange={(ev) => onGrade(e.course, ev.target.value)}
        >
          {GRADES.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Remove ${e.course} from completed`}
          className="invisible text-xs text-mute hover:text-danger group-hover:visible group-focus-within:visible"
          onClick={() => onRemove(e.course)}
        >
          ✕
        </button>
      </div>
    </li>
  );
}
