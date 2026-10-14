"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import CountUp from "@/components/motion/CountUp";
import { getDegrees, validatePlan, type Plan } from "@/lib/audit";
import { termLabel } from "@/lib/plan";
import { useStudentPlan } from "@/lib/useStudentPlan";

// The same plan the planner opens (the account's when signed in, this browser's otherwise),
// checked against the same catalog edition, so the numbers match the planner's.
export default function HomeStatusLive() {
  const mine = useStudentPlan();
  if (mine.status === "loading") return <p className="text-sm text-on-panel/55">Loading your plan…</p>;
  return <Status plan={mine.plan} hasPlan={mine.hasContent} />;
}

function Status({ plan, hasPlan }: { plan: Plan; hasPlan: boolean }) {
  const degrees = useQuery({
    queryKey: ["degrees", plan.catalog_year],
    queryFn: () => getDegrees(plan.catalog_year),
  });
  const validation = useQuery({ queryKey: ["validate", plan], queryFn: () => validatePlan(plan) });
  const degree = degrees.data?.find((d) => d.code === plan.program);
  const spec = degree?.specializations.find((s) => s.code === plan.specialization)?.title;
  const result = validation.data;
  const met = result?.requirements.filter((g) => g.satisfied).length;
  const last = plan.terms.findLast((t) => t.courses.length > 0);

  return (
    <>
      <div className="relative">
        <p className="text-[13px] font-medium text-on-panel/55">
          {hasPlan ? "Plan finishes" : "Get started"}
        </p>
        <p className="mt-3 font-display text-4xl font-bold tracking-tight md:text-5xl">
          {hasPlan ? (last ? termLabel(last) : "Not planned yet") : "No plan yet"}
        </p>
        <p className="mt-2 text-sm text-on-panel/60">
          {spec ?? "No specialization chosen"} · {degree?.title ?? "B.Sc. Computer Science"}
        </p>
      </div>

      <div className="relative mt-12 space-y-6 border-t border-on-panel/15 pt-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-on-panel/45">Credits</p>
            <p className="font-display text-5xl font-bold tracking-tight">
              {result ? <CountUp to={result.total_credits} /> : "—"}
              <span className="ml-2 text-lg font-semibold text-on-panel/45">/ {degree?.min_credits ?? 134}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[13px] font-medium text-on-panel/45">Requirements</p>
            <p className="font-display text-5xl font-bold tracking-tight">
              {met !== undefined ? <CountUp to={met} /> : "—"}
              <span className="ml-2 text-lg font-semibold text-on-panel/45">/ {result?.requirements.length ?? "—"}</span>
            </p>
          </div>
        </div>
        <p className="max-w-xs text-sm leading-relaxed text-on-panel/55">
          {validation.isError
            ? "The audit service is not reachable; start it to see live numbers."
            : `Completed and planned courses, checked against the ${plan.catalog_year ?? ""} catalog.`}
        </p>
        <Link
          href="/planner"
          className="inline-block text-sm font-bold text-on-panel underline decoration-on-panel/40 underline-offset-[6px] hover:decoration-on-panel"
        >
          {hasPlan ? "Continue planning →" : "Start a plan →"}
        </Link>
      </div>
    </>
  );
}
