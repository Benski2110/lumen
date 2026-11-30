// Pure helpers for editing a Plan in the planner UI. Every function returns a new Plan.

import { earnsCredit } from "./grades";
import type { CompletedEntry, EarlierAttempt, Plan, PlanChange, PlannedTerm, Term, TermRef } from "./audit";

// Every term in time order within a calendar year: winter (January), spring, the early-summer
// intersession (late May), summer, the late-summer one (late August), fall.
const ORDER: Term[] = ["winter", "spring", "summer_start", "summer", "summer_end", "fall"];

// The three intersessions: one course each, and only in good academic standing (catalog p. 96).
export const INTERSESSIONS: readonly Term[] = ["winter", "summer_start", "summer_end"];
export const isIntersession = (t: Term) => INTERSESSIONS.includes(t);

export const TERM_NAMES: Record<Term, string> = {
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
  winter: "Winter",
  summer_start: "Early summer",
  summer_end: "Late summer",
};

// What the column header says: the intersessions are named as such.
export const TERM_TITLES: Record<Term, string> = {
  ...TERM_NAMES,
  winter: "Winter intersession",
  summer_start: "Early-summer intersession",
  summer_end: "Late-summer intersession",
};

export const termKey = (t: TermRef) => `${t.term}-${t.year}`;

// Same format as the audit service's term labels ("Fall 2026", "Early summer 2027"), used to match issues.
export const termLabel = (t: TermRef) => `${TERM_NAMES[t.term]} ${t.year}`;

// The next regular semester after `t`: an intersession is skipped over.
export function nextTerm(t: TermRef, allowSummer = true): TermRef {
  switch (t.term) {
    case "fall":
      return { term: "spring", year: t.year + 1 };
    case "winter":
      return { term: "spring", year: t.year };
    case "spring":
    case "summer_start":
      return { term: allowSummer ? "summer" : "fall", year: t.year };
    default: // summer, summer_end
      return { term: "fall", year: t.year };
  }
}

export const isPlaceholder = (code: string) => /^(MINOR|FREE|SPEC|LANG)\d+$/.test(code);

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

// "Fall 2026" -> { term: "fall", year: 2026 }; "Early summer 2027" too, and the raw "summer_start 2027".
export function parseLabel(label: string): TermRef {
  const at = label.lastIndexOf(" ");
  const name = label.slice(0, at).toLowerCase();
  const term = ORDER.find((t) => t === name || TERM_NAMES[t].toLowerCase() === name) ?? (name as Term);
  return { term, year: Number(label.slice(at + 1)) };
}

// A semester's place in time (calendar year, then its position within the year).
export const termOrder = (t: TermRef) => t.year * 10 + ORDER.indexOf(t.term);
const order = termOrder;

// The semester under way (or the next one to start): fall from August, summer in June and
// July, spring from January to May.
export function currentTerm(now: Date = new Date()): TermRef {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  if (month >= 8) return { term: "fall", year };
  if (month >= 6) return { term: "summer", year };
  return { term: "spring", year };
}

export const compareTerms = (a: TermRef, b: TermRef) => order(a) - order(b);

// The intersessions a plan could still add: those after its first semester and before the regular
// semester that follows its last (`refs`: every semester it shows, taken or planned).
export function availableIntersessions(refs: TermRef[]): TermRef[] {
  if (refs.length === 0) return [];
  const sorted = [...refs].sort(compareTerms);
  const first = sorted[0];
  const limit = nextTerm(sorted[sorted.length - 1]);
  const out: TermRef[] = [];
  for (let year = first.year; year <= limit.year; year++) {
    for (const term of INTERSESSIONS) {
      const ref = { term, year };
      if (compareTerms(ref, first) <= 0 || compareTerms(ref, limit) >= 0) continue;
      if (!refs.some((r) => termKey(r) === termKey(ref))) out.push(ref);
    }
  }
  return out.sort(compareTerms);
}

// An attempt a later repeat replaced, with the attempt that now counts (if it is known).
export interface EarlierEntry extends EarlierAttempt {
  later?: CompletedEntry;
}

// A semester in the past, with the courses taken in it and the attempts replaced later.
export interface TakenSemester extends TermRef {
  entries: CompletedEntry[];
  earlier: EarlierEntry[];
}

// Completed courses (and replaced attempts) grouped by the semester they were taken in,
// oldest first. Entries without a known semester (added by hand) are not part of any.
export function takenSemesters(completed: CompletedEntry[] = [], earlier: EarlierAttempt[] = []): TakenSemester[] {
  const groups = new Map<string, TakenSemester>();
  const group = (ref: TermRef) => {
    const found = groups.get(termKey(ref)) ?? { term: ref.term, year: ref.year, entries: [], earlier: [] };
    groups.set(termKey(ref), found);
    return found;
  };
  for (const entry of completed) {
    if (entry.term && entry.year) group({ term: entry.term, year: entry.year }).entries.push(entry);
  }
  for (const attempt of earlier) {
    if (!attempt.term || !attempt.year) continue;
    const later = completed.find((c) => c.course === attempt.course);
    group({ term: attempt.term, year: attempt.year }).earlier.push({ ...attempt, later });
  }
  return [...groups.values()].sort(compareTerms);
}

// Add an empty semester for `ref` in date order, unless it is already planned.
export function ensureTerm(plan: Plan, ref: TermRef): Plan {
  if (plan.terms.some((t) => termKey(t) === termKey(ref))) return plan;
  const terms = [...plan.terms, { term: ref.term, year: ref.year, courses: [] }];
  return { ...plan, terms: terms.sort((a, b) => order(a) - order(b)) };
}

// Apply a scenario's changes to the student's own courses: removals and moves always,
// additions only for the courses in `keepAdded` (the ones the mentor asked for). What
// the solver adds just to finish the degree is left for the mentor to plan.
export function applyChanges(plan: Plan, changes: PlanChange[], keepAdded: Set<string>): Plan {
  let next = plan;
  for (const c of changes) {
    if (c.kind === "removed" && c.before) {
      next = removeCourse(next, termKey(parseLabel(c.before)), c.course);
    } else if (c.kind === "moved" && c.before && c.after) {
      const to = parseLabel(c.after);
      next = moveCourse(ensureTerm(next, to), c.course, termKey(parseLabel(c.before)), termKey(to));
    } else if (c.kind === "added" && c.after && keepAdded.has(c.course)) {
      const to = parseLabel(c.after);
      next = addCourse(ensureTerm(next, to), termKey(to), c.course);
    }
  }
  return next;
}

// Credits the transcript counts as earned that the degree does not (FAS 0210, A6): passed courses the
// catalog marks as non-degree. Earned credits in Lumen plus these are the transcript's "earned".
export function nonDegreeEarned(plan: Plan, catalog: ReadonlyMap<string, { credits: number; degree_credit: boolean }>): number {
  return (plan.completed ?? []).reduce((n, c) => {
    const course = catalog.get(c.course);
    return course && course.degree_credit === false && earnsCredit(c.grade) ? n + course.credits : n;
  }, 0);
}
