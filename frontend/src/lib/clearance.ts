// Advisor clearance: the semester a student registers for next, and whether the advisor's
// clearance for it still matches the courses planned there.

import type { Plan, PlannedTerm } from "./audit";
import { compareTerms } from "./plan";
import type { Clearance } from "./users";

// The next semester to register for: the earliest planned semester that has courses.
export function nextSemester(plan: Plan): PlannedTerm | null {
  return [...plan.terms].filter((t) => t.courses.length > 0).sort(compareTerms)[0] ?? null;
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
