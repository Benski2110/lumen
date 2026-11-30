// Advisor clearance: the semester a student registers for next, and whether the advisor's
// clearance for it still matches the courses planned there.

import type { Plan, PlannedTerm } from "./audit";
import { compareTerms, currentTerm, isIntersession } from "./plan";
import type { Clearance } from "./users";

// The next semester to register for: the earliest planned semester that has courses and has not
// started. A semester under way (the one a transcript shows in progress) is already registered, so
// it is skipped when a later one is planned; with nothing later, the earliest one stays.
export function nextSemester(plan: Plan, now: Date = new Date()): PlannedTerm | null {
  // Regular semesters only: the pre-registration form is for those (intersessions are not cleared).
  const planned = [...plan.terms].filter((t) => t.courses.length > 0 && !isIntersession(t.term)).sort(compareTerms);
  const current = currentTerm(now);
  return planned.find((t) => compareTerms(t, current) > 0) ?? planned[0] ?? null;
}

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

export type ClearanceState =
  | { status: "none" }
  | { status: "cleared" | "denied" | "changed"; clearance: Clearance };

// "changed": answered (cleared or denied), but the semester's courses are no longer the ones the
// advisor saw, so the form needs answering again.
export function clearanceState(clearances: Clearance[], semester: PlannedTerm): ClearanceState {
  const clearance = clearances.find((c) => c.term === semester.term && c.year === semester.year);
  if (!clearance) return { status: "none" };
  if (!same(clearance.courses, semester.courses)) return { status: "changed", clearance };
  return { status: clearance.status === "denied" ? "denied" : "cleared", clearance };
}
