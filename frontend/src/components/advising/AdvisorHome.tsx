"use client";

// Home for a signed-in advisor, on the same layout as the student Home (HomeHero, Roles): a
// greeting, and in the green panel the students ready to clear, each with its Clear button
// (user's choice, 2026-10-21).

import Link from "next/link";
import { useEffect, useState } from "react";

import HomeHero, { PANEL } from "@/components/home/HomeHero";
import Roles from "@/components/home/Roles";
import { useAuth } from "@/lib/auth";
import { termLabel } from "@/lib/plan";
import { setClearance } from "@/lib/users";

import { loadRows, standing, type Row } from "./AdvisorDashboard";

const LINK = "text-sm font-bold underline decoration-on-panel/40 underline-offset-[6px] hover:decoration-on-panel";

function greeting(name: string) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${name}.`;
}

export default function AdvisorHome() {
  const { token, user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    loadRows(token)
      .then((r) => live && setRows(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const by = (g: string) => (rows ?? []).filter((r) => standing(r).group === g);
  const ready = by("ready");

  const clear = async (row: Row) => {
    const { semester } = standing(row);
    if (!token || !semester) return;
    setBusy(row.student.id);
    setError(null);
    try {
      const clearances = await setClearance(token, row.student.id, semester, semester.courses);
      setRows((all) => all?.map((r) => (r.student.id === row.student.id ? { ...r, student: { ...r.student, clearances } } : r)) ?? all);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const summary =
    rows === null
      ? "Loading your students…"
      : ready.length
        ? `${ready.length} ${ready.length === 1 ? "student is" : "students are"} ready for you to clear.`
        : "Nobody is waiting for your clearance right now.";

  return (
    <main>
      <HomeHero
        headline={greeting(user?.name ?? "")}
        text={`${summary} You clear a student's next semester once their peer mentor has approved the plan.`}
        actions={
          <>
            <Link href="/advising" className="btn btn-primary">
              Open your dashboard
            </Link>
            <Link href="/profile" className="btn">
              Profile
            </Link>
          </>
        }
        aside={
          <aside className={PANEL} aria-label="Students to clear">
            <div className="flex flex-1 flex-col justify-center">
              <p className="text-[13px] font-medium text-on-panel/55">Ready to clear</p>
              {ready.length === 0 ? (
                <p className="mt-3 max-w-xs text-sm leading-relaxed text-on-panel/70">
                  {rows === null ? "Loading…" : "Students appear here once their mentor approves their plan."}
                </p>
              ) : (
                <ul className="mt-3" aria-label="Ready to clear">
                  {ready.map((row) => {
                    const { semester } = standing(row);
                    return (
                      <li
                        key={row.student.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-t border-on-panel/15 py-3.5 first:border-t-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-display text-lg font-semibold tracking-[-0.01em]">{row.student.name}</p>
                          <p className="truncate text-[13px] text-on-panel/60">
                            {row.student.student_id ?? row.student.email}
                            {semester ? ` · ${termLabel(semester)}, ${semester.courses.length} courses` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn border-gold bg-gold px-3 py-1.5 text-xs text-on-gold hover:opacity-85"
                          disabled={busy === row.student.id}
                          onClick={() => void clear(row)}
                        >
                          {semester ? `Clear for ${termLabel(semester)}` : "Clear"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {error && <p role="alert" className="mt-3 text-sm text-danger-line">{error}</p>}
            </div>
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-on-panel/15 pt-5">
              <p className="text-sm text-on-panel/70">
                Not ready yet <span className="font-semibold text-on-panel tabular-nums">{by("waiting").length}</span>
                <span className="mx-2 text-on-panel/40">·</span>
                Cleared <span className="font-semibold text-on-panel tabular-nums">{by("cleared").length}</span>
              </p>
              <Link href="/advising" className={LINK}>
                All your students
              </Link>
            </div>
          </aside>
        }
      />
      <Roles advisor />
    </main>
  );
}
