"use client";

// The signed-in student's latest saved plan, or this browser's plan when signed out. Read
// only: the planner is where plans change.

import { useEffect, useState } from "react";

import type { Plan } from "./audit";
import { useAuth } from "./auth";
import { loadSaved, type Saved } from "./storage";
import { getPlan, listPlans } from "./users";

export type StudentPlan = { status: "loading" } | { status: "ready"; plan: Plan | null };

const hasContent = (plan: Plan | undefined) =>
  !!plan && (plan.terms.length > 0 || (plan.completed?.length ?? 0) > 0);

export function useStudentPlan(): StudentPlan {
  const { status, token } = useAuth();
  const [loaded, setLoaded] = useState<{ token: string; plan: Plan | null } | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    listPlans(token)
      .then(async ([first]) => (first ? (await getPlan<Partial<Saved>>(token, first.id)).data.plan : undefined))
      .then((plan) => live && setLoaded({ token, plan: hasContent(plan) ? plan! : null }))
      .catch(() => live && setLoaded({ token, plan: null }));
    return () => {
      live = false;
    };
  }, [token]);

  if (status === "loading") return { status: "loading" };
  if (status === "anonymous") {
    const plan = loadSaved().plan;
    return { status: "ready", plan: hasContent(plan) ? plan : null };
  }
  return loaded && loaded.token === token ? { status: "ready", plan: loaded.plan } : { status: "loading" };
}
