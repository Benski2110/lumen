"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";
import { clearSaved, loadSaved, SAVED_DEFAULTS, save, type Saved } from "@/lib/storage";
import { createPlan, getPlan, listPlans, replacePlan, UsersError, type Bac } from "@/lib/users";
import type { SaveStatus } from "./SaveNote";

// The planner reads its starting state on first render, so it is client-only.
const Planner = dynamic(() => import("./Planner"), {
  ssr: false,
  loading: () => <Loading />,
});

const PLAN_NAME = "My plan";
const SAVE_DELAY_MS = 800;

// The plan with INTL_STUDENT set when the account has an international bac, cleared otherwise.
function withBac(saved: Saved, bac: Bac | null | undefined): Saved {
  const rest = (saved.plan.placements ?? []).filter((p) => p !== "INTL_STUDENT");
  const placements = bac === "international" ? [...rest, "INTL_STUDENT"] : rest;
  return { ...saved, plan: { ...saved.plan, placements } };
}

function Loading({ text = "Loading planner…" }: { text?: string }) {
  return <p className="px-8 py-12 text-sm text-mute">{text}</p>;
}

// Signed out: the plan stays in this browser. Signed in: it is stored in the account and
// follows the person to any device; a plan built before signing in moves over once.
export default function PlannerApp() {
  const { status, token, user } = useAuth();
  // The signed-in plan, tagged with the token it was loaded for (a different account
  // signing in must not see the previous one's plan).
  const [loaded, setLoaded] = useState<{ token: string; saved?: Saved; error?: string } | null>(null);
  const planId = useRef<string | null>(null);
  const local = useMemo(() => (status === "anonymous" ? loadSaved() : null), [status]);

  useEffect(() => {
    if (!token) return;
    let live = true;
    planId.current = null;
    (async () => {
      const [first] = await listPlans(token);
      if (first) {
        const record = await getPlan<Partial<Saved>>(token, first.id);
        planId.current = record.id;
        return { ...SAVED_DEFAULTS, ...record.data } as Saved;
      }
      const mine = loadSaved();
      const record = await createPlan(token, PLAN_NAME, mine);
      planId.current = record.id;
      clearSaved();
      return mine;
    })()
      .then((saved) => live && setLoaded({ token, saved }))
      .catch((e: Error) => live && setLoaded({ token, error: e.message }));
    return () => {
      live = false;
    };
  }, [token]);

  const mine = loaded && loaded.token === token ? loaded : null;
  const loadError = mine?.error;
  // The profile's baccalaureate decides the international placement (any language course in
  // place of French, A45); the planner follows it, and the saved plan carries it to mentors.
  const saved = token ? mine?.saved : local;
  const initial = useMemo(() => (saved ? withBac(saved, user?.bac) : saved), [saved, user?.bac]);

  if (loadError) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20">
        <p className="eyebrow">Degree Planner</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Couldn’t load your plan</h1>
        <p className="mt-4 text-mute">{loadError}</p>
      </main>
    );
  }
  if (!initial || (token && !user)) return <Loading />;
  return <Saving key={token ?? "anonymous"} initial={initial} signedIn={!!token} planId={planId} token={token} />;
}

function Saving({
  initial,
  signedIn,
  planId,
  token,
}: {
  initial: Saved;
  signedIn: boolean;
  planId: React.RefObject<string | null>;
  token: string | null;
}) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(signedIn ? "saved" : "local");
  const pending = useRef<Saved | null>(null);
  // What the account already holds, so the planner's first report is not re-saved.
  const lastSent = useRef(JSON.stringify(initial));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    const state = pending.current;
    if (!state || !token || !planId.current) return;
    pending.current = null;
    setSaveStatus("saving");
    try {
      await replacePlan(token, planId.current, PLAN_NAME, state);
      // A newer edit arrived while saving: its own timer will report the final status.
      if (!pending.current) setSaveStatus("saved");
    } catch (e) {
      setSaveStatus(e instanceof UsersError && e.status === 401 ? "expired" : "error");
    }
  }, [token, planId]);

  const onChange = useCallback(
    (state: Saved) => {
      if (!signedIn) {
        save(state);
        return;
      }
      const body = JSON.stringify(state);
      if (body === lastSent.current) return;
      lastSent.current = body;
      pending.current = state;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [signedIn, flush],
  );

  // Leaving the page (menu link, tab close) sends any edit still waiting.
  useEffect(() => {
    const onHide = () => {
      if (timer.current) clearTimeout(timer.current);
      void flush();
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [flush]);

  return <Planner initial={initial} onChange={onChange} saveStatus={saveStatus} />;
}
