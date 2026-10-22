// The pre-registration form (the registrar's clearance form, A63): what the student asks to
// register for next semester, as the advisor reviews it and the PDF prints it. Built from the
// student's plan while it is under review, and from the signed payload once approved, so an
// approved form always shows exactly what Lumen signed.

import type { Course, Degree, Plan, PlannedTerm } from "./audit";
import { SCHOOL } from "./export/degreePlan";
import type { FormPayload } from "./users";

export interface FormRow {
  department: string; // "COM"
  title: string;
  code: string; // "COM2404"
  credits: number | null;
}

export interface PreregForm {
  term: PlannedTerm["term"];
  year: number;
  student: { name: string; studentId: string | null };
  school: string;
  program: string;
  degree: string;
  courses: FormRow[];
  alternates: FormRow[];
  sentAt: string | null; // when the student sent the plan
  mentor: { name: string | null; approvedAt: string | null };
  advisor: { name: string | null; clearedAt: string | null };
  code: string | null; // set once approved
}

export function row(code: string, catalog: ReadonlyMap<string, Course>): FormRow {
  const course = catalog.get(code);
  return {
    department: code.match(/^[A-Z]+/)?.[0] ?? "",
    title: course?.title ?? "",
    code,
    credits: course?.credits ?? null,
  };
}

// What the form calls the student's program: school, program title, specialization.
export function formDetails(plan: Plan, degree: Degree | undefined) {
  const spec = degree?.specializations.find((s) => s.code === plan.specialization);
  return {
    school: SCHOOL[plan.program] ?? "",
    program: degree?.title ?? plan.program,
    degree: spec ? spec.title : "",
  };
}

// The form for a semester still under review.
export function draftForm(args: {
  plan: Plan;
  degree: Degree | undefined;
  semester: PlannedTerm;
  alternates: string[];
  catalog: ReadonlyMap<string, Course>;
  student: { name: string; studentId: string | null };
  sentAt: string | null;
  mentor: { name: string | null; approvedAt: string | null };
}): PreregForm {
  const { plan, degree, semester, catalog } = args;
  return {
    term: semester.term,
    year: semester.year,
    student: args.student,
    ...formDetails(plan, degree),
    courses: semester.courses.map((c) => row(c, catalog)),
    alternates: args.alternates.map((c) => row(c, catalog)),
    sentAt: args.sentAt,
    mentor: args.mentor,
    advisor: { name: null, clearedAt: null },
    code: null,
  };
}

// An approved form, exactly as Lumen signed it.
export function signedForm(p: FormPayload, catalog: ReadonlyMap<string, Course>, sentAt: string | null = null): PreregForm {
  return {
    term: p.term,
    year: p.year,
    student: { name: p.student.name, studentId: p.student.student_id },
    school: p.school,
    program: p.program,
    degree: p.degree,
    courses: p.courses.map((c) => row(c, catalog)),
    alternates: p.alternates.map((c) => row(c, catalog)),
    sentAt,
    mentor: { name: p.mentor.name, approvedAt: p.mentor.approved_at },
    advisor: { name: p.advisor.name, clearedAt: p.advisor.cleared_at },
    code: p.code,
  };
}

export const formCredits = (f: PreregForm) => f.courses.reduce((n, r) => n + (r.credits ?? 0), 0);

// The form's PDF carries the signed payload and signature in its Keywords, so the verification
// page can check the file itself: "lumen-form <base64 payload> <signature>".
const MARK = "lumen-form";

const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

export const formKeywords = (payload: FormPayload, signature: string) =>
  `${MARK} ${toBase64(JSON.stringify(payload))} ${signature}`;

export function readFormKeywords(keywords: string | undefined | null): { payload: FormPayload; signature: string } | null {
  const [mark, b64, signature] = (keywords ?? "").trim().split(/\s+/);
  if (mark !== MARK || !b64 || !signature) return null;
  try {
    return { payload: JSON.parse(fromBase64(b64)) as FormPayload, signature };
  } catch {
    return null;
  }
}
