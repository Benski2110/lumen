"use client";

// Profile's "Academic information": the baccalaureate and the same Degree, Schedule and Placements
// cards as the setup page, on the saved plan, so a student can change their major (or catalog,
// specialization, minor, first semester, placements) after setup. Saved with a button, into the
// plan the planner opens.

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import PlanSettings from "@/components/setup/PlanSettings";
import { EclipseButton } from "@/components/ui/EclipseButton";
import { getCatalogs, type Plan, type TermRef } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { languageInsteadOfFrench, withLanguagePlacement } from "@/lib/bac";
import { planEdition } from "@/lib/catalog";
import { SAVED_DEFAULTS, type Saved } from "@/lib/storage";
import { createPlan, getPlan, listPlans, replacePlan } from "@/lib/users";

import BacPicker from "./BacPicker";

const PLAN_NAME = "My plan"; // as in PlannerApp

interface Loaded {
  id: string | null;
  name: string;
  saved: Saved;
}

export default function AcademicInfo({ token, onSaved }: { token: string; onSaved: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listPlans(token)
      .then(async ([first]): Promise<Loaded> => {
        if (!first) return { id: null, name: PLAN_NAME, saved: SAVED_DEFAULTS };
        const record = await getPlan<Partial<Saved>>(token, first.id);
        return { id: record.id, name: first.name, saved: { ...SAVED_DEFAULTS, ...record.data } as Saved };
      })
      .then((l) => live && setLoaded(l))
      .catch((e: Error) => live && setFailed(e.message));
    return () => {
      live = false;
    };
  }, [token]);

  return (
    <section aria-labelledby="academic-h" className="flex flex-col gap-6 md:col-span-2">
      <div>
        <h2 id="academic-h" className="eyebrow">
          Academic information
        </h2>
        <p className="mt-3 max-w-2xl text-sm text-mute">
          Your baccalaureate, degree, schedule and placements. Lumen checks your plan against the rules they point to.
        </p>
      </div>
      <BacPicker className="card p-6 md:p-8" />
      {failed ? (
        <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          Your degree could not be loaded: {failed}
        </p>
      ) : loaded ? (
        <Form token={token} loaded={loaded} onSaved={onSaved} />
      ) : (
        <p className="text-sm text-mute">Loading…</p>
      )}
    </section>
  );
}

function Form({ token, loaded, onSaved }: { token: string; loaded: Loaded; onSaved: () => void }) {
  const { user } = useAuth();
  const [plan, setPlanState] = useState<Plan>(loaded.saved.plan);
  const [start, setStartState] = useState<TermRef>(loaded.saved.start);
  const [allowSummer, setAllowSummerState] = useState(loaded.saved.allowSummer);
  const [filled, setFilled] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const catalogYear = planEdition(plan, start, catalogs.data);

  const edited = () => {
    setDirty(true);
    setState("idle");
    setError(null);
  };
  const switched = plan.program !== loaded.saved.plan.program;

  const save = async () => {
    setError(null);
    setState("saving");
    try {
      // The edition shown is the one kept, and the French rule follows the bac, as the planner does.
      const pinned = { ...plan, catalog_year: catalogYear };
      const next = catalogYear ? withLanguagePlacement(pinned, languageInsteadOfFrench(user?.bac, catalogYear)) : pinned;
      const data: Saved = { ...loaded.saved, plan: next, start, allowSummer };
      if (loaded.id) await replacePlan(token, loaded.id, loaded.name, data);
      else await createPlan(token, loaded.name, data);
      setDirty(false);
      setState("saved");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  };

  return (
    <>
      <PlanSettings
        plan={plan}
        start={start}
        allowSummer={allowSummer}
        onPlan={(update) => {
          setPlanState(update);
          edited();
        }}
        onStart={(s) => {
          setStartState(s);
          edited();
        }}
        onAllowSummer={(a) => {
          setAllowSummerState(a);
          edited();
        }}
        onFilled={setFilled}
      />
      {switched && (
        <p className="max-w-2xl text-sm text-mute">
          Changing your major keeps the courses you have taken and planned. The ones the new program does not need show
          as &ldquo;Counts toward nothing&rdquo; in the planner, and your mentor sees the change.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <EclipseButton disabled={!dirty || !filled || state === "saving"} onClick={() => void save()}>
          {state === "saving" ? "Saving…" : "Save academic information"}
        </EclipseButton>
        <span role="status" className="text-sm text-mute">
          {state === "saved"
            ? "Saved. The planner now uses it."
            : dirty && !filled
              ? "Fill in all three cards to save."
              : ""}
        </span>
      </div>
      {error && (
        <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}
