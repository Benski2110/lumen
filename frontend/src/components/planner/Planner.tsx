"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import {
  getCourses,
  getDegrees,
  getNeeded,
  repairPlan,
  validatePlan,
  type Plan,
  type PlanResult,
  type TermRef,
} from "@/lib/audit";
import {
  addCourse,
  appendTerm,
  moveCourse,
  removeCourse,
  removeTerm,
  termCredits,
  termKey,
  termLabel,
} from "@/lib/plan";
import CompletedColumn from "./CompletedColumn";
import NeededPanel from "./NeededPanel";
import RequirementsPanel from "./RequirementsPanel";
import SetupBar from "./SetupBar";
import SummaryPanel from "./SummaryPanel";
import TermColumn from "./TermColumn";
import WhatIfPanel from "./WhatIfPanel";

const PROGRAM = "BSCSC";
const STORAGE_KEY = "lumen.planner.v1";
// A semester below this many credits is still being filled (summer sessions are shorter).
const FULL = { fall: 12, spring: 12, summer: 6 };

interface Saved {
  plan: Plan;
  start: TermRef;
  allowSummer: boolean;
}

const DEFAULTS: Saved = {
  plan: { program: PROGRAM, specialization: null, placements: [], terms: [] },
  start: { term: "fall", year: new Date().getFullYear() },
  allowSummer: true,
};

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

type DragData = { code: string; from: string | null; takeWith?: string[] };

export default function Planner() {
  const [initial] = useState(loadSaved);
  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [start, setStart] = useState<TermRef>(initial.start);
  const [allowSummer, setAllowSummer] = useState(initial.allowSummer);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [chosenTarget, setChosenTarget] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<{ key: string; codes: string[] } | null>(null);
  const [dragging, setDragging] = useState<DragData | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ plan, start, allowSummer }));
    } catch {
      // Storage can be unavailable (private mode); the planner still works without it.
    }
  }, [plan, start, allowSummer]);

  const courses = useQuery({ queryKey: ["courses"], queryFn: getCourses });
  const degrees = useQuery({ queryKey: ["degrees"], queryFn: getDegrees });
  const catalog = useMemo(
    () => new Map((courses.data ?? []).map((c) => [c.code, c])),
    [courses.data],
  );
  const degree = degrees.data?.find((d) => d.code === PROGRAM);
  const credits = (code: string) => catalog.get(code)?.credits ?? 0;

  // The semester the "Still needed" list checks readiness for and adds to: the one the
  // mentor picked, else the first semester that is not full yet, else the last.
  const targetKey =
    plan.terms.find((t) => termKey(t) === chosenTarget) !== undefined
      ? chosenTarget
      : termKeyOrNull(
          plan.terms.find((t) => termCredits(t, credits) < FULL[t.term]) ?? plan.terms.at(-1),
        );
  const target = plan.terms.find((t) => termKey(t) === targetKey);

  const checkedPlan = useDebounced(plan, 300);
  const validation = useQuery({
    queryKey: ["validate", checkedPlan],
    queryFn: () => validatePlan(checkedPlan),
    placeholderData: keepPreviousData,
  });
  const targetRef = target ? { term: target.term, year: target.year } : null;
  const needed = useQuery({
    queryKey: ["needed", checkedPlan, targetRef],
    queryFn: () => getNeeded(checkedPlan, targetRef),
    enabled: targetRef !== null,
    placeholderData: keepPreviousData,
  });

  const onError = (e: Error) => setNotice({ kind: "error", text: e.message });

  // Fix errors only: completing the degree is the mentor's job, helped by suggestions.
  const repair = useMutation({
    mutationFn: () => repairPlan(plan, { allow_summer: allowSummer, complete: false }),
    onSuccess: (result) => {
      if (!result.plan) {
        setNotice({ kind: "error", text: result.message ?? "No fix found." });
        return;
      }
      setPlan(result.plan);
      // Say exactly what changed: a fix can move, add or (rarely) remove a course.
      const said = result.changes.map((c) =>
        c.kind === "added"
          ? `added ${c.course} to ${c.after}`
          : c.kind === "removed"
            ? `removed ${c.course} from ${c.before}`
            : `moved ${c.course} from ${c.before} to ${c.after}`,
      );
      setNotice({
        kind: "ok",
        text: said.length ? `Fixed: ${said.join("; ")}.` : "Nothing needed fixing.",
      });
    },
    onError,
  });

  // Suggest courses for one semester: complete the plan with the solver and keep only
  // what it adds to that semester. The mentor accepts or ignores each suggestion.
  const suggest = useMutation<PlanResult, Error, string>({
    mutationFn: () => repairPlan(plan, { allow_summer: allowSummer }),
    onSuccess: (result, key) => {
      const semester = plan.terms.find((t) => termKey(t) === key);
      if (!result.plan || !semester) {
        setSuggestions(null);
        setNotice({ kind: "error", text: result.message ?? "No suggestions found." });
        return;
      }
      const label = termLabel(semester);
      const codes = result.changes
        .filter((c) => c.kind === "added" && c.after === label)
        .map((c) => c.course);
      setSuggestions({ key, codes });
    },
    onError,
  });

  const addTo = (key: string, codes: string[]) =>
    setPlan((p) => codes.reduce((acc, code) => addCourse(acc, key, code), p));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  // Screen-reader announcements in words rather than dnd-kit's raw ids.
  const describe = (id: string | number) => {
    const t = plan.terms.find((t) => termKey(t) === String(id));
    return t ? termLabel(t) : "no semester";
  };
  const courseOf = (data: unknown) => (data as DragData | undefined)?.code ?? "course";
  const announcements = {
    onDragStart: ({ active }: DragStartEvent) => `Picked up ${courseOf(active.data.current)}.`,
    onDragOver: ({ active, over }: DragOverEvent) =>
      `${courseOf(active.data.current)} is over ${over ? describe(over.id) : "no semester"}.`,
    onDragEnd: ({ active, over }: DragEndEvent) =>
      over
        ? `${courseOf(active.data.current)} placed in ${describe(over.id)}.`
        : `${courseOf(active.data.current)} dropped outside the plan; nothing changed.`,
    onDragCancel: ({ active }: DragCancelEvent) =>
      `Moving ${courseOf(active.data.current)} was cancelled.`,
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const data = active.data.current as DragData | undefined;
    if (!data || !over) return;
    const to = String(over.id);
    if (data.from === null) addTo(to, [data.code, ...(data.takeWith ?? [])]);
    else setPlan((p) => moveCourse(p, data.code, data.from!, to));
  };

  const result = validation.data;
  const busy = repair.isPending || suggest.isPending;

  if (courses.isError || degrees.isError) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <h1 className="text-lg font-semibold">Lumen can’t reach the audit service</h1>
        <p className="mt-2 text-sm text-muted">
          Start it with <code className="font-mono">make audit-dev</code> (or{" "}
          <code className="font-mono">make up</code>) and reload this page.
        </p>
      </main>
    );
  }

  const addSemester = () => setPlan((p) => appendTerm(p, start, allowSummer));

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1600px] items-baseline gap-3 px-4 py-3">
          <h1 className="text-lg font-semibold tracking-tight">Lumen</h1>
          <span className="text-sm text-muted">
            {degree?.title ?? "B.Sc. in Computer Science"} · degree planner
          </span>
        </div>
      </header>

      <SetupBar
        plan={plan}
        specializations={degree?.specializations ?? []}
        start={start}
        allowSummer={allowSummer}
        busy={busy}
        onPlanChange={setPlan}
        onStartChange={setStart}
        onAllowSummerChange={setAllowSummer}
        onRepair={() => {
          setNotice(null);
          repair.mutate();
        }}
        onAddSemester={addSemester}
        onClear={() => {
          setSuggestions(null);
          setPlan((p) => ({ ...p, terms: [] }));
        }}
      />

      {notice && (
        <div className="mx-auto w-full max-w-[1600px] px-4 pt-3">
          <p
            role="status"
            className={`rounded-md px-3 py-2 text-sm ${
              notice.kind === "ok" ? "bg-accent-soft text-accent" : "bg-danger-soft text-danger"
            }`}
          >
            {notice.text}
          </p>
        </div>
      )}

      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setDragging(active.data.current as DragData)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{ announcements }}
      >
        <div className="mx-auto grid w-full max-w-[1600px] flex-1 items-start gap-4 p-4 lg:grid-cols-[280px_1fr_320px]">
          {plan.terms.length > 0 ? (
            <NeededPanel
              needed={needed.data}
              loading={needed.isFetching}
              error={needed.error}
              semesters={plan.terms}
              targetKey={targetKey}
              onTargetChange={setChosenTarget}
              onAdd={(code, takeWith) => targetKey && addTo(targetKey, [code, ...takeWith])}
            />
          ) : (
            <div className="hidden lg:block" />
          )}

          <section aria-label="Planned semesters">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
              <CompletedColumn
                plan={plan}
                catalog={catalog}
                issues={result?.issues ?? []}
                onChange={(completed) => setPlan((p) => ({ ...p, completed }))}
              />
              {plan.terms.length === 0 && (
                <div className="col-span-full rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted sm:col-span-2">
                  <p>
                    No semesters yet. Choose a specialization and placements above, record any
                    completed courses, then add the next semester and fill it from the{" "}
                    <strong>Still needed</strong> list.
                  </p>
                  <button
                    type="button"
                    className="mt-4 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:opacity-90"
                    onClick={addSemester}
                  >
                    Add {termLabel(start)}
                  </button>
                </div>
              )}
              {plan.terms.map((t) => {
                const key = termKey(t);
                return (
                  <TermColumn
                    key={key}
                    term={t}
                    catalog={catalog}
                    issues={result?.issues ?? []}
                    isTarget={key === targetKey}
                    suggestions={suggestions?.key === key ? suggestions.codes : null}
                    suggesting={suggest.isPending && suggest.variables === key}
                    onSuggest={() => {
                      setNotice(null);
                      setSuggestions(null);
                      suggest.mutate(key);
                    }}
                    onAcceptSuggestions={(codes) => {
                      addTo(key, codes);
                      const rest = (suggestions?.codes ?? []).filter((c) => !codes.includes(c));
                      setSuggestions(rest.length ? { key, codes: rest } : null);
                    }}
                    onDismissSuggestions={() => setSuggestions(null)}
                    onAdd={(code) => addTo(key, [code])}
                    onRemove={(code) => setPlan((p) => removeCourse(p, key, code))}
                    onRemoveTerm={() => setPlan((p) => removeTerm(p, key))}
                  />
                );
              })}
            </div>
            <datalist id="lumen-courses">
              {(courses.data ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.title}
                </option>
              ))}
            </datalist>
          </section>

          <aside className="flex flex-col gap-4">
            <SummaryPanel
              result={result}
              minCredits={degree?.min_credits}
              checking={validation.isFetching}
              error={validation.error}
            />
            {plan.terms.length > 0 && (
              <WhatIfPanel
                plan={plan}
                catalog={catalog}
                specializations={degree?.specializations ?? []}
                allowSummer={allowSummer}
                onApply={(next) => {
                  setPlan(next);
                  setNotice({ kind: "ok", text: "Scenario applied. Plan what is still needed from the list." });
                }}
              />
            )}
            {result && <RequirementsPanel groups={result.requirements} />}
          </aside>
        </div>
        {/* Drawn above everything, so a course dragged out of the scrolling list stays visible. */}
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="w-52 cursor-grabbing rounded-md border border-accent bg-surface px-2 py-1.5 shadow-lg">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-semibold">{dragging.code}</span>
                <span className="text-[11px] tabular-nums text-muted">
                  {catalog.get(dragging.code)?.credits ?? "?"} SCH
                </span>
              </div>
              <p className="truncate text-xs text-muted">{catalog.get(dragging.code)?.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function termKeyOrNull(t: TermRef | undefined): string | null {
  return t ? termKey(t) : null;
}
