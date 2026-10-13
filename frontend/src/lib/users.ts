// Typed client for the users service (accounts and saved plans). Mirrors
// services/users/src/users/schemas.py; keep them in sync.

export type Role = "student" | "mentor";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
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

export const updateMe = (token: string, name: string) =>
  request<User>("/me", { method: "PATCH", body: json({ name }) }, token);

export const listPlans = (token: string) => request<PlanSummary[]>("/plans", {}, token);

export const getPlan = <T>(token: string, id: string) =>
  request<SavedPlanRecord<T>>(`/plans/${id}`, {}, token);

export const createPlan = <T>(token: string, name: string, data: T) =>
  request<SavedPlanRecord<T>>("/plans", { method: "POST", body: json({ name, data }) }, token);

export const replacePlan = <T>(token: string, id: string, name: string, data: T) =>
  request<SavedPlanRecord<T>>(`/plans/${id}`, { method: "PUT", body: json({ name, data }) }, token);
