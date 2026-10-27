"use client";

// Home for a signed-in advisor, on the same layout as the student Home (HomeHero, Roles): a
// greeting, and in the green panel three counts (ready to clear in gold, not ready yet, cleared)
// and a white card for each student waiting, opening their pre-registration form on the
// dashboard (A61, A63; the user's pick of three panels, 2026-10-23).

import Link from "next/link";
import { useEffect, useState } from "react";

import HomeHero, { PANEL } from "@/components/home/HomeHero";
import Roles from "@/components/home/Roles";
import { Stagger } from "@/components/motion/Enter";
import { useAuth } from "@/lib/auth";
import { termLabel } from "@/lib/plan";

import { initials, loadRows, standing, type Row } from "./AdvisorDashboard";
import { EclipseLink } from "@/components/ui/EclipseButton";

const LINK = "text-sm font-bold underline decoration-on-panel/40 underline-offset-[6px] hover:decoration-on-panel";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function greeting(name: string) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}, ${name}.`;
}

// "Spring 2027 · 5 courses · Approved by Karim Benali, 23 Oct"
function details(row: Row) {
  const { semester } = standing(row);
  const r = row.student.review;
  const approved = r?.status === "approved" && r.mentor_name ? `Approved by ${r.mentor_name}${r.reviewed_at ? `, ${day(r.reviewed_at)}` : ""}` : "";
  return [semester ? `${termLabel(semester)} · ${semester.courses.length} courses` : "No semester planned", approved].filter(Boolean).join(" · ");
}

export default function AdvisorHome() {
  const { token, user } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const total = rows?.length ?? 0;

  const summary =
    rows === null
      ? "Loading your students…"
      : ready.length
        ? `${ready.length} ${ready.length === 1 ? "student is" : "students are"} ready for you to clear.`
        : "Nobody is waiting for your clearance right now.";

  const counts: [string, number][] = [
    ["Ready to clear", ready.length],
    ["Not ready yet", by("waiting").length],
    ["Cleared", by("cleared").length],
  ];

  return (
    <main>
      <HomeHero
        headline={greeting(user?.name ?? "")}
        text={`${summary} Review a student's pre-registration form once their peer mentor has approved the plan.`}
        actions={
          <>
            <EclipseLink href="/advising">
              Open your dashboard
            </EclipseLink>
            <EclipseLink variant="outline" href="/profile">
              Profile
            </EclipseLink>
          </>
        }
        aside={
          <aside className={PANEL} aria-label="Students to clear">
            <div className="flex flex-col gap-7">
              <Stagger as="dl" from="up" step={3} className="grid grid-cols-3 gap-3">
                {counts.map(([label, n], i) => (
                  <div key={label} className={`rounded-[var(--radius-card)] px-4 py-3.5 ${i === 0 ? "bg-gold text-on-gold" : "bg-on-panel/8"}`}>
                    <dt className={`text-[12px] font-medium ${i === 0 ? "text-on-gold/75" : "text-on-panel/60"}`}>{label}</dt>
                    <dd className="mt-1 font-display text-3xl font-semibold leading-none tabular-nums">{rows ? n : "—"}</dd>
                  </div>
                ))}
              </Stagger>
              <div>
                <p className="text-[13px] font-medium text-on-panel/60">Waiting for you</p>
                {ready.length === 0 ? (
                  <p className="mt-3 max-w-sm text-sm leading-relaxed text-on-panel/70">
                    {rows === null ? "Loading…" : "Nobody is waiting. Students appear here once their peer mentor approves their plan."}
                  </p>
                ) : (
                  <Stagger as="ul" from="up" step={5} className="mt-3 flex flex-col gap-2.5" aria-label="Ready to clear">
                    {ready.map((row) => (
                      <li key={row.student.id} className="flex items-center gap-3.5 rounded-[var(--radius-card)] bg-card px-4 py-3.5 text-ink">
                        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-[13px] font-semibold text-ink">
                          {initials(row.student.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {row.student.name} <span className="font-normal text-mute">{row.student.student_id}</span>
                          </p>
                          <p className="truncate text-[13px] text-mute">{details(row)}</p>
                        </div>
                        <EclipseLink size="sm" className="shrink-0" href={`/advising?review=${row.student.id}`}>
                          Review form
                        </EclipseLink>
                      </li>
                    ))}
                  </Stagger>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-on-panel/15 pt-5">
              <p className="text-[13px] text-on-panel/60">
                {error ?? (rows ? `${total} ${total === 1 ? "student" : "students"} chose you as their advisor.` : "")}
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
