"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import CountUp from "@/components/motion/CountUp";
import { getCourses, getDegrees, validatePlan, type Plan } from "@/lib/audit";
import { nonDegreeEarned, termLabel } from "@/lib/plan";
import { useAuth } from "@/lib/auth";
import { useStudentPlan } from "@/lib/useStudentPlan";

const LINK = "text-sm font-bold underline decoration-on-panel/40 underline-offset-[6px] hover:decoration-on-panel";

// The same plan the planner opens (the signed-in account's),
// checked against the same catalog edition, so the numbers match the planner's.
export default function HomeStatusLive() {
  const { status } = useAuth();
  const mine = useStudentPlan();
  if (status === "anonymous") {
    return (
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xs text-sm leading-relaxed text-on-panel/70">
          Sign in or create an account to plan your degree and see your progress here.
        </p>
        <Link href="/login" className={LINK}>
          Sign in
        </Link>
      </div>
    );
  }
  if (mine.status === "loading") return <p className="text-sm text-on-panel/55">Loading your plan…</p>;
  if (!mine.hasContent) {
    return (
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xs text-sm leading-relaxed text-on-panel/70">
          You have no plan yet. Start one, or import your unofficial transcript in the planner.
        </p>
        <Link href="/planner" className={LINK}>
          Start a plan
        </Link>
      </div>
    );
  }
  return <Status plan={mine.plan} />;
}

function Status({ plan }: { plan: Plan }) {
  const degrees = useQuery({
    queryKey: ["degrees", plan.catalog_year],
    queryFn: () => getDegrees(plan.catalog_year),
  });
  const courses = useQuery({
    queryKey: ["courses", plan.catalog_year],
    queryFn: () => getCourses(plan.catalog_year),
    enabled: !!plan.catalog_year,
  });
  const nonDegree = courses.data ? nonDegreeEarned(plan, new Map(courses.data.map((c) => [c.code, c]))) : 0;
  const validation = useQuery({ queryKey: ["validate", plan], queryFn: () => validatePlan(plan) });
  const degree = degrees.data?.find((d) => d.code === plan.program);
  const result = validation.data;
  const met = result?.requirements.filter((g) => g.satisfied).length;
  const last = plan.terms.findLast((t) => t.courses.length > 0);
  // The first thing a student needs from Home: does the plan break a rule?
  const problems = result?.issues.filter((i) => i.severity === "error").length;

  if (validation.isError) {
    return (
      <p className="text-sm leading-relaxed text-on-panel/70">
        Your plan is saved, but Lumen cannot check it right now. Try again in a minute, or{" "}
        <Link href="/planner" className={LINK}>
          open the planner
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        <div>
          <dt className="text-[13px] font-medium text-on-panel/70">Your plan</dt>
          <dd className="mt-2">
            {problems === undefined ? (
              <span className="text-sm text-on-panel/70">Checking…</span>
            ) : problems > 0 ? (
              <span className="inline-block rounded-full border border-danger-line bg-danger-soft px-3 py-1 text-sm font-semibold text-danger">
                {problems} {problems === 1 ? "problem" : "problems"}
              </span>
            ) : (
              <span className="inline-block rounded-full border border-ok-line bg-ok-soft px-3 py-1 text-sm font-semibold text-ok">
                No problems
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-[13px] font-medium text-on-panel/70">Last planned semester</dt>
          <dd className="mt-1 font-display text-2xl font-bold tracking-tight">{last ? termLabel(last) : "Not planned"}</dd>
        </div>
        <div>
          <dt className="text-[13px] font-medium text-on-panel/70">Credits</dt>
          <dd className="mt-1 font-display text-2xl font-bold tracking-tight tabular-nums">
            {result ? <CountUp to={result.earned_credits} /> : "–"}
            <span className="ml-1 text-sm font-semibold text-on-panel/70">
              of {degree?.min_credits ?? "–"}
              {result && result.earned_credits !== result.total_credits ? ` · ${result.total_credits} attempted` : ""}
              {result && nonDegree ? ` · ${result.earned_credits + nonDegree} on transcript` : ""}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-[13px] font-medium text-on-panel/70">Requirements met</dt>
          <dd className="mt-1 font-display text-2xl font-bold tracking-tight tabular-nums">
            {met !== undefined ? <CountUp to={met} /> : "–"}
            <span className="ml-1 text-sm font-semibold text-on-panel/70">of {result?.requirements.length ?? "–"}</span>
          </dd>
        </div>
      </dl>
      <Link href="/planner" className={LINK}>
        {problems ? "Fix them in the planner" : "Continue planning"}
      </Link>
    </div>
  );
}
