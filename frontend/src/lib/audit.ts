// Typed client for the Audit service. Mirrors services/audit/src/audit/schemas.py.

import { isIntersession } from "./plan";
import { withIntersessionStanding } from "./standing";
import { authHeader, SESSION_ENDED } from "./token";

// fall, spring and summer are the regular semesters; the other three are intersessions (catalog p. 96):
// ten-day sessions in January and at both ends of the summer, one course each.
export type Term = "spring" | "summer" | "fall" | "winter" | "summer_start" | "summer_end";

export interface PlannedTerm {
  term: Term;
  year: number;
  courses: string[];
}

// A course the student has taken. Where it was taken is recorded when known (a transcript
// import does); the audit service ignores it and the planner shows history by semester.
// The partner-university course an exchange (or transfer) entry stands for; the audit ignores it.
export interface ExchangeOrigin {
  code: string;
  title: string;
  school: string;
  credits: number;
}

export interface CompletedEntry {
  course: string;
  grade: string;
  term?: Term;
  year?: number;
  title?: string;
  // Taken on exchange: `course` is the AUI course or slot it counts as (A56).
  exchange?: ExchangeOrigin;
}

export interface EarlierAttempt {
  course: string;
  grade: string;
  term?: Term;
  year?: number;
  // Printed without the "*" repeat mark: AUI still counts it in the cumulative GPA (A62).
  in_gpa?: boolean;
}

export interface Plan {
  program: string;
  // Catalog edition whose rules apply (the one in force when the student entered). Unset
  // means the oldest edition, for plans saved before editions existed.
  catalog_year?: string | null;
  specialization?: string | null;
  // The minor the student takes, by name (one of the program's minors). A minor with course rules in
  // the catalog is audited by them; the others only as 15 open credits (A69).
  minor?: string | null;
  placements?: string[];
  // Internship and capstone apart (internship in a summer, its course the fall after) or
  // combined in one semester, 7 SCH with approval (A44). Unset means "separate".
  internship?: "separate" | "combined";
  completed?: CompletedEntry[];
  // Attempts a later repeat replaced (failed or withdrawn, then taken again); history only.
  earlier_attempts?: EarlierAttempt[];
  terms: PlannedTerm[];
}

export interface Issue {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
  course: string | null;
  term: string | null;
}

export interface GroupStatus {
  id: string;
  name: string;
  area: string;
  required_credits: number;
  earned_credits: number;
  satisfied: boolean;
  courses: string[];
  missing: string[];
  note: string | null;
}

export interface ValidationResult {
  valid: boolean;
  issues: Issue[];
  total_credits: number; // completed and planned, each course counted once
  earned_credits: number; // completed courses only
  requirements: GroupStatus[];
}

export interface TermRef {
  term: Term;
  year: number;
}

export interface PlanOptions {
  start?: TermRef | null; // required when the plan has no terms
  max_terms?: number; // 1-30, default 15
  allow_summer?: boolean; // default true
  overload?: boolean; // allow loads up to the overload ceiling (CGPA >= 3.00)
  time_limit?: number; // seconds, up to 30, default 10
  complete?: boolean; // repair: false fixes errors only, without filling requirements
  freeze?: TermRef[]; // terms under way: kept as they are, nothing is added to them
}

export interface PlanChange {
  course: string;
  kind: "added" | "removed" | "moved";
  before: string | null; // term label in the original plan
  after: string | null; // term label in the new plan
}

export interface PlanResult {
  status: "optimal" | "feasible" | "infeasible" | "unknown";
  plan: Plan | null;
  validation: ValidationResult | null;
  changes: PlanChange[];
  message: string | null;
}

export type WhatIfChange =
  | { type: "switch_specialization"; specialization: string }
  | { type: "fail_course"; course: string }
  | { type: "drop_course"; course: string }
  | { type: "add_course"; course: string; term?: TermRef | null };

export interface WhatIfResult {
  baseline: ValidationResult;
  scenario: PlanResult;
}

export interface NeededCourse {
  code: string;
  title: string;
  credits: number;
  ready: boolean; // prerequisites met by the target semester
  blockers: string[]; // what is still missing, in words; empty when ready
  take_with: string[]; // corequisites not yet taken: add them in the same semester
}

export interface NeededGroup {
  id: string;
  name: string;
  area: string;
  kind: "all" | "choose" | "open";
  remaining_credits: number;
  courses: NeededCourse[]; // every course still required, or the options to choose from
}

export interface NeededResult {
  term: string; // label of the semester readiness was checked for
  groups: NeededGroup[]; // unsatisfied requirements only
}

export interface Course {
  code: string;
  title: string;
  credits: number;
  offered: Term[];
  prereq: string | null;
  coreqs: string[];
  degree_credit: boolean; // false for non-degree credit (FAS 0210)
}

export interface Degree {
  code: string;
  title: string;
  min_credits: number;
  specializations: { code: string; title: string; required: string[] }[];
  specialization_label: string; // "Specialization" or, in engineering, "Thematic area"
  internship?: string | null; // internship course, e.g. EGR4300 (A44)
  capstone?: string | null; // the capstone it may be combined with, e.g. EGR4402
  minors: string[]; // minors open to the program, by name
  minor_required: boolean; // false: setup does not wait for a minor to be chosen
}

const AUDIT_URL = process.env.NEXT_PUBLIC_AUDIT_URL ?? "http://localhost:8001";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${AUDIT_URL}${path}`, {
    ...init,
    // The audit service answers signed-in accounts only (public catalog facts excepted).
    headers: { "Content-Type": "application/json", ...authHeader(), ...init?.headers },
  });
  if (res.status === 401) throw new Error(SESSION_ENDED);
  if (!res.ok) {
    // Planning endpoints answer 422 with a readable reason in `detail`.
    const body = await res.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? `: ${body.detail}` : "";
    throw new Error(`Audit ${path} failed (${res.status})${detail}`);
  }
  return res.json() as Promise<T>;
}

// A catalog edition: the rules students who entered in `entry_years` (fall of) follow.
export interface Catalog {
  year: string;
  entry_years: number[];
  provisional?: boolean; // built from a chart, not a published catalog: chosen by hand, never from an entry year
  degrees: Degree[];
}

const forYear = (year?: string | null) => (year ? `?catalog_year=${encodeURIComponent(year)}` : "");

export const getCatalogs = () => request<Catalog[]>("/catalogs");

export const getCourses = (year?: string | null) => request<Course[]>(`/courses${forYear(year)}`);

export const getDegrees = (year?: string | null) => request<Degree[]>(`/degrees${forYear(year)}`);

// The audit's check, plus the standing an intersession needs (catalog p. 96), which only the grades
// can tell: the audit does not compute GPA, so a plan with an intersession course is also read here.
export async function validatePlan(plan: Plan): Promise<ValidationResult> {
  const result = await request<ValidationResult>("/validate", { method: "POST", body: JSON.stringify(plan) });
  if (!plan.terms.some((t) => isIntersession(t.term) && t.courses.length > 0)) return result;
  const courses = await getCourses(plan.catalog_year).catch(() => null);
  return courses ? withIntersessionStanding(result, plan, new Map(courses.map((c) => [c.code, c]))) : result;
}

// Unsatisfied requirements and their courses, marked ready or not for `term`
// (default: the semester after the last planned one).
export const getNeeded = (plan: Plan, term?: TermRef | null) =>
  request<NeededResult>("/plan/needed", {
    method: "POST",
    body: JSON.stringify({ plan, term: term ?? null }),
  });

export const generatePlan = (plan: Plan, options: PlanOptions = {}) =>
  request<PlanResult>("/plan/generate", {
    method: "POST",
    body: JSON.stringify({ plan, options }),
  });

export const repairPlan = (plan: Plan, options: PlanOptions = {}) =>
  request<PlanResult>("/plan/repair", { method: "POST", body: JSON.stringify({ plan, options }) });

export const whatIf = (plan: Plan, changes: WhatIfChange[], options: PlanOptions = {}) =>
  request<WhatIfResult>("/plan/whatif", {
    method: "POST",
    body: JSON.stringify({ plan, changes, options }),
  });
