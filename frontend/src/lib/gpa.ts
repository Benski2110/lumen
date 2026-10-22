// GPA as the catalog computes it (2025-2026 pp. 97-100) and AUI transcripts print it: quality
// points (grade points x credits) over GPA credits. WF counts as 0.00; P, W, WP, CR, TR, NRP, I
// and audits do not count. A repeated course counts only its latest grade in the cumulative GPA,
// unless the transcript printed the earlier attempt without the "*" repeat mark (`in_gpa`); a
// semester's own GPA keeps every grade given that semester. Rounded to two decimals, as the
// transcript does. Non-degree credit (FAS 0210) is left out (A62).

import type { Course, Plan } from "./audit";
import { GRADE_POINTS } from "./grades";
import { termKey } from "./plan";

export const GPA_POINTS: Record<string, number> = { ...GRADE_POINTS, WF: 0 };

// Grades a student can expect in a course still to take, best first.
export const EXPECTED_GRADES = Object.keys(GRADE_POINTS);

export interface Tally {
  points: number;
  credits: number;
}

const EMPTY: Tally = { points: 0, credits: 0 };

export const gpaOf = (t: Tally): number | null => (t.credits > 0 ? t.points / t.credits : null);
// Shown to two decimals, rounded, as AUI transcripts print it (353.72 / 115 = 3.0758 is "3.08";
// the catalog's worked example, p. 98, shows 2.958 as 2.95, which the transcripts do not follow).
export const roundGpa = (gpa: number) => Math.round(gpa * 100 + 1e-9) / 100;
export const formatGpa = (gpa: number | null) => (gpa === null ? "—" : roundGpa(gpa).toFixed(2));

type Catalog = ReadonlyMap<string, Course>;

// The quality points and attempted credits of graded courses.
export function tally(rows: { course: string; grade: string }[], catalog: Catalog): Tally {
  return rows.reduce((t, r) => {
    const points = GPA_POINTS[r.grade];
    const course = catalog.get(r.course);
    if (points === undefined || !course || course.degree_credit === false || course.credits <= 0) return t;
    return { points: t.points + points * course.credits, credits: t.credits + course.credits };
  }, EMPTY);
}

// Earlier attempts AUI still counts (printed without the "*" repeat mark).
const stillCounted = (plan: Plan) => (plan.earlier_attempts ?? []).filter((a) => a.in_gpa);

// Cumulative GPA so far: completed courses with their latest grade, and the earlier attempts the
// transcript still counts.
export const cumulative = (plan: Plan, catalog: Catalog): Tally =>
  tally([...(plan.completed ?? []), ...stillCounted(plan)], catalog);

// Each taken semester's GPA, with every grade given that semester (replaced attempts included).
export function semesterGpas(plan: Plan, catalog: Catalog): Map<string, number | null> {
  const bySemester = new Map<string, { course: string; grade: string }[]>();
  for (const r of [...(plan.completed ?? []), ...(plan.earlier_attempts ?? [])]) {
    if (!r.term || !r.year) continue;
    const key = termKey({ term: r.term, year: r.year });
    bySemester.set(key, [...(bySemester.get(key) ?? []), r]);
  }
  return new Map([...bySemester].map(([key, rows]) => [key, gpaOf(tally(rows, catalog))]));
}

// The cumulative GPA once the expected grades are in: a planned retake replaces the course's
// completed grade, as the repeat policy says. Courses in `retaking` drop their completed grade
// without a new one yet (the base for a target GPA).
export function projected(plan: Plan, catalog: Catalog, expected: Record<string, string>, retaking: string[] = []): Tally {
  const kept = (plan.completed ?? []).filter((c) => !(c.course in expected) && !retaking.includes(c.course));
  const planned = Object.entries(expected).map(([course, grade]) => ({ course, grade }));
  return tally([...kept, ...stillCounted(plan), ...planned], catalog);
}

// The semester GPA needed over `credits` more credits to reach `target`; above 4.00 means the
// target is out of reach this semester, 0 or below that it is reached whatever the grades.
export function neededGpa(base: Tally, credits: number, target: number): number | null {
  if (credits <= 0) return null;
  return (target * (base.credits + credits) - base.points) / credits;
}
