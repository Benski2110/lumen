"use client";

// Home for a signed-in advisor, instead of the student landing page: the students ready to clear,
// each with its Clear button, and how many others there are (user's pick, 2026-10-21).

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth";
import { termLabel } from "@/lib/plan";
import { setClearance } from "@/lib/users";

import { loadRows, standing, type Row } from "./AdvisorDashboard";

function greeting(name: string) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${name}`;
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
  const others = [
    ["Not ready yet", by("waiting").length],
    ["Cleared", by("cleared").length],
  ] as const;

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

  const title = (
    <>
      <p className="eyebrow">Advisor</p>
      <h1 className="mt-3 font-display text-[clamp(2.2rem,5vw,3.6rem)] font-semibold leading-[1.05] tracking-[-0.025em]">
        {greeting(user?.name ?? "")}
      </h1>
    </>
  );
  const failed = error && (
    <p role="alert" className="mt-6 rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
      {error}
    </p>
  );

  return (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      {title}
      <p className="mt-4 text-base text-mute">
        {rows === null
          ? "Loading your students…"
          : ready.length
            ? `${ready.length} ${ready.length === 1 ? "student is" : "students are"} ready for you to clear.`
            : "Nobody is waiting for your clearance right now."}
      </p>
      {failed}
      {ready.length > 0 && (
        <ul className="card mt-8" aria-label="Ready to clear">
          {ready.map((row) => {
            const { semester } = standing(row);
            return (
              <li key={row.student.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 first:border-t-0 md:px-6">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{row.student.name}</p>
                  <p className="truncate text-[13px] text-mute">
                    {row.student.student_id ?? row.student.email} · {semester ? `${termLabel(semester)}, ${semester.courses.length} courses` : ""}
                  </p>
                </div>
                <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" disabled={busy === row.student.id} onClick={() => void clear(row)}>
                  {semester ? `Clear for ${termLabel(semester)}` : "Clear"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-mute">
        {others.map(([label, n]) => (
          <span key={label}>
            {label} <span className="font-semibold text-ink tabular-nums">{n}</span>
          </span>
        ))}
        <Link href="/advising" className="font-semibold text-ink underline decoration-ink/30 underline-offset-[5px] hover:decoration-ink">
          Open your dashboard
        </Link>
      </p>
    </main>
  );
}
