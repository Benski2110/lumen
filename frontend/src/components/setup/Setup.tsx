"use client";

// The first-time setup of a new student or mentor, on one page: student ID and baccalaureate, the
// planner's three Plan settings cards, and the transcript (or, for a new student, the courses taken
// in the first semester).
// Everything is required (SetupGate keeps the rest of the site closed until it is done). The answers
// go where they live afterwards, the account and the saved plan, so Profile and Plan settings change
// them later.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import BacPicker from "@/components/auth/BacPicker";
import { Enter, Words } from "@/components/motion/Enter";
import SetupBar from "@/components/planner/SetupBar";
import TranscriptImport from "@/components/planner/TranscriptImport";
import { EclipseButton } from "@/components/ui/EclipseButton";
import { getCatalogs, getCourses, type Plan, type TermRef } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { languageInsteadOfFrench, withLanguagePlacement } from "@/lib/bac";
import { academicYearStart, editionForEntry, planEdition } from "@/lib/catalog";
import { addCourse, compareTerms, ensureTerm, termKey } from "@/lib/plan";
import { clearSaved, loadSaved, SAVED_DEFAULTS, type Saved } from "@/lib/storage";
import { createPlan, getPlan, listPlans, replacePlan, updateMe } from "@/lib/users";

const PLAN_NAME = "My plan"; // as in PlannerApp
const ID_PATTERN = /^\d{4,10}$/;

// The earliest semester of the imported courses: where the plan starts.
function firstTaken(plan: Plan): TermRef | null {
  const terms = (plan.completed ?? []).flatMap((c) => (c.term && c.year ? [{ term: c.term, year: c.year }] : []));
  return terms.sort(compareTerms)[0] ?? null;
}

const Loading = () => <p className="px-8 py-12 text-sm text-mute">Loading…</p>;

// Starts from the plan the account already holds, else from one built in this browser before
// signing up (it moves over, as in PlannerApp).
export default function Setup() {
  const { token, user } = useAuth();
  const router = useRouter();
  const [initial, setInitial] = useState<Saved | null>(null);

  // Finished already (or an advisor): nothing to set up.
  useEffect(() => {
    if (user && user.setup_done !== false) router.replace(user.role === "advisor" ? "/" : "/planner");
  }, [user, router]);

  useEffect(() => {
    if (!token) return;
    let live = true;
    listPlans(token)
      .then(async ([first]) =>
        first ? ({ ...SAVED_DEFAULTS, ...(await getPlan<Partial<Saved>>(token, first.id)).data } as Saved) : loadSaved(),
      )
      .catch(() => loadSaved())
      .then((saved) => live && setInitial(saved));
    return () => {
      live = false;
    };
  }, [token]);

  if (!user || user.setup_done !== false || !initial) return <Loading />;
  return <SetupForm initial={initial} />;
}

function SetupForm({ initial }: { initial: Saved }) {
  const { token, user, setUser } = useAuth();
  const router = useRouter();
  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [start, setStart] = useState<TermRef>(initial.start);
  const [allowSummer, setAllowSummer] = useState(initial.allowSummer);
  const [studentId, setStudentId] = useState(user?.student_id ?? "");
  const [settingsDone, setSettingsDone] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  // "I am a new student": no transcript yet, so the courses of the first semester are asked for.
  const [newStudent, setNewStudent] = useState(false);
  const [firstCourses, setFirstCourses] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [courseError, setCourseError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const catalogYear = planEdition(plan, start, catalogs.data);
  const entry = catalogs.data ? editionForEntry(catalogs.data, academicYearStart(start)) : null;
  const edition = catalogs.data?.find((c) => c.year === catalogYear);
  const degree = edition?.degrees.find((d) => d.code === plan.program);
  const courses = useQuery({
    queryKey: ["courses", catalogYear],
    queryFn: () => getCourses(catalogYear),
    enabled: !!catalogYear,
  });
  const catalog = useMemo(() => new Map((courses.data ?? []).map((c) => [c.code, c])), [courses.data]);
  const onFilled = useCallback((done: boolean) => setSettingsDone(done), []);

  if (!user || !token) return <Loading />;

  // As in the planner: a different edition may not have the program (or specialization) chosen.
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

  const idValid = ID_PATTERN.test(studentId.trim());
  const transcriptDone = imported !== null || (newStudent && firstCourses.length > 0);
  const missing = [
    !idValid && "your student ID",
    !user.bac && "your baccalaureate",
    !settingsDone && "the degree, schedule and placements",
    !transcriptDone && (newStudent ? "the courses you are taking" : "your transcript, or tick \"I am a new student\""),
  ].filter(Boolean) as string[];

  const addFirstCourse = (e: React.FormEvent) => {
    e.preventDefault();
    const code = draft.replace(/\s+/g, "").toUpperCase();
    if (!code) return;
    if (!catalog.has(code)) setCourseError(`${code} is not in the ${catalogYear ?? ""} catalog.`);
    else if (firstCourses.includes(code)) setCourseError(`${code} is already in the list.`);
    else {
      setFirstCourses([...firstCourses, code]);
      setDraft("");
      setCourseError(null);
    }
  };

  const finish = async () => {
    setError(null);
    setBusy(true);
    try {
      // The edition shown is the one kept, and the French rule follows the bac, as the planner does.
      // A new student's courses are the first semester of the plan.
      const withFirst = newStudent
        ? firstCourses.reduce((p, code) => addCourse(p, termKey(start), code), ensureTerm(plan, start))
        : plan;
      const pinned = { ...withFirst, catalog_year: catalogYear };
      const data: Saved = {
        plan: catalogYear ? withLanguagePlacement(pinned, languageInsteadOfFrench(user.bac, catalogYear)) : pinned,
        start,
        allowSummer,
      };
      const [existing] = await listPlans(token);
      if (existing) await replacePlan(token, existing.id, existing.name, data);
      else await createPlan(token, PLAN_NAME, data);
      clearSaved();
      setUser(await updateMe(token, user.name, { student_id: studentId.trim(), setup_done: true }));
      router.replace("/planner");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <Enter as="p" className="eyebrow">
        Set up
      </Enter>
      <Words
        as="h1"
        step={1}
        text="A few things before you plan"
        className="mt-3 font-display text-[clamp(2.2rem,5vw,3.75rem)] font-semibold leading-[1.05] tracking-[-0.025em]"
      />
      <Enter as="p" step={3} className="mt-4 max-w-2xl text-mute">
        Lumen needs these to check your plan against the right rules. You can change any of them later, in your
        profile or in the planner&apos;s Plan settings.
      </Enter>

      <div className="mt-12 flex flex-col gap-6">
        <section aria-labelledby="about-h" className="card grid gap-8 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:p-8">
          <div className="flex flex-col gap-1.5">
            <h2 id="about-h" className="eyebrow">
              About you
            </h2>
            <label className="mt-4 flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">Student ID</span>
              <input
                className="field"
                inputMode="numeric"
                maxLength={10}
                placeholder="e.g. 112233"
                aria-invalid={studentId.trim() !== "" && !idValid}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              />
              <span className="text-xs text-mute">
                {studentId.trim() === "" || idValid ? "Printed on your degree plan; only you and your mentor see it." : "Digits only, as on your AUI card."}
              </span>
            </label>
          </div>
          <BacPicker className="" />
        </section>

        <SetupBar
          plan={plan}
          catalogs={catalogs.data ?? []}
          catalogYear={catalogYear}
          programs={edition?.degrees ?? []}
          specializationLabel={degree?.specialization_label ?? "Specialization"}
          entryNote={
            plan.catalog_year == null && entry && !entry.exact
              ? `Entry year ${academicYearStart(start)} has no catalog of its own; the ${entry.year} catalog is used.`
              : null
          }
          onCatalogChange={changeCatalog}
          onProgramChange={(code) => setPlan((p) => ({ ...p, program: code, specialization: null, minor: null }))}
          specializations={degree?.specializations ?? []}
          degree={degree}
          start={start}
          allowSummer={allowSummer}
          onPlanChange={setPlan}
          onStartChange={setStart}
          onAllowSummerChange={setAllowSummer}
          onComplete={() => {}}
          onFilled={onFilled}
        />

        <section aria-labelledby="transcript-h" className="card p-6 md:p-8">
          <h2 id="transcript-h" className="eyebrow">
            Your transcript
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-mute">
            The courses you have taken and your grades. Download the unofficial transcript from my.aui.ma; it is read
            here in your browser and never uploaded.
          </p>
          {!newStudent &&
            (!user.bac ? (
              <p className="mt-4 text-sm text-warn">Choose your baccalaureate first: it decides how French courses count.</p>
            ) : (
              <TranscriptImport
                plan={plan}
                catalog={catalog}
                allowSummer={allowSummer}
                onImport={(next, message) => {
                  setPlan(next);
                  const first = firstTaken(next);
                  if (first) setStart(first);
                  setImported(message);
                }}
              />
            ))}
          {imported && (
            <p role="status" className="mt-4 border border-ok-line bg-ok-soft px-4 py-3 text-sm text-ok">
              {imported}
            </p>
          )}
          {!imported && (
            <label className="field mt-5 flex w-fit cursor-pointer items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-ink" checked={newStudent} onChange={(e) => setNewStudent(e.target.checked)} />
              I am a new student
            </label>
          )}
          {newStudent && !imported && (
            <div className="mt-5 max-w-2xl">
              <p className="text-[13px] font-medium text-ink">Courses you are taking in your first semester</p>
              <form onSubmit={addFirstCourse} className="mt-2 flex gap-2">
                <input
                  list="setup-courses"
                  aria-label="Add a course"
                  placeholder="Course code, e.g. CSC1401"
                  className="field min-w-0 flex-1"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setCourseError(null);
                  }}
                />
                <EclipseButton type="submit" variant="outline">
                  Add
                </EclipseButton>
              </form>
              {courseError && <p className="mt-1.5 text-xs text-danger">{courseError}</p>}
              <datalist id="setup-courses">
                {(courses.data ?? []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.title}
                  </option>
                ))}
              </datalist>
              {firstCourses.length > 0 && (
                <ul aria-label="First semester courses" className="mt-3 flex flex-col gap-1.5">
                  {firstCourses.map((code) => (
                    <li key={code} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="font-semibold">{code}</span>
                        <span className="ml-2 text-mute">{catalog.get(code)?.title}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${code}`}
                        className="shrink-0 px-1 text-mute hover:text-ink"
                        onClick={() => setFirstCourses(firstCourses.filter((c) => c !== code))}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="mt-10 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-mute" role="status">
          {missing.length ? `Still needed: ${missing.join(", ")}.` : "All set."}
        </p>
        <EclipseButton size="lg" disabled={missing.length > 0 || busy} onClick={() => void finish()}>
          {busy ? "Saving…" : "Start planning"}
        </EclipseButton>
      </div>
      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </main>
  );
}
