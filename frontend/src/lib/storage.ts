// The planner's working state, kept in the browser until the users service stores plans.

import type { Plan, TermRef } from "./audit";

export const PROGRAM = "BSCSC";
const STORAGE_KEY = "lumen.planner.v1";

export interface Saved {
  plan: Plan;
  start: TermRef;
  allowSummer: boolean;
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
