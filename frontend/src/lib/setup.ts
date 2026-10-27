import type { Degree, Plan, TermRef } from "./audit";

// Plan settings is three cards; the page moves on to the semesters once all three are filled in.

// Degree: a catalog and a program, a specialization when the program has any, a minor when it offers
// any (the dropdowns that start empty).
export function degreeFilled(plan: Plan, catalogYear: string | undefined, degree: Degree | undefined): boolean {
  if (!catalogYear || !degree) return false;
  if (degree.specializations.length > 0 && !plan.specialization) return false;
  if (degree.minors.length > 0 && !plan.minor) return false;
  return true;
}

// Schedule: the first semester and year always start with a value; it is unfilled only if the year is
// cleared or out of range.
export function scheduleFilled(start: TermRef): boolean {
  return ["spring", "summer", "fall"].includes(start.term) && Number.isInteger(start.year) && start.year >= 2000 && start.year <= 2100;
}

// Placements are optional, so they count once the student has dealt with them: ticked what applies,
// or said that none of them do.
export const placementsFilled = (plan: Plan, saidNone: boolean): boolean => (plan.placements ?? []).length > 0 || saidNone;

export type Sections = { degree: boolean; schedule: boolean; placements: boolean };
export const allFilled = (s: Sections): boolean => s.degree && s.schedule && s.placements;
