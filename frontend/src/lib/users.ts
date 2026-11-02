// Typed client for the users service (accounts and saved plans). Mirrors
// services/users/src/users/schemas.py; keep them in sync.

import type { Plan, TermRef } from "./audit";

export type Role = "student" | "mentor" | "advisor";

export type Bac = "moroccan" | "french" | "international";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  bac?: Bac | null;
  student_id?: string | null; // AUI student ID, entered by the student
  setup_done?: boolean; // false until a new student or mentor finishes the setup page
  email_verified?: boolean; // false until the emailed code is entered (only when verification is on)
}

export interface Session {
  access_token: string;
  user: User;
}

export interface PlanSummary {
  id: string;
  name: string;
  updated_at: string;
}

export interface SavedPlanRecord<T = unknown> extends PlanSummary {
  data: T;
}

// A mentor as a student sees them when choosing one.
export interface Mentor {
  id: string;
  name: string;
}

// A mentor's approval of what one exchange course counts as (lib/exchange.ts, A56).
export interface Approval {
  course_key: string;
  counts_as: string;
  mentor_name: string;
  approved_at: string;
}

// One of a mentor's students, with the plan they saved most recently.
export interface Student<T = unknown> {
  id: string;
  name: string;
  email: string;
  student_id?: string | null;
  linked_at: string;
  plan: SavedPlanRecord<T> | null;
  approvals?: Approval[];
  review?: PlanReview | null;
  meeting?: Meeting | null; // the latest one this mentor called (A65)
}

// A meeting a mentor calls when sending a plan back, or an advisor when denying a form (MeetingOut,
// A65). `starts_at` is AUI's local time as typed: "2026-10-27T10:00".
export interface Meeting {
  id: string;
  host_name: string;
  host_role: "mentor" | "advisor";
  about: "plan" | "form";
  starts_at: string;
  place: string;
  note: string;
  status: "proposed" | "confirmed";
  created_at: string;
  confirmed_at: string | null;
}

export interface MeetingIn {
  starts_at: string;
  place: string;
  note?: string;
}

// An advisor conversation a student shared with their mentor.
// A degree plan sent to the mentor (mirrors PlanReviewOut); `snapshot` is the planner state sent.
export interface PlanReview {
  status: "submitted" | "approved" | "returned";
  snapshot: { plan: Plan; start: TermRef; allowSummer: boolean };
  comment: string;
  mentor_name: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

// The AUI advisor a student has named as theirs (mirrors AdvisorOut).
export interface Advisor {
  id: string;
  name: string;
  email: string;
}

// An advisor's answer to a pre-registration form for one semester (ClearanceOut): cleared, with
// the form's verification code and signed payload, or denied with the reason (A63).
export interface Clearance {
  term: TermRef["term"];
  year: number;
  courses: string[];
  alternates: string[];
  advisor_name: string;
  cleared_at: string; // when the advisor answered
  status: "cleared" | "denied";
  comment: string;
  code: string | null;
  payload: FormPayload | null;
  signature: string | null;
}

// What an approved form says, as Lumen signed it (users service forms.py).
export interface FormPayload {
  v: number;
  form: string;
  code: string;
  student: { name: string; student_id: string | null };
  school: string;
  program: string;
  degree: string;
  term: TermRef["term"];
  year: number;
  courses: string[];
  alternates: string[];
  mentor: { name: string | null; approved_at: string | null };
  advisor: { name: string; cleared_at: string };
}

export interface FormRecord {
  code: string;
  payload: FormPayload;
  signature_valid: boolean;
}

export interface FormCheck {
  authentic: boolean; // signed by Lumen and not edited since
  matches_record: boolean; // and still the form Lumen holds for its code
  record: FormPayload | null;
}

// The advisor's answer to a form (ClearanceIn).
export interface ClearanceAnswer extends TermRef {
  courses: string[];
  alternates?: string[];
  decision?: "approve" | "deny";
  comment?: string;
  form?: { school: string; program: string; degree: string };
  cleared?: boolean; // false withdraws the answer
  meeting?: MeetingIn; // required when denying (A65)
}

// One of an advisor's assigned students (AdviseeOut).
export interface Advisee<T = unknown> {
  id: string;
  name: string;
  email: string;
  student_id?: string | null;
  mentor_name: string | null;
  plan: SavedPlanRecord<T> | null;
  review: PlanReview | null;
  clearances: Clearance[];
  meeting?: Meeting | null; // the latest one this advisor called (A65)
}

export interface Concern {
  id: string;
  student_id: string;
  student_name: string;
  mentor_name: string;
  note: string;
  messages: { role: "student" | "advisor"; content: string }[];
  created_at: string;
  resolved_at: string | null;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  role: Role;
  invite_code?: string;
}

const USERS_URL = process.env.NEXT_PUBLIC_USERS_URL ?? "http://localhost:8002";

export class UsersError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// The API answers with a readable `detail` string, or a list of field problems (422).
function describeError(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  return status === 0 ? "Can’t reach the users service." : `Request failed (${status}).`;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${USERS_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new UsersError(describeError(null, 0), 0);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new UsersError(describeError(body, res.status), res.status);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

const json = (body: unknown) => JSON.stringify(body);

export const register = (input: RegisterInput) =>
  request<Session>("/auth/register", { method: "POST", body: json(input) });

export const login = (email: string, password: string) =>
  request<Session>("/auth/login", { method: "POST", body: json({ email, password }) });

export const getMe = (token: string) => request<User>("/me", {}, token);

// `bac` and `student_id` are left as they are when omitted; null clears them. `setup_done: true`
// marks the setup page as finished.
export const updateMe = (
  token: string,
  name: string,
  extra: { bac?: Bac | null; student_id?: string | null; setup_done?: true } = {},
) =>
  request<User>("/me", { method: "PATCH", body: json({ name, ...extra }) }, token);

// Email verification (A68): the code mailed at sign-up, and a new one (not within a minute of the last).
export const verifyEmail = (token: string, code: string) =>
  request<User>("/me/email/verify", { method: "POST", body: json({ code }) }, token);

export const resendEmailCode = (token: string) =>
  request<{ resend_after_seconds: number }>("/me/email/resend", { method: "POST" }, token);

export const listPlans = (token: string) => request<PlanSummary[]>("/plans", {}, token);

export const getPlan = <T>(token: string, id: string) =>
  request<SavedPlanRecord<T>>(`/plans/${id}`, {}, token);

export const createPlan = <T>(token: string, name: string, data: T) =>
  request<SavedPlanRecord<T>>("/plans", { method: "POST", body: json({ name, data }) }, token);

export const replacePlan = <T>(token: string, id: string, name: string, data: T) =>
  request<SavedPlanRecord<T>>(`/plans/${id}`, { method: "PUT", body: json({ name, data }) }, token);

export const listMentors = (token: string) => request<Mentor[]>("/mentors", {}, token);

export const getMyMentor = (token: string) => request<Mentor | null>("/me/mentor", {}, token);

export const setMyMentor = (token: string, mentorId: string | null) =>
  request<Mentor | null>("/me/mentor", { method: "PUT", body: json({ mentor_id: mentorId }) }, token);

export const listStudents = <T>(token: string) => request<Student<T>[]>("/mentor/students", {}, token);

export const listMyApprovals = (token: string) => request<Approval[]>("/me/exchange-approvals", {}, token);

// `approved: false` withdraws the approval.
export const setApproval = (token: string, studentId: string, courseKey: string, countsAs: string, approved = true) =>
  request<Approval[]>(
    `/mentor/students/${studentId}/exchange-approvals`,
    { method: "PUT", body: json({ course_key: courseKey, counts_as: countsAs, approved }) },
    token,
  );

export const shareConcern = (token: string, messages: Concern["messages"], note: string) =>
  request<Concern>("/concerns", { method: "POST", body: json({ messages, note }) }, token);

export const listMentorConcerns = (token: string) => request<Concern[]>("/mentor/concerns", {}, token);

export const setConcernResolved = (token: string, id: string, resolved: boolean) =>
  request<Concern>(`/mentor/concerns/${id}`, { method: "PATCH", body: json({ resolved }) }, token);

export const getMyReview = (token: string) => request<PlanReview | null>("/me/plan-review", {}, token);

export const submitPlanReview = (token: string, snapshot: PlanReview["snapshot"]) =>
  request<PlanReview>("/me/plan-review", { method: "PUT", body: json({ snapshot }) }, token);

export const withdrawPlanReview = (token: string) =>
  request<void>("/me/plan-review", { method: "DELETE" }, token);

export const decidePlanReview = (
  token: string,
  studentId: string,
  decision: "approve" | "return",
  comment = "",
  meeting?: MeetingIn, // required when sending back (A65)
) =>
  request<PlanReview>(
    `/mentor/students/${studentId}/plan-review`,
    { method: "PUT", body: json({ decision, comment, meeting }) },
    token,
  );

// The student's latest meeting with their advisor and with their mentor (A65).
export const getMyMeetings = (token: string) => request<Meeting[]>("/me/meetings", {}, token);

export const confirmMeeting = (token: string, id: string) =>
  request<Meeting>(`/me/meetings/${id}/confirm`, { method: "POST" }, token);

export const listAdvisors = (token: string) => request<Advisor[]>("/advisors", {}, token);

export const getMyAdvisor = (token: string) => request<Advisor | null>("/me/advisor", {}, token);

export const setMyAdvisor = (token: string, advisorId: string | null) =>
  request<Advisor | null>("/me/advisor", { method: "PUT", body: json({ advisor_id: advisorId }) }, token);

export const listMyClearances = (token: string) => request<Clearance[]>("/me/clearances", {}, token);

export const listAdvisees = <T>(token: string) => request<Advisee<T>[]>("/advisor/students", {}, token);

export const removeAdvisee = (token: string, studentId: string) =>
  request<void>(`/advisor/students/${studentId}`, { method: "DELETE" }, token);

export const setClearance = (token: string, studentId: string, answer: ClearanceAnswer) =>
  request<Clearance[]>(`/advisor/students/${studentId}/clearance`, { method: "PUT", body: json(answer) }, token);

// Public: anyone with the verification code checks a form (no sign-in).
export const getForm = (code: string) => request<FormRecord>(`/forms/${encodeURIComponent(code.trim())}`);

export const verifyForm = (payload: FormPayload, signature: string) =>
  request<FormCheck>("/forms/verify", { method: "POST", body: json({ payload, signature }) });
