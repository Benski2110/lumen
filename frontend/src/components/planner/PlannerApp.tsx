"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";
import { clearSaved, loadSaved, SAVED_DEFAULTS, save, type Saved } from "@/lib/storage";
import { createPlan, getPlan, listPlans, replacePlan, UsersError } from "@/lib/users";
import type { SaveStatus } from "./SaveNote";

// The planner reads its starting state on first render, so it is client-only.
const Planner = dynamic(() => import("./Planner"), {
  ssr: false,
  loading: () => <Loading />,
});

const PLAN_NAME = "My plan";

// A string that is the same for equal plans whatever the order of their keys (the database stores JSON with
// its own key order), to tell whether the saved plan differs from the one the planner holds.
function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canon).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
const same = (a: Saved, b: Saved) =>
  canon({ plan: a.plan, start: a.start, allowSummer: a.allowSummer, alternates: a.alternates }) ===
  canon({ plan: b.plan, start: b.start, allowSummer: b.allowSummer, alternates: b.alternates });
const SAVE_DELAY_MS = 800;

function Loading({ text = "Loading planner…" }: { text?: string }) {
  return <p className="px-8 py-12 text-sm text-mute">{text}</p>;
}

// Signed out: the plan stays in this browser. Signed in: it is stored in the account and
// follows the person to any device; a plan built before signing in moves over once.
export default function PlannerApp() {
  const { status, token, user } = useAuth();
  // The signed-in plan, tagged with the token it was loaded for (a different account
  // signing in must not see the previous one's plan).
  const [loaded, setLoaded] = useState<{ token: string; saved?: Saved; error?: string; version?: number } | null>(null);
  const planId = useRef<string | null>(null);
  const heldRef = useRef<Saved | null>(null); // what the planner holds now (its last report), to compare with the account's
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
      .then(
        (saved) =>
          live &&
          // This page is kept alive when the student goes elsewhere (cache components), and this effect runs
          // again when they come back. If the saved plan changed meanwhile (Profile > Academic information), a
          // new `version` makes the planner start over from it; an unchanged plan keeps the planner as it is.
          setLoaded((prev) =>
            prev?.saved && prev.token === token && same(heldRef.current ?? prev.saved, saved)
              ? prev
              : { token, saved, version: (prev?.version ?? 0) + 1 },
          ),
      )
      .catch((e: Error) => live && setLoaded({ token, error: e.message }));
    return () => {
      live = false;
    };
  }, [token]);

  const mine = loaded && loaded.token === token ? loaded : null;
  const loadError = mine?.error;
  const initial = token ? mine?.saved : local;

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
  return <Saving key={`${token ?? "anonymous"}-${mine?.version ?? 0}`} initial={initial} signedIn={!!token} planId={planId} token={token} heldRef={heldRef} />;
}

function Saving({
  initial,
  signedIn,
  planId,
  token,
  heldRef,
}: {
  initial: Saved;
  signedIn: boolean;
  planId: React.RefObject<string | null>;
  token: string | null;
  heldRef: React.RefObject<Saved | null>;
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
      heldRef.current = state;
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
    [signedIn, flush, heldRef],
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
