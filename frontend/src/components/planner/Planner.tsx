"use client";

import {
  DndContext,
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
  generatePlan,
  getCourses,
  getDegrees,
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
  termKey,
  termLabel,
} from "@/lib/plan";
import RequirementsPanel from "./RequirementsPanel";
import SetupBar from "./SetupBar";
import SummaryPanel from "./SummaryPanel";
import TermColumn from "./TermColumn";
import WhatIfPanel from "./WhatIfPanel";

const PROGRAM = "BSCSC";
const STORAGE_KEY = "lumen.planner.v1";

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

export default function Planner() {
  const [initial] = useState(loadSaved);
  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [start, setStart] = useState<TermRef>(initial.start);
  const [allowSummer, setAllowSummer] = useState(initial.allowSummer);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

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

  const checkedPlan = useDebounced(plan, 300);
  const validation = useQuery({
    queryKey: ["validate", checkedPlan],
    queryFn: () => validatePlan(checkedPlan),
    placeholderData: keepPreviousData,
  });

  const applyResult = (result: PlanResult, verb: string) => {
    if (result.plan) {
      setPlan(result.plan);
      // Changes are relative to the plan sent in, so they only mean something for a repair.
      const moved = verb === "Plan repaired" ? result.changes.length : 0;
      setNotice({
        kind: "ok",
        text: `${verb} (${result.status})${moved ? `, ${moved} change${moved > 1 ? "s" : ""}` : ""}.`,
      });
    } else {
      setNotice({ kind: "error", text: result.message ?? `No plan found (${result.status}).` });
    }
  };
  const onError = (e: Error) => setNotice({ kind: "error", text: e.message });
  const options = { start, allow_summer: allowSummer };

  const generate = useMutation({
    mutationFn: () => generatePlan(plan, options),
    onSuccess: (r) => applyResult(r, "Plan generated"),
    onError,
  });
  const repair = useMutation({
    mutationFn: () => repairPlan(plan, plan.terms.length ? { allow_summer: allowSummer } : options),
    onSuccess: (r) => applyResult(r, "Plan repaired"),
    onError,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  // Screen-reader announcements in words rather than dnd-kit's raw ids.
  const describe = (id: string | number) => {
    const t = plan.terms.find((t) => termKey(t) === String(id));
    return t ? termLabel(t) : "no term";
  };
  const courseOf = (data: unknown) => (data as { code?: string } | undefined)?.code ?? "course";
  const announcements = {
    onDragStart: ({ active }: DragStartEvent) => `Picked up ${courseOf(active.data.current)}.`,
    onDragOver: ({ active, over }: DragOverEvent) =>
      `${courseOf(active.data.current)} is over ${over ? describe(over.id) : "no term"}.`,
    onDragEnd: ({ active, over }: DragEndEvent) =>
      over
        ? `${courseOf(active.data.current)} moved to ${describe(over.id)}.`
        : `${courseOf(active.data.current)} dropped outside the plan; nothing changed.`,
    onDragCancel: ({ active }: DragCancelEvent) =>
      `Moving ${courseOf(active.data.current)} was cancelled.`,
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const data = active.data.current as { code: string; from: string } | undefined;
    if (!data || !over) return;
    setPlan((p) => moveCourse(p, data.code, data.from, String(over.id)));
  };

  const result = validation.data;
  const busy = generate.isPending || repair.isPending;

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

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-[1400px] items-baseline gap-3 px-4 py-3">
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
        onGenerate={() => {
          setNotice(null);
          generate.mutate();
        }}
        onRepair={() => {
          setNotice(null);
          repair.mutate();
        }}
        onAddTerm={() => setPlan((p) => appendTerm(p, start, allowSummer))}
        onClear={() => setPlan((p) => ({ ...p, terms: [] }))}
      />

      {notice && (
        <div className="mx-auto w-full max-w-[1400px] px-4 pt-3">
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

      <div className="mx-auto grid w-full max-w-[1400px] flex-1 gap-4 p-4 lg:grid-cols-[1fr_340px]">
        <section aria-label="Planned terms">
          {plan.terms.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted">
              No terms yet. Pick a specialization and placements, then{" "}
              <strong>Generate plan</strong>, or <strong>Add term</strong> to build one by hand.
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              onDragEnd={onDragEnd}
              accessibility={{ announcements }}
            >
              <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
                {plan.terms.map((t) => {
                  const key = termKey(t);
                  return (
                    <TermColumn
                      key={key}
                      term={t}
                      catalog={catalog}
                      issues={result?.issues ?? []}
                      onAdd={(code) => setPlan((p) => addCourse(p, key, code))}
                      onRemove={(code) => setPlan((p) => removeCourse(p, key, code))}
                      onRemoveTerm={() => setPlan((p) => removeTerm(p, key))}
                    />
                  );
                })}
              </div>
            </DndContext>
          )}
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
                setNotice({ kind: "ok", text: "Scenario applied to the plan." });
              }}
            />
          )}
          {result && <RequirementsPanel groups={result.requirements} />}
        </aside>
      </div>
    </div>
  );
}
