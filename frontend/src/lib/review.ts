// Degree plans sent to the mentor: who sends one, and what changed since it was sent.

import type { Plan, ValidationResult } from "./audit";
import { termKey, termLabel } from "./plan";
import type { PlanReview } from "./users";

// Freshmen and sophomores (fewer than 60 credits earned, as the audit's classification) send
// their plan to their mentor; juniors and seniors do not.
export const SOPHOMORE_LIMIT = 60;
export const needsReview = (earnedCredits: number) => earnedCredits < SOPHOMORE_LIMIT;

const labelOf = (key: string) => {
  const [term, year] = key.split("-");
  return termLabel({ term: term as "fall" | "spring" | "summer", year: Number(year) });
};

// Where each course sits: the semester it is planned in, or "taken" for completed courses.
function placement(plan: Plan): Map<string, string> {
  const at = new Map<string, string>();
  for (const c of plan.completed ?? []) at.set(c.course, "taken");
  for (const t of plan.terms) for (const c of t.courses) at.set(c, termKey(t));
  return at;
}

const where = (key: string) => (key === "taken" ? "completed courses" : labelOf(key));

// What differs between the plan as sent and the plan now, in plain sentences.
export function planChanges(before: Plan, after: Plan): string[] {
  const out: string[] = [];
  const field = (name: string, a: string | null | undefined, b: string | null | undefined) => {
    if ((a ?? null) !== (b ?? null)) out.push(`${name} changed from ${a ?? "none"} to ${b ?? "none"}`);
  };
  field("Program", before.program, after.program);
  field("Catalog", before.catalog_year, after.catalog_year);
  field("Specialization", before.specialization, after.specialization);
  field("Minor", before.minor, after.minor);
  const was = placement(before);
  const now = placement(after);
  for (const [course, key] of now) {
    const old = was.get(course);
    if (old === undefined) out.push(`${course} added in ${where(key)}`);
    else if (old !== key) out.push(`${course} moved from ${where(old)} to ${where(key)}`);
  }
  for (const [course, key] of was) if (!now.has(course)) out.push(`${course} removed from ${where(key)}`);
  return out;
}

export type ReviewState = "none" | "submitted" | "approved" | "returned" | "changed";

// The review as the student and mentor see it: a sent or approved plan edited since counts as
// changed (it needs sending again); a returned plan stays returned until it is sent again.
export function reviewState(review: PlanReview | null | undefined, current: Plan): ReviewState {
  if (!review) return "none";
  if (review.status === "returned") return "returned";
  return planChanges(review.snapshot.plan, current).length ? "changed" : review.status;
}

// The mentor passes a plan on to the advisor only when the degree check finds no errors (user's rule,
// 2026-11-16): with errors the plan goes back to the student. Null means the mentor may approve; a plan the
// audit could not check is not approved blind. Warnings and notes do not block.
export function approvalBlocker(check: Pick<ValidationResult, "issues"> | null | undefined): string | null {
  if (!check) return "The plan could not be checked right now, so it cannot be approved yet.";
  const errors = check.issues.filter((i) => i.severity === "error").length;
  if (errors === 0) return null;
  return `${errors} ${errors === 1 ? "problem" : "problems"} to fix before you can approve it. Send it back with what to change.`;
}
