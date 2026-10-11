import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useState } from "react";

import type { Course, Issue, PlannedTerm } from "@/lib/audit";
import { isPlaceholder, termCredits, termKey, termLabel } from "@/lib/plan";

interface Props {
  term: PlannedTerm;
  catalog: Map<string, Course>;
  issues: Issue[];
  isTarget: boolean; // the semester the Still needed list adds to
  suggestions: string[] | null; // proposed courses, null when none were asked for
  suggesting: boolean;
  onSuggest: () => void;
  onAcceptSuggestions: (codes: string[]) => void;
  onDismissSuggestions: () => void;
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
  onRemoveTerm: () => void;
}

export default function TermColumn(props: Props) {
  const { term, catalog, issues, onAdd, onRemove, onRemoveTerm } = props;
  const key = termKey(term);
  const label = termLabel(term);
  const { setNodeRef, isOver } = useDroppable({ id: key });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const credits = termCredits(term, (c) => catalog.get(c)?.credits ?? 0);
  const termIssues = issues.filter((i) => i.term === label);
  const loadIssue = termIssues.find((i) => !i.course);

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
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-lg border bg-surface transition-colors ${
        isOver
          ? "border-accent ring-2 ring-accent/30"
          : props.isTarget
            ? "border-accent/60"
            : "border-border"
      }`}
    >
      <div className="flex items-baseline justify-between border-b border-border px-3 py-2">
        <h2 className="text-sm font-semibold">{label}</h2>
        <div className="flex items-baseline gap-2">
          <span
            className={`text-xs tabular-nums ${loadIssue ? "text-warning" : "text-muted"}`}
            title={loadIssue?.message}
          >
            {credits} SCH
          </span>
          <button
            type="button"
            aria-label={`Remove ${label}`}
            className="text-xs text-muted hover:text-danger"
            onClick={onRemoveTerm}
          >
            ✕
          </button>
        </div>
      </div>

      <ul className="flex min-h-16 flex-col gap-1.5 p-2">
        {term.courses.map((code) => (
          <CourseCard
            key={code}
            code={code}
            termKey={key}
            title={catalog.get(code)?.title}
            credits={catalog.get(code)?.credits}
            prereq={catalog.get(code)?.prereq}
            issues={termIssues.filter((i) => i.course === code)}
            onRemove={() => onRemove(code)}
          />
        ))}
      </ul>

      {props.suggestions && (
        <div className="mx-2 mb-2 rounded-md border border-dashed border-accent/60 bg-accent-soft/50 p-2">
          {props.suggestions.length === 0 ? (
            <p className="text-[11px] text-muted">
              Nothing to suggest here: this semester is full or the rest fits better later.
            </p>
          ) : (
            <>
              <p className="text-[11px] font-medium text-accent">Suggested</p>
              <ul className="mt-1 flex flex-col gap-0.5">
                {props.suggestions.map((code) => (
                  <li key={code} className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold">{code}</span>
                    <span className="truncate text-[11px] text-muted">
                      {catalog.get(code)?.title}
                    </span>
                    <button
                      type="button"
                      aria-label={`Add ${code} to ${label}`}
                      className="ml-auto rounded px-1.5 text-sm leading-5 text-accent hover:bg-accent-soft"
                      onClick={() => props.onAcceptSuggestions([code])}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-1.5 flex gap-2">
            {props.suggestions.length > 0 && (
              <button
                type="button"
                className="text-[11px] font-medium text-accent hover:underline"
                onClick={() => props.onAcceptSuggestions(props.suggestions!)}
              >
                Add all
              </button>
            )}
            <button
              type="button"
              className="text-[11px] text-muted hover:underline"
              onClick={props.onDismissSuggestions}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className="mx-2 mb-2 rounded-md border border-border px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent disabled:opacity-50"
        disabled={props.suggesting}
        onClick={props.onSuggest}
      >
        {props.suggesting ? "Thinking…" : "Suggest courses"}
      </button>

      <form onSubmit={submit} className="mt-auto border-t border-border p-2">
        <input
          list="lumen-courses"
          aria-label={`Add a course to ${label}`}
          placeholder="Add course…"
          className="w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-xs"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </form>
    </div>
  );
}

interface CardProps {
  code: string;
  termKey: string;
  title?: string;
  credits?: number;
  prereq?: string | null;
  issues: Issue[];
  onRemove: () => void;
}

function CourseCard({ code, termKey, title, credits, prereq, issues, onRemove }: CardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `${termKey}:${code}`,
    data: { code, from: termKey },
  });
  const error = issues.some((i) => i.severity === "error");
  const warning = !error && issues.some((i) => i.severity === "warning");
  const tone = error
    ? "border-danger bg-danger-soft"
    : warning
      ? "border-warning bg-warning-soft"
      : isPlaceholder(code)
        ? "border-dashed border-border bg-background"
        : "border-border bg-surface";

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`group relative cursor-grab touch-none rounded-md border py-1.5 pl-2 pr-6 text-left active:cursor-grabbing ${tone} ${
        isDragging ? "opacity-40" : ""
      }`}
      title={[prereq && `Prerequisites: ${prereq}`, ...issues.map((i) => i.message)]
        .filter(Boolean)
        .join("\n")}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-xs font-semibold">{code}</span>
        <span className="text-[11px] tabular-nums text-muted">{credits ?? "?"} SCH</span>
      </div>
      <p className="truncate text-xs text-muted">{title ?? "Unknown course"}</p>
      {issues.map((i, n) => (
        <p key={n} className={`mt-1 text-[11px] ${i.severity === "error" ? "text-danger" : "text-warning"}`}>
          {i.message}
        </p>
      ))}
      <button
        type="button"
        aria-label={`Remove ${code}`}
        className="absolute right-1 top-1 hidden rounded px-1 text-xs text-muted hover:text-danger group-hover:block group-focus-within:block"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
      >
        ✕
      </button>
    </li>
  );
}
