// The planner's working state for visitors who are not signed in. Signed-in users' plans
// live in the users service (see PlannerApp); a local plan moves there on first sign-in.

import type { Plan, TermRef } from "./audit";

export const PROGRAM = "BSCSC";
const STORAGE_KEY = "lumen.planner.v1";

// Up to two courses the student would take instead if one of the next semester's is closed or
// clashes, as the pre-registration form asks (A63). Kept beside the plan, not in it: the audit
// never sees them.
export interface Alternates extends TermRef {
  courses: string[];
}

export interface Saved {
  plan: Plan;
  start: TermRef;
  allowSummer: boolean;
  alternates?: Alternates;
}

export const DEFAULTS: Saved = {
  plan: { program: PROGRAM, specialization: null, placements: [], terms: [] },
  start: { term: "fall", year: new Date().getFullYear() },
  allowSummer: true,
};

export function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function save(state: Saved): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private mode); the planner still works without it.
  }
}

export function clearSaved(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

export { DEFAULTS as SAVED_DEFAULTS };
