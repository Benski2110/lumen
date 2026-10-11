import { useDraggable } from "@dnd-kit/core";
import { useState } from "react";

import type { NeededCourse, NeededGroup, NeededResult, PlannedTerm } from "@/lib/audit";
import { isPlaceholder, termKey, termLabel } from "@/lib/plan";

interface Props {
  needed?: NeededResult;
  loading: boolean;
  error: Error | null;
  semesters: PlannedTerm[];
  targetKey: string | null;
  onTargetChange: (key: string) => void;
  onAdd: (code: string, takeWith: string[]) => void;
}

export default function NeededPanel(props: Props) {
  const { needed, semesters, targetKey } = props;
  const [filter, setFilter] = useState("");
  const [readyOnly, setReadyOnly] = useState(false);
  const target = semesters.find((t) => termKey(t) === targetKey);

  const query = filter.trim().toUpperCase().replace(/\s+/g, "");
  const shown = (c: NeededCourse) =>
    (!readyOnly || c.ready) &&
    (!query || c.code.includes(query) || c.title.toUpperCase().includes(filter.trim().toUpperCase()));

  const remaining = needed?.groups.reduce((sum, g) => sum + g.remaining_credits, 0) ?? 0;

  return (
    <section
      aria-label="Still needed"
      className="flex flex-col rounded-lg border border-border bg-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]"
    >
      <div className="border-b border-border p-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">Still needed</h2>
          {needed && <span className="text-xs tabular-nums text-muted">{remaining} SCH left</span>}
        </div>
        <p className="mt-1 text-xs text-muted">
          Drag a course into a semester, or use <strong>+</strong> to add it to the semester
          below.
        </p>
        <label className="mt-2 flex flex-col gap-1 text-xs text-muted">
          Readiness for
          <select
            className="rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
            value={targetKey ?? ""}
            onChange={(e) => props.onTargetChange(e.target.value)}
          >
            {semesters.map((t) => (
              <option key={termKey(t)} value={termKey(t)}>
                {termLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-2 flex items-center gap-2">
          <input
            aria-label="Filter courses"
            placeholder="Filter…"
            className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              className="accent-accent"
              checked={readyOnly}
              onChange={(e) => setReadyOnly(e.target.checked)}
            />
            Ready only
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {props.error && <p className="text-xs text-danger">{props.error.message}</p>}
        {!needed && props.loading && <p className="text-xs text-muted">Loading…</p>}
        {needed && needed.groups.length === 0 && (
          <p className="text-sm text-accent">Every requirement is covered by the plan.</p>
        )}
        {needed?.groups.map((g) => (
          <Group
            key={g.id}
            group={g}
            courses={g.courses.filter(shown)}
            target={target ? termLabel(target) : "the semester"}
            onAdd={props.onAdd}
          />
        ))}
      </div>
    </section>
  );
}

function Group({
  group: g,
  courses,
  target,
  onAdd,
}: {
  group: NeededGroup;
  courses: NeededCourse[];
  target: string;
  onAdd: Props["onAdd"];
}) {
  const hint =
    g.kind === "all"
      ? "all required"
      : g.kind === "choose"
        ? `choose ${g.remaining_credits} SCH`
        : `${g.remaining_credits} SCH of slots`;
  return (
    <details open={g.kind !== "choose" || g.courses.length <= 6} className="mb-3 last:mb-0">
      <summary className="cursor-pointer text-xs font-medium">
        {g.name} <span className="font-normal text-muted">· {hint}</span>
      </summary>
      {courses.length === 0 ? (
        <p className="mt-1 pl-3 text-[11px] text-muted">No courses match the filter.</p>
      ) : (
        <ul className="mt-1.5 flex flex-col gap-1">
          {courses.map((c) => (
            <Item key={c.code} groupId={g.id} course={c} target={target} onAdd={onAdd} />
          ))}
        </ul>
      )}
    </details>
  );
}

function Item({
  groupId,
  course: c,
  target,
  onAdd,
}: {
  groupId: string;
  course: NeededCourse;
  target: string;
  onAdd: Props["onAdd"];
}) {
  // A course can appear in more than one group (e.g. a choice list and the computing
  // elective), so the drag id includes the group.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `needed:${groupId}:${c.code}`,
    data: { code: c.code, from: null, takeWith: c.take_with },
  });
  const placeholder = isPlaceholder(c.code);

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`relative cursor-grab touch-none rounded-md border py-1 pl-2 pr-8 active:cursor-grabbing ${
        placeholder ? "border-dashed" : ""
      } ${c.ready ? "border-border bg-surface" : "border-border bg-background"} ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <div className="flex items-baseline gap-2">
        <span
          aria-hidden
          className={`inline-block size-1.5 shrink-0 translate-y-[-1px] rounded-full ${
            c.ready ? "bg-accent" : "bg-border"
          }`}
        />
        <span className={`font-mono text-xs font-semibold ${c.ready ? "" : "text-muted"}`}>
          {c.code}
        </span>
        <span className="ml-auto text-[11px] tabular-nums text-muted">{c.credits} SCH</span>
      </div>
      <p className="truncate pl-3.5 text-[11px] text-muted">{c.title}</p>
      {!c.ready && (
        <p className="pl-3.5 text-[11px] text-warning">Needs {c.blockers.join("; ")}</p>
      )}
      {c.take_with.length > 0 && (
        <p className="pl-3.5 text-[11px] text-muted">Taken with {c.take_with.join(", ")}</p>
      )}
      <span className="sr-only">{c.ready ? "Ready" : "Not ready yet"}</span>
      <button
        type="button"
        aria-label={`Add ${c.code} to ${target}`}
        title={`Add to ${target}`}
        className="absolute right-1 top-1 rounded px-1.5 text-sm leading-5 text-muted hover:bg-accent-soft hover:text-accent"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onAdd(c.code, c.take_with)}
      >
        +
      </button>
    </li>
  );
}
