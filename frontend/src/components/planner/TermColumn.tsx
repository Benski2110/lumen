import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useState } from "react";

import { areaTag, inCategory } from "@/lib/areas";
import type { Course, Issue, PlannedTerm } from "@/lib/audit";
import { isIntersession, isPlaceholder, TERM_TITLES, termCredits, termKey, termLabel } from "@/lib/plan";

interface Props {
  term: PlannedTerm;
  catalog: Map<string, Course>;
  issues: Issue[];
  areaOf: Map<string, string>; // course -> requirement area it counts toward (shown as a short tag)
  focus: string | null; // the category picked in the category bar ("—": counts toward nothing)
  isLast: boolean; // the final semester may be light (A18)
  isTarget: boolean; // the semester the Still needed list adds to
  suggestions: string[] | null; // proposed courses, null when none were asked for
  suggesting: boolean;
  onSuggest: () => void;
  onAcceptSuggestions: (codes: string[]) => void;
  onDismissSuggestions: () => void;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
  onRemoveTerm: () => void;
  extra?: React.ReactNode; // shown above the footer (the next semester's alternates)
}

export default function TermColumn(props: Props) {
  const { term, catalog, issues, onAdd, onRemove, onRemoveTerm } = props;
  const key = termKey(term);
  const label = termLabel(term);
  // An intersession is a ten-day session with one course, for students in good academic standing.
  const inter = isIntersession(term.term);
  const heading = inter ? `${TERM_TITLES[term.term]} ${term.year}` : label;
  const { setNodeRef, isOver } = useDroppable({ id: key });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const credits = termCredits(term, (c) => catalog.get(c)?.credits ?? 0);
  // Load meter on a 0-19 scale (summer: 0-7), with the 12-credit minimum and 17-credit
  // normal maximum marked. Amber outside the band, red above the overload ceiling.
  const summer = term.term === "summer";
  const [lo, hi, cap] = summer ? [0, 7, 7] : [12, 17, 19];
  const tone =
    credits > cap ? "bg-danger" : credits > hi || (credits < lo && !props.isLast && credits > 0) ? "bg-warn" : "bg-ink";
  const termIssues = issues.filter((i) => i.term === label);
  const loadIssue = termIssues.find((i) => !i.course && i.severity !== "info");
  // Preferences (e.g. three core courses a semester) are shown quietly, never as problems.
  const notes = termIssues.filter((i) => !i.course && i.severity === "info");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = draft.replace(/\s+/g, "").toUpperCase();
    if (!code) return;
    if (!catalog.has(code)) {
      setError(`${code} is not in the catalog`);
      return;
    }
    onAdd(code);
    setDraft("");
    setError(null);
  };

  return (
    <article
      ref={setNodeRef}
      className={`card flex flex-col transition-colors ${
        // Soft highlights: the semester a course is dragged over, and the one being filled.
        isOver ? "!border-panel ring-2 ring-panel/40" : props.isTarget ? "!border-panel/50 ring-4 ring-panel/10" : ""
      }`}
    >
      <header className="border-b border-line bg-paper px-4 pb-2.5 pt-3">
        <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold tracking-tight">{heading}</h3>
        <div className="flex items-center gap-3">
          <span
            className={`text-xs tabular-nums ${loadIssue ? "font-semibold text-warn" : "text-mute"}`}
            title={loadIssue?.message}
          >
            {credits} SCH
          </span>
          <button
            type="button"
            aria-label={`Remove ${label}`}
            className="text-xs text-mute hover:text-danger"
            onClick={onRemoveTerm}
          >
            ✕
          </button>
        </div>
        </div>
        {!inter && <div className="relative mt-2.5 h-1 bg-line" aria-hidden>
          <div className={`h-full transition-[width] duration-500 ${tone}`} style={{ width: `${Math.min(credits / (summer ? cap : 19), 1) * 100}%` }} />
          {!summer && (
            <>
              <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(12 / 19) * 100}%` }} />
              <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(17 / 19) * 100}%` }} />
            </>
          )}
        </div>}
      </header>

      {inter && (
        <p className="border-b border-line px-4 py-2 text-xs text-mute" data-note="INTERSESSION">
          One course only, in good academic standing (catalog p. 96).
        </p>
      )}

      {loadIssue && (
        <p className={`border-b border-line px-4 py-2 text-xs ${loadIssue.severity === "error" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}`}>
          {loadIssue.message}
        </p>
      )}
      {notes.map((i) => (
        <p key={i.code} className="border-b border-line px-4 py-2 text-xs text-mute" data-note={i.code}>
          {i.message}
        </p>
      ))}

      <ul className="flex min-h-16 flex-col">
        {term.courses.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-mute">Drop courses here</li>
        )}
        {term.courses.map((code) => (
          <CourseRow
            key={code}
            code={code}
            termKey={key}
            title={catalog.get(code)?.title}
            credits={catalog.get(code)?.credits}
            prereq={catalog.get(code)?.prereq}
            area={props.areaOf.get(code)}
            focus={props.focus}
            issues={termIssues.filter((i) => i.course === code)}
            onRemove={() => onRemove(code)}
          />
        ))}
      </ul>

      {props.suggestions && (
        <div className="mx-4 my-3 rounded-[10px] border border-dashed border-ink/30 bg-tint p-3">
          {props.suggestions.length === 0 ? (
            <p className="text-xs text-mute">
              Nothing to suggest here: this semester is full or the rest fits better later.
            </p>
          ) : (
            <>
              <p className="eyebrow text-ink">Suggested</p>
              <ul className="mt-2 flex flex-col gap-1">
                {props.suggestions.map((code) => (
                  <li key={code} className="flex items-center gap-2 text-sm">
                    <span className="text-[11px] tracking-wide text-mute">{code}</span>
                    <span className="truncate">{catalog.get(code)?.title}</span>
                    <button
                      type="button"
                      aria-label={`Add ${code} to ${label}`}
                      className="ml-auto border border-line bg-card px-1.5 text-sm leading-5 hover:border-ink"
                      onClick={() => props.onAcceptSuggestions([code])}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-3 flex gap-4 text-xs font-bold">
            {props.suggestions.length > 0 && (
              <button
                type="button"
                className="underline underline-offset-4"
                onClick={() => props.onAcceptSuggestions(props.suggestions!)}
              >
                Add all
              </button>
            )}
            <button type="button" className="text-mute hover:text-ink" onClick={props.onDismissSuggestions}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {props.extra}

      <div className="mt-auto flex items-center gap-3 border-t border-line px-4 py-3">
        <form onSubmit={submit} className="min-w-0 flex-1">
          <input
            list="lumen-courses"
            aria-label={`Add a course to ${label}`}
            placeholder="Add course…"
            className="w-full border-0 bg-transparent p-0 text-sm placeholder:text-mute focus:outline-none"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(null);
            }}
          />
          {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        </form>
        {!inter && (
          <button
            type="button"
            className="shrink-0 text-xs font-bold underline decoration-2 underline-offset-4 disabled:opacity-50"
            disabled={props.suggesting}
            onClick={props.onSuggest}
          >
            {props.suggesting ? "Thinking…" : "Suggest courses →"}
          </button>
        )}
      </div>
    </article>
  );
}

interface RowProps {
  code: string;
  termKey: string;
  title?: string;
  credits?: number;
  prereq?: string | null;
  area?: string;
  focus: string | null;
  issues: Issue[];
  onRemove: () => void;
}

function CourseRow({ code, termKey, title, credits, prereq, area, focus, issues, onRemove }: RowProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${termKey}:${code}`,
    data: { code, from: termKey },
  });
  const error = issues.some((i) => i.severity === "error");
  const warning = !error && issues.some((i) => i.severity === "warning");

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-flip-id={code}
      className={`group relative flex cursor-grab touch-none items-start gap-3 border-b border-line px-4 py-3 last:border-b-0 active:cursor-grabbing ${
        error ? "bg-danger-soft/60" : warning ? "bg-warn-soft/60" : ""
      } ${isDragging ? "opacity-40" : ""} ${
        focus ? (inCategory(area, focus) ? "bg-tint" : "opacity-30") : ""
      }`}
      title={prereq ? `Prerequisites: ${prereq}` : undefined}
    >
      <span
        className={`mt-0.5 w-10 shrink-0 rounded-[5px] border px-1 py-0.5 text-center text-[9px] font-bold tracking-[0.08em] ${
          area ? "border-ink/25 text-ink" : "border-dashed border-line text-mute"
        }`}
        title={area ? `Counts toward ${area}` : "Not counted toward a requirement yet"}
      >
        {area ? areaTag(area) : "—"}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`text-[11px] tracking-wide ${error ? "font-semibold text-danger" : "text-mute"}`}>
          {code}
          {isPlaceholder(code) && <span className="ml-2 text-mute">· slot</span>}
        </div>
        <div className="text-sm">{title ?? "Unknown course"}</div>
        {issues.map((i, n) => (
          <p
            key={n}
            className={`mt-1 text-[11px] ${
              i.severity === "error" ? "font-semibold text-danger" : i.severity === "warning" ? "font-semibold text-warn" : "text-mute"
            }`}
          >
            {i.message}
          </p>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs tabular-nums text-mute">{credits ?? "?"} SCH</span>
        <button
          type="button"
          aria-label={`Remove ${code}`}
          className="invisible text-xs text-mute hover:text-danger group-hover:visible group-focus-within:visible"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onRemove}
        >
          ✕
        </button>
      </div>
    </li>
  );
}
