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
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  getCatalogs,
  getCourses,
  getNeeded,
  repairPlan,
  validatePlan,
  type Plan,
  type PlanResult,
  type Term,
  type TermRef,
} from "@/lib/audit";
import {
  addCourse,
  appendTerm,
  availableIntersessions,
  compareTerms,
  ensureTerm,
  takenSemesters,
  moveCourse,
  nonDegreeEarned,
  removeCourse,
  removeTerm,
  termCredits,
  TERM_TITLES,
  termKey,
  termLabel,
} from "@/lib/plan";
import { Enter } from "@/components/motion/Enter";
import CompletedColumn from "./CompletedColumn";
import TranscriptImport from "./TranscriptImport";
import AlternatesBox from "./AlternatesBox";
import Fold from "./Fold";
import GpaPanel from "./GpaPanel";
import { nextSemester } from "@/lib/clearance";
import { cumulative, formatGpa, gpaOf, semesterGpas, roundGpa } from "@/lib/gpa";
import { earnsCredit } from "@/lib/grades";
import { prefersReducedMotion } from "@/lib/motion";
import { useAuth } from "@/lib/auth";
import { buildSheet, exportBlocker } from "@/lib/export/degreePlan";
import { languageInsteadOfFrench, LANGUAGE_PLACEMENT, withLanguagePlacement } from "@/lib/bac";
import { academicYearStart, editionForEntry, planEdition } from "@/lib/catalog";
import { inCategory, NONE } from "@/lib/areas";
import { type Saved } from "@/lib/storage";
import AdvisorPanel from "./AdvisorPanel";
import CategoryBar from "./CategoryBar";
import NeededPanel from "./NeededPanel";
import SaveNote, { type SaveStatus } from "./SaveNote";
import RequirementsPanel from "./RequirementsPanel";
import SetupBar from "./SetupBar";
import PlannerHero from "./PlannerHero";
import PlanReviewBar from "./PlanReviewBar";
import RetakeNotice from "./RetakeNotice";
import TakenColumn from "./TakenColumn";
import TermColumn from "./TermColumn";
import WhatIfPanel from "./WhatIfPanel";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";

gsap.registerPlugin(Flip);

// A semester below this many credits is still being filled (summer sessions are shorter).
// Credits that fill a semester; an intersession (one course) is never picked as the default target.
const FULL: Record<Term, number> = { fall: 12, spring: 12, summer: 6, winter: 0, summer_start: 0, summer_end: 0 };

const TOOLS = [
  { id: "needed", label: "Still needed" },
  { id: "requirements", label: "Requirements" },
  { id: "whatif", label: "What-If" },
  { id: "gpa", label: "GPA" },
  { id: "advisor", label: "Ask Lumen" },
] as const;
type Tool = (typeof TOOLS)[number]["id"];

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

// The stored plan with the edition filled in; the same object until either changes.
function useWithEdition(stored: Plan, catalogYear: string | undefined): Plan {
  return useMemo(() => ({ ...stored, catalog_year: catalogYear }), [stored, catalogYear]);
}

type DragData = { code: string; from: string | null; takeWith?: string[] };

interface PlannerProps {
  initial: Saved;
  onChange: (state: Saved) => void;
  saveStatus: SaveStatus;
}

export default function Planner({ initial, onChange, saveStatus }: PlannerProps) {
  const ask = useConfirm();
  const [stored, setPlan] = useState<Plan>(initial.plan);
  const [start, setStart] = useState<TermRef>(initial.start);
  const [allowSummer, setAllowSummer] = useState(initial.allowSummer);
  const [alternates, setAlternates] = useState(initial.alternates);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [chosenTarget, setChosenTarget] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<{ key: string; codes: string[] } | null>(null);
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [focus, setFocus] = useState<string | null>(null); // category picked in the category bar
  // The setup page asks for the degree, schedule and placements, so Plan settings is not shown here.
  // `?testing=1` brings it back, which makes it quicker to set up a plan when testing.
  const [testing] = useState(() => new URLSearchParams(window.location.search).get("testing") === "1");
  const [tool, setTool] = useState<Tool>(
    () => TOOLS.find((t) => t.id === new URLSearchParams(window.location.search).get("tool"))?.id ?? "needed",
  );

  // The menu's "Ask Lumen" link opens this page with ?tool=advisor, also when already here.
  const toolParam = useSearchParams().get("tool");
  const [seenToolParam, setSeenToolParam] = useState(toolParam);
  if (toolParam !== seenToolParam) {
    setSeenToolParam(toolParam);
    const wanted = TOOLS.find((t) => t.id === toolParam);
    if (wanted) setTool(wanted.id);
  }

  useEffect(
    () => onChange({ plan: stored, start, allowSummer, ...(alternates ? { alternates } : {}) }),
    [stored, start, allowSummer, alternates, onChange],
  );

  // The catalog edition whose rules apply: the plan's own choice; a plan saved before editions
  // existed (no key at all) is the oldest; a fresh plan (null) follows the first semester,
  // read as the year the student entered.
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const entry = catalogs.data ? editionForEntry(catalogs.data, academicYearStart(start)) : null;
  const catalogYear = planEdition(stored, start, catalogs.data);
  // Everything sent to the audit service carries the edition.
  const plan = useWithEdition(stored, catalogYear);
  const edition = catalogs.data?.find((c) => c.year === catalogYear);

  // Whether a language course may replace French follows the profile's bac and, for a French
  // bac, the edition (A45); the plan carries it as a placement.
  const { user } = useAuth();
  const synced = catalogYear ? withLanguagePlacement(stored, languageInsteadOfFrench(user?.bac, catalogYear)) : stored;
  if (synced !== stored) setPlan(synced);

  const courses = useQuery({
    queryKey: ["courses", catalogYear],
    queryFn: () => getCourses(catalogYear),
    enabled: !!catalogYear,
  });
  const catalog = useMemo(
    () => new Map((courses.data ?? []).map((c) => [c.code, c])),
    [courses.data],
  );
  const degree = edition?.degrees.find((d) => d.code === plan.program);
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
    enabled: !!checkedPlan.catalog_year,
    placeholderData: keepPreviousData,
  });
  const targetRef = target ? { term: target.term, year: target.year } : null;
  const needed = useQuery({
    queryKey: ["needed", checkedPlan, targetRef],
    queryFn: () => getNeeded(checkedPlan, targetRef),
    enabled: targetRef !== null && !!checkedPlan.catalog_year,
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
      const fixed = result.plan;
      withFlip(() => setPlan(fixed));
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

  // GSAP Flip: record where every course is, apply the change, then glide each course
  // from its old spot to its new one (new ones fade in). Drags skip this.
  const flipState = useRef<Flip.FlipState | null>(null);
  const withFlip = (change: () => void) => {
    if (!prefersReducedMotion()) flipState.current = Flip.getState("[data-flip-id]");
    change();
  };
  useLayoutEffect(() => {
    const state = flipState.current;
    if (!state) return;
    flipState.current = null;
    Flip.from(state, {
      targets: "[data-flip-id]",
      duration: 0.6,
      ease: "power3.inOut",
      stagger: 0.015,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" }),
    });
  }, [plan]);

  const addTo = (key: string, codes: string[]) =>
    withFlip(() => setPlan((p) => codes.reduce((acc, code) => addCourse(acc, key, code), p)));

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
  // The degree-plan PDF, once the plan reaches graduation; the name and student ID come from the account.
  const exportReason = degree ? exportBlocker(result, degree.min_credits) : "Choose a program first";
  const exportPlan = async () => {
    if (!result || !degree || exportReason) return;
    const { downloadSheet } = await import("@/lib/export/pdf");
    await downloadSheet(
      buildSheet({ plan, result, degree, catalog, name: user?.name ?? "", studentId: user?.student_id }),
    );
  };
  const busy = repair.isPending || suggest.isPending;

  if (courses.isError || catalogs.isError) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20">
        <p className="eyebrow">Degree Planner</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">
          Lumen can’t reach the audit service
        </h1>
        <p className="mt-4 text-mute">
          Start it with <code>make audit-dev</code> (or <code>make up</code>) and reload this page.
        </p>
      </main>
    );
  }

  // A different edition may not have the program (or specialization) the plan is set to.
  const changeCatalog = (year: string) =>
    setPlan((p) => {
      const programs = catalogs.data?.find((c) => c.year === year)?.degrees ?? [];
      const keep = programs.some((d) => d.code === p.program);
      return {
        ...p,
        catalog_year: year,
        program: keep ? p.program : (programs[0]?.code ?? p.program),
        specialization: keep ? p.specialization : null,
      };
    });
  const clearPlan = async () => {
    // Start over: planned semesters, completed courses (an imported transcript too),
    // specialization and placements all go. The catalog, program and setup choices stay.
    const sure = await ask({
      title: "Clear the whole plan?",
      message: "This removes the planned semesters and the completed courses, an imported transcript included. It cannot be undone.",
      confirmLabel: "Clear plan",
      destructive: true,
    });
    if (!sure) return;
    setSuggestions(null);
    setChosenTarget(null);
    setNotice(null);
    setPlan((p) => ({
      program: p.program,
      catalog_year: p.catalog_year,
      specialization: null,
      minor: null,
      // The language placement comes from the profile, not from this plan's setup.
      placements: (p.placements ?? []).filter((x) => x === LANGUAGE_PLACEMENT),
      completed: [],
      terms: [],
    }));
  };
  const addSemester = () => setPlan((p) => appendTerm(p, start, allowSummer));
  const specTitle = degree?.specializations.find((s) => s.code === plan.specialization)?.title;

  const setupBar = (
    <SetupBar
      plan={plan}
      catalogs={catalogs.data ?? []}
      catalogYear={catalogYear}
      programs={edition?.degrees ?? []}
      specializationLabel={degree?.specialization_label ?? "Specialization"}
      entryNote={stored.catalog_year === null && entry && !entry.exact ? entryNote(start, entry.year) : null}
      onCatalogChange={changeCatalog}
      onProgramChange={(code) => setPlan((p) => ({ ...p, program: code, specialization: null, minor: null }))}
      specializations={degree?.specializations ?? []}
      degree={degree}
      start={start}
      allowSummer={allowSummer}
      onPlanChange={setPlan}
      onStartChange={(next) => {
        // Moving the first semester must not silently change the rules: pin the edition first.
        setPlan((p) => (p.catalog_year === null ? { ...p, catalog_year: catalogYear } : p));
        setStart(next);
      }}
      onAllowSummerChange={setAllowSummer}
      onClear={clearPlan}
    />
  );

  const importedPlan = (next: Plan, text: string) => {
    withFlip(() => setPlan(next));
    setNotice({ kind: "ok", text });
  };

  const completedColumn = (
    <CompletedColumn
      plan={plan}
      catalog={catalog}
      issues={result?.issues ?? []}
      onChange={(completed) => withFlip(() => setPlan((p) => ({ ...p, completed })))}
      allowSummer={allowSummer}
      onImport={importedPlan}
    />
  );
  const completedCredits = (plan.completed ?? [])
    .filter((c) => earnsCredit(c.grade))
    .reduce((n, c) => n + (catalog.get(c.course)?.credits ?? 0), 0);

  // GPA of each taken semester and so far, from the completed grades (A62).
  const gpas = semesterGpas(plan, catalog);
  const cgpa = gpaOf(cumulative(plan, catalog));

  // The next semester takes alternates for the pre-registration form (A63); alternates kept for
  // another semester are not shown.
  const upcoming = nextSemester(stored);
  const upcomingKey = upcoming ? termKey(upcoming) : null;
  const alternatesNow =
    alternates && upcoming && alternates.term === upcoming.term && alternates.year === upcoming.year ? alternates.courses : [];

  // One semester's cards: taken (with grades) and/or planned; `part` picks one of them.
  const renderTerm = (ref: TermRef, part: "both" | "taken" | "planned" = "both") => {
    const key = termKey(ref);
    const t = part === "taken" ? undefined : plan.terms.find((p) => termKey(p) === key);
    const done = part === "planned" ? undefined : taken.find((d) => termKey(d) === key);
    return (
      <Fragment key={key}>
        {done && (
          <TakenColumn
            semester={done}
            gpa={gpas.get(key)}
            areaOf={areaOf}
            focus={focus}
            catalog={catalog}
            issues={result?.issues ?? []}
            onGrade={(course, grade) =>
              setPlan((p) => ({
                ...p,
                completed: (p.completed ?? []).map((c) => (c.course === course ? { ...c, grade } : c)),
              }))
            }
            onRemove={(course) =>
              withFlip(() =>
                setPlan((p) => ({
                  ...p,
                  completed: (p.completed ?? []).filter((c) => c.course !== course),
                })),
              )
            }
          />
        )}
        {t && (
      <TermColumn
        key={key}
        term={t}
        catalog={catalog}
        issues={result?.issues ?? []}
        areaOf={areaOf}
        focus={focus}
        isLast={t === plan.terms.at(-1)}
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
        onRemove={(code) => withFlip(() => setPlan((p) => removeCourse(p, key, code)))}
        onRemoveTerm={() => withFlip(() => setPlan((p) => removeTerm(p, key)))}
        extra={
          key === upcomingKey ? (
            <AlternatesBox
              plan={plan}
              semester={t}
              catalog={catalog}
              alternates={alternatesNow}
              onChange={(courses) => setAlternates({ term: t.term, year: t.year, courses })}
            />
          ) : undefined
        }
      />
        )}
      </Fragment>
    );
  };

  // Course -> requirement area tag, from how the audit allocated each course.
  const areaOf = new Map(
    (result?.requirements ?? []).flatMap((g) => g.courses.map((c) => [c, g.area] as const)),
  );
  // The category bar: courses of the plan (taken or planned) that count toward no requirement.
  const extraCount = new Set(
    [...plan.terms.flatMap((t) => t.courses), ...(plan.completed ?? []).map((c) => c.course)].filter(
      (c) => !areaOf.has(c),
    ),
  ).size;
  // Plan-wide notices (load, missing specialization); unmet requirements live in the
  // hero bar and the Requirements tab, course problems on their rows.
  const progressCodes = new Set(["REQUIREMENT_UNMET", "CREDITS_SHORT"]);
  const general = (result?.issues ?? []).filter(
    (i) => !i.course && !i.term && i.severity !== "info" && !progressCodes.has(i.code),
  );
  // History and plan on one timeline: the semesters already taken, then the planned ones.
  const taken = takenSemesters(plan.completed, plan.earlier_attempts);
  const years = groupByYear([...plan.terms, ...taken]);

  return (
    <main className="w-full flex-1">
      <PlannerHero
        plan={plan}
        result={result}
        minCredits={degree?.min_credits}
        specialization={specTitle}
        nonDegree={nonDegreeEarned(plan, catalog)}
        checking={validation.isFetching}
        error={validation.error}
        busy={busy}
        fixing={repair.isPending}
        onClear={clearPlan}
        importButton={<TranscriptImport variant="hero" plan={plan} catalog={catalog} onImport={importedPlan} allowSummer={allowSummer} />}
        exportReason={exportReason}
        onExport={exportPlan}
        gpa={cgpa === null ? null : roundGpa(cgpa)}
        review={
          <PlanReviewBar
            state={{ plan: stored, start, allowSummer, ...(alternates ? { alternates } : {}) }}
            plan={stored}
            earnedCredits={result?.earned_credits}
            readyReason={exportReason}
            catalog={catalog}
          />
        }
        onFix={() => {
          setNotice(null);
          repair.mutate();
        }}
      />

      <div className="mx-auto max-w-[1500px] px-5 pb-16 md:px-8">
      {testing ? (
        <div className="border-b border-line py-6">
          <Fold
            label="Plan settings"
            note={<SaveNote status={saveStatus} />}
            summary={[
              degree?.title ?? plan.program,
              specTitle ?? `no ${(degree?.specialization_label ?? "specialization").toLowerCase()} yet`,
              plan.minor ? `minor ${plan.minor}` : null,
              `${catalogYear ?? "?"} catalog`,
              `starts ${termLabel(start)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            defaultOpen={plan.terms.length === 0 && !plan.completed?.length}
          >
            {setupBar}
          </Fold>
        </div>
      ) : (
        <div className="flex justify-end border-b border-line py-3">
          <SaveNote status={saveStatus} />
        </div>
      )}

      {general.length > 0 && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 pt-4 text-xs">
          {general.map((i, n) => (
            <span key={n} className={i.severity === "error" ? "text-danger" : "text-warn"}>
              {i.message}
            </span>
          ))}
        </div>
      )}

      {notice && (
        <p
          role="status"
          className={`mt-4 border px-4 py-3 text-sm ${
            notice.kind === "ok"
              ? "border-ok-line bg-ok-soft text-ok"
              : "border-danger-line bg-danger-soft text-danger"
          }`}
        >
          {notice.text}
        </p>
      )}

      <RetakeNotice plan={plan} catalog={catalog} />

      {result && (
        <CategoryBar groups={result.requirements} extra={extraCount} focus={focus} onFocus={setFocus} />
      )}

      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setDragging(active.data.current as DragData)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{ announcements }}
      >
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_384px]">
          {/* Fades only: a moving ancestor would throw off dragging and the course animations. */}
          <Enter as="section" from="fade" step={5} aria-label="Planned semesters" className="flex flex-col">
            <YearRow label="Completed" wide>
              <SectionLine
                label="Completed courses"
                summary={
                  plan.completed?.length
                    ? `${plan.completed.length} courses · ${completedCredits} SCH${taken.length ? ", shown in the semesters they were taken" : ""}`
                    : "none yet. Add them one by one or import your transcript."
                }
              />
              {completedColumn}
            </YearRow>
            {plan.terms.length === 0 && taken.length === 0 && (
              <YearRow label="Year 1">
                <div className="flex flex-col justify-center rounded-[var(--radius-card)] border border-dashed border-ink/30 p-8">
                  <p className="eyebrow">Start here</p>
                  <p className="mt-3 text-sm leading-relaxed text-mute">
                    Record any completed courses, then add the next semester and fill it from <strong className="text-ink">Still needed</strong>.
                  </p>
                  <Button className="mt-6 self-start" onClick={addSemester}>
                    Add {termLabel(start)}
                  </Button>
                </div>
              </YearRow>
            )}
            {years.map((y, yi) => {
              const label = `Year ${yi + 1}`;
              const sub = `${y.year}–${String(y.year + 1).slice(2)}`;
              // Taken semesters fold into one line per year; planned ones stay open.
              const isTaken = (r: TermRef) => taken.some((d) => termKey(d) === termKey(r));
              const past = y.terms.filter(isTaken);
              if (past.length) {
                const entries = taken.filter((d) => past.some((r) => termKey(r) === termKey(d))).flatMap((d) => d.entries);
                const credits = entries.filter((c) => earnsCredit(c.grade)).reduce((n, c) => n + (catalog.get(c.course)?.credits ?? 0), 0);
                const grid = "grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3";
                const planned = y.terms.filter((r) => !isTaken(r) || plan.terms.some((p) => termKey(p) === termKey(r)));
                return (
                  <YearRow key={y.year} label={label} sub={sub} wide>
                    <SectionLine
                      label="Taken"
                      summary={`${past
                        .map((r) => {
                          const g = gpas.get(termKey(r));
                          return g === undefined || g === null ? termLabel(r) : `${termLabel(r)} (GPA ${formatGpa(g)})`;
                        })
                        .join(", ")} · ${entries.length} courses · ${credits} SCH${
                        focus
                          ? ` · ${entries.filter((c) => inCategory(areaOf.get(c.course), focus)).length} ${
                              focus === NONE ? "counting toward nothing" : `in ${focus}`
                            }`
                          : ""
                      }`}
                    />
                    <div className={grid}>{past.map((r) => renderTerm(r, "taken"))}</div>
                    {planned.length > 0 && <div className={`mt-5 ${grid}`}>{planned.map((r) => renderTerm(r, "planned"))}</div>}
                  </YearRow>
                );
              }
              return (
                <YearRow key={y.year} label={label} sub={sub}>
                  {y.terms.map((r) => renderTerm(r))}
                </YearRow>
              );
            })}
            {(plan.terms.length > 0 || taken.length > 0) && (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
                <Button variant="gold" text="Add semester" onClick={addSemester} />
                <AddIntersession
                  options={availableIntersessions([...plan.terms, ...taken])}
                  onAdd={(ref) => setPlan((p) => ensureTerm(p, ref))}
                />
              </div>
            )}
            <datalist id="lumen-courses">
              {(courses.data ?? []).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.title}
                </option>
              ))}
            </datalist>
          </Enter>

          <Enter as="aside" from="fade" step={7} className="card flex flex-col lg:sticky lg:top-[74px] lg:max-h-[calc(100vh-90px)]">
            {/* Five tabs fit the panel on wide screens; on a phone the row scrolls sideways. shrink-0: a long
                panel must not squeeze the bar and clip the tab text. */}
            <div role="tablist" aria-label="Planning tools" className="flex shrink-0 overflow-x-auto border-b border-line" data-lenis-prevent>
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tool === t.id}
                  aria-controls={`panel-${t.id}`}
                  className={`flex-1 whitespace-nowrap px-2 py-3.5 text-[13px] font-medium transition-colors ${
                    tool === t.id ? "bg-ink text-paper" : "text-mute hover:text-ink"
                  }`}
                  onClick={() => setTool(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {/* Panels stay mounted so a half-built What-If or a search survives tab switches. */}
            <div role="tabpanel" id="panel-needed" aria-labelledby="tab-needed" hidden={tool !== "needed"} className={tool === "needed" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <NeededPanel
                needed={needed.data}
                loading={needed.isFetching}
                error={needed.error}
                semesters={plan.terms}
                targetKey={targetKey}
                onTargetChange={setChosenTarget}
                onAdd={(code, takeWith) => targetKey && addTo(targetKey, [code, ...takeWith])}
              />
            </div>
            <div role="tabpanel" id="panel-requirements" aria-labelledby="tab-requirements" hidden={tool !== "requirements"} className={tool === "requirements" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <RequirementsPanel groups={result?.requirements} />
            </div>
            <div role="tabpanel" id="panel-whatif" aria-labelledby="tab-whatif" hidden={tool !== "whatif"} className={tool === "whatif" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              {plan.terms.length > 0 ? (
                <WhatIfPanel
                  plan={plan}
                  catalog={catalog}
                  specializations={degree?.specializations ?? []}
                  allowSummer={allowSummer}
                  onApply={(next) => {
                    withFlip(() => setPlan(next));
                    setTool("needed");
                    setNotice({ kind: "ok", text: "Scenario applied. Plan what is still needed from the list." });
                  }}
                />
              ) : (
                <p className="p-5 text-sm text-mute">Add a semester to try What-If scenarios.</p>
              )}
            </div>
            <div role="tabpanel" id="panel-gpa" aria-labelledby="tab-gpa" hidden={tool !== "gpa"} className={tool === "gpa" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <GpaPanel plan={plan} catalog={catalog} />
            </div>
            <div role="tabpanel" id="panel-advisor" aria-labelledby="tab-advisor" hidden={tool !== "advisor"} className={tool === "advisor" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <AdvisorPanel
                plan={plan}
                semesters={plan.terms}
                targetKey={targetKey}
                onTargetChange={setChosenTarget}
                onAdd={(codes) => targetKey && addTo(targetKey, codes)}
              />
            </div>
          </Enter>
        </div>
        {/* Drawn above everything, so a course dragged out of the scrolling list stays visible. */}
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="w-56 cursor-grabbing rounded-[var(--radius-ctl)] border border-ink bg-card px-4 py-3 shadow-[var(--shadow-card)]">
              <div className="flex items-baseline justify-between gap-2 text-[11px] tracking-wide text-mute">
                <span className="text-ink">{dragging.code}</span>
                <span>{catalog.get(dragging.code)?.credits ?? "?"} SCH</span>
              </div>
              <p className="truncate text-sm">{catalog.get(dragging.code)?.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      </div>
    </main>
  );
}

const entryNote = (start: TermRef, edition: string) =>
  `Entry year ${academicYearStart(start)} has no catalog of its own; the ${edition} catalog is used.`;

function termKeyOrNull(t: TermRef | undefined): string | null {
  return t ? termKey(t) : null;
}

// Academic years: a fall semester starts one; the following spring and summer belong to it.
// Every semester that has a card (taken or planned) appears once, oldest year first.
function groupByYear(refs: TermRef[]) {
  const unique = new Map(refs.map((r) => [termKey(r), { term: r.term, year: r.year }]));
  const years: { year: number; terms: TermRef[] }[] = [];
  for (const t of [...unique.values()].sort(compareTerms)) {
    const year = t.term === "fall" ? t.year : t.year - 1;
    const row = years.find((y) => y.year === year);
    if (row) row.terms.push(t);
    else years.push({ year, terms: [t] });
  }
  return years;
}

// One academic year: its name beside its semesters.
// A line naming a section of the plan (completed courses, a year already taken) above its cards.
function SectionLine({ label, summary }: { label: string; summary: string }) {
  return (
    <p className="mb-4 text-sm text-mute">
      <span className="font-semibold text-ink">{label}</span>
      <span> · {summary}</span>
    </p>
  );
}

function YearRow({
  label,
  sub,
  children,
  wide = false,
}: {
  label: string;
  sub?: string;
  children: React.ReactNode;
  wide?: boolean; // one full-width child (a folded line) instead of a grid of semesters
}) {
  return (
    <div className="grid gap-4 border-b border-line py-8 first:pt-6 md:grid-cols-[170px_1fr]">
      <div className="flex items-baseline gap-3 md:block">
        <h2 className="font-display text-xl font-semibold tracking-[-0.01em]">{label}</h2>
        {sub && <p className="text-sm text-mute md:mt-1">{sub}</p>}
      </div>
      {wide ? (
        <div>{children}</div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3">{children}</div>
      )}
    </div>
  );
}

const WHEN: Record<string, string> = { winter: "January", summer_start: "late May", summer_end: "late August" };

// Adds one of the intersessions that fit the plan's dates: one course each, in good academic standing.
function AddIntersession({ options, onAdd }: { options: TermRef[]; onAdd: (ref: TermRef) => void }) {
  const [chosen, setChosen] = useState("");
  if (options.length === 0) return null;
  const ref = options.find((o) => termKey(o) === chosen) ?? options[0];
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Intersession"
        className="field"
        value={termKey(ref)}
        onChange={(e) => setChosen(e.target.value)}
      >
        {options.map((o) => (
          <option key={termKey(o)} value={termKey(o)}>
            {TERM_TITLES[o.term]} {o.year}, {WHEN[o.term]}
          </option>
        ))}
      </select>
      <Button variant="outline" text="Add intersession" onClick={() => onAdd(ref)} />
    </div>
  );
}
