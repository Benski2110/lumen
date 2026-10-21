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
  | { status: "cleared" | "changed"; clearance: Clearance };

// "changed": cleared, but the semester's courses are no longer the ones the advisor cleared.
export function clearanceState(clearances: Clearance[], semester: PlannedTerm): ClearanceState {
  const clearance = clearances.find((c) => c.term === semester.term && c.year === semester.year);
  if (!clearance) return { status: "none" };
  return { status: same(clearance.courses, semester.courses) ? "cleared" : "changed", clearance };
}
