"use client";

// "My plan" outside the planner: the signed-in student's latest saved plan, or this browser's
// plan when signed out (the same one the planner opens), with its catalog edition resolved as
// the planner resolves it. Read only: the planner is where plans change.

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { getCatalogs, type Plan } from "./audit";
import { useAuth } from "./auth";
import { withEdition } from "./catalog";
import { loadSaved, SAVED_DEFAULTS, type Saved } from "./storage";
import { getPlan, listPlans } from "./users";

export type StudentPlan = { status: "loading" } | { status: "ready"; plan: Plan; hasContent: boolean };

export const hasContent = (plan: Plan) => plan.terms.length > 0 || (plan.completed?.length ?? 0) > 0;

export function useStudentPlan(): StudentPlan {
  const { status, token } = useAuth();
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const [loaded, setLoaded] = useState<{ token: string; saved: Saved } | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    listPlans(token)
      .then(async ([first]) =>
        first ? { ...SAVED_DEFAULTS, ...(await getPlan<Partial<Saved>>(token, first.id)).data } : SAVED_DEFAULTS,
      )
      .then((saved) => live && setLoaded({ token, saved: saved as Saved }))
      .catch(() => live && setLoaded({ token, saved: SAVED_DEFAULTS }));
    return () => {
      live = false;
    };
  }, [token]);

  let saved: Saved | null = null;
  if (status === "anonymous") saved = loadSaved();
  else if (status === "signed-in" && loaded?.token === token) saved = loaded.saved;
  // The edition comes from the catalogs; without them the plan would be checked as the oldest.
  if (!saved || (!catalogs.data && !catalogs.isError)) return { status: "loading" };
  const plan = withEdition(saved.plan, saved.start, catalogs.data);
  return { status: "ready", plan, hasContent: hasContent(plan) };
}
