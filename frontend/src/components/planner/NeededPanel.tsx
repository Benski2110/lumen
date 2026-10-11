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

  if (semesters.length === 0) {
    return <p className="p-5 text-sm text-mute">Add a semester to see what is still needed.</p>;
  }

  return (
    <section aria-label="Still needed" className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b border-line p-5">
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-mute">Drag into a semester, or press + to add to</p>
          {needed && <span className="eyebrow whitespace-nowrap">{remaining} SCH left</span>}
        </div>
        <select
          aria-label="Readiness for"
          className="field w-full font-semibold"
          value={targetKey ?? ""}
          onChange={(e) => props.onTargetChange(e.target.value)}
        >
          {semesters.map((t) => (
            <option key={termKey(t)} value={termKey(t)}>
              {termLabel(t)}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-3">
          <input
            aria-label="Filter courses"
            placeholder="Search courses…"
            className="field min-w-0 flex-1 py-1.5 text-sm"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <label className="flex items-center gap-1.5 text-xs font-semibold">
            <input
              type="checkbox"
              className="size-4 accent-ink"
              checked={readyOnly}
              onChange={(e) => setReadyOnly(e.target.checked)}
            />
            Ready only
          </label>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5" data-lenis-prevent>
        {props.error && <p className="pt-4 text-xs text-danger">{props.error.message}</p>}
        {!needed && props.loading && <p className="pt-4 text-sm text-mute">Loading…</p>}
        {needed && needed.groups.length === 0 && (
          <p className="pt-4 text-sm font-semibold text-ok">Every requirement is covered by the plan.</p>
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
    <details open={g.kind !== "choose" || g.courses.length <= 6} className="pt-5">
      <summary className="cursor-pointer text-sm font-bold">
        {g.name} <span className="ml-1 font-normal text-mute">· {hint}</span>
      </summary>
      {courses.length === 0 ? (
        <p className="mt-2 text-xs text-mute">No courses match the search.</p>
      ) : (
        <ul className="mt-2 border-t border-line">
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

  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`flex cursor-grab touch-none items-start gap-3 border-b border-line py-2.5 active:cursor-grabbing ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <span
        aria-hidden
        className={`mt-1.5 inline-block size-2 shrink-0 rounded-full ${c.ready ? "bg-ok" : "border border-mute"}`}
      />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] tracking-wide text-mute">
          <span className={c.ready ? "text-ink" : ""}>{c.code}</span>
          <span className="ml-2">{c.credits} SCH</span>
          {isPlaceholder(c.code) && <span className="ml-2">· slot</span>}
        </div>
        <div className={`truncate text-sm ${c.ready ? "" : "text-mute"}`}>{c.title}</div>
        {!c.ready && <p className="text-[11px] font-semibold text-warn">Needs {c.blockers.join("; ")}</p>}
        {c.take_with.length > 0 && (
          <p className="text-[11px] text-mute">Taken with {c.take_with.join(", ")}</p>
        )}
        <span className="sr-only">{c.ready ? "Ready" : "Not ready yet"}</span>
      </div>
      <button
        type="button"
        aria-label={`Add ${c.code} to ${target}`}
        title={`Add to ${target}`}
        className="shrink-0 border border-line bg-card px-2 text-base leading-6 hover:border-ink"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onAdd(c.code, c.take_with)}
      >
        +
      </button>
    </li>
  );
}
