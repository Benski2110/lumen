// Pure helpers for editing a Plan in the planner UI. Every function returns a new Plan.

import type { Plan, PlannedTerm, TermRef } from "./audit";

export const termKey = (t: TermRef) => `${t.term}-${t.year}`;

// Same format as the audit service's term labels ("Fall 2026"), used to match issues.
export const termLabel = (t: TermRef) => `${t.term[0].toUpperCase()}${t.term.slice(1)} ${t.year}`;

export function nextTerm(t: TermRef, allowSummer = true): TermRef {
  if (t.term === "fall") return { term: "spring", year: t.year + 1 };
  if (t.term === "spring" && allowSummer) return { term: "summer", year: t.year };
  return { term: "fall", year: t.year };
}

export const isPlaceholder = (code: string) => /^(MINOR|FREE)\d+$/.test(code);

function mapTerms(plan: Plan, fn: (t: PlannedTerm) => PlannedTerm): Plan {
  return { ...plan, terms: plan.terms.map(fn) };
}

export function addCourse(plan: Plan, key: string, code: string): Plan {
  return mapTerms(plan, (t) =>
    termKey(t) === key && !t.courses.includes(code) ? { ...t, courses: [...t.courses, code] } : t,
  );
}

export function removeCourse(plan: Plan, key: string, code: string): Plan {
  return mapTerms(plan, (t) =>
    termKey(t) === key ? { ...t, courses: t.courses.filter((c) => c !== code) } : t,
  );
}

export function moveCourse(plan: Plan, code: string, from: string, to: string): Plan {
  if (from === to) return plan;
  return addCourse(removeCourse(plan, from, code), to, code);
}

export function appendTerm(plan: Plan, start: TermRef, allowSummer = true): Plan {
  const last = plan.terms.at(-1);
  const term = last ? nextTerm(last, allowSummer) : start;
  return { ...plan, terms: [...plan.terms, { ...term, courses: [] }] };
}

export function removeTerm(plan: Plan, key: string): Plan {
  return { ...plan, terms: plan.terms.filter((t) => termKey(t) !== key) };
}

export function termCredits(term: PlannedTerm, credits: (code: string) => number): number {
  return term.courses.reduce((sum, c) => sum + credits(c), 0);
}

