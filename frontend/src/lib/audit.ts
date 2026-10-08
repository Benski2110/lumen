// Typed client for the Audit service. Mirrors services/audit/src/audit/schemas.py.

export type Term = "spring" | "summer" | "fall";

export interface PlannedTerm {
  term: Term;
  year: number;
  courses: string[];
}

export interface Plan {
  program: string;
  specialization?: string | null;
  placements?: string[];
  completed?: { course: string; grade: string }[];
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
  total_credits: number;
  requirements: GroupStatus[];
}

export interface Course {
  code: string;
  title: string;
  credits: number;
  offered: Term[];
  prereq: string | null;
  coreqs: string[];
}

export interface Degree {
  code: string;
  title: string;
  min_credits: number;
  specializations: { code: string; title: string }[];
}

const AUDIT_URL = process.env.NEXT_PUBLIC_AUDIT_URL ?? "http://localhost:8001";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${AUDIT_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`Audit ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export const getCourses = () => request<Course[]>("/courses");

export const getDegrees = () => request<Degree[]>("/degrees");

export const validatePlan = (plan: Plan) =>
  request<ValidationResult>("/validate", { method: "POST", body: JSON.stringify(plan) });
