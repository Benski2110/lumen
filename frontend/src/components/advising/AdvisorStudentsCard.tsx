"use client";

// An advisor's Profile card: how many of their students are ready to clear, not ready yet and
// cleared, with the way to the dashboard (in place of a student's saved-plan card).

import { useEffect, useState } from "react";

import { loadRows, standing, type Row } from "./AdvisorDashboard";
import { EclipseLink } from "@/components/ui/EclipseButton";

export default function AdvisorStudentsCard({ token }: { token: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadRows(token)
      .then((r) => live && setRows(r))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const count = (g: string) => (rows ?? []).filter((r) => standing(r).group === g).length;
  return (
    <section aria-labelledby="students-h" className="card flex flex-col p-6 md:p-8">
      <h2 id="students-h" className="eyebrow">Your students</h2>
      {error ? (
        <p role="alert" className="mt-5 text-sm text-danger">{error}</p>
      ) : rows === null ? (
        <p className="mt-5 text-sm text-mute">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-5 text-sm leading-relaxed text-mute">
          No students yet. Students choose you as their advisor on their profile, then appear on your dashboard.
        </p>
      ) : (
        <dl className="mt-5 grid grid-cols-3 gap-x-6 gap-y-5">
          {[
            ["Ready to clear", count("ready")],
            ["Not ready yet", count("waiting")],
            ["Cleared", count("cleared")],
          ].map(([label, n]) => (
            <div key={label}>
              <dt className="eyebrow">{label}</dt>
              <dd className="mt-1.5 font-display text-2xl font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-auto pt-8">
        <EclipseLink href="/advising">
          Open advisor dashboard
        </EclipseLink>
      </div>
    </section>
  );
}
