// Typed client for the Recommendations service. Mirrors
// services/recommendations/src/recommendations/schemas.py; keep them in sync.

import { authHeader, SESSION_ENDED } from "./token";
import type { Plan, TermRef } from "./audit";

export interface Source {
  catalog: string;
  page: number;
  excerpt: string;
}

export interface Recommendation {
  code: string;
  title: string;
  credits: number;
  area: string;
  reason: string;
  take_with: string[];
  score: number;
  source: Source;
}

export interface AdviseResult {
  term: string;
  summary: string | null;
  recommendations: Recommendation[];
  dropped: { code: string; reason: string }[];
  llm_used: boolean; // false: ranked by catalog similarity with templated reasons
  audit_checked: boolean;
  message: string | null;
}

const URL = process.env.NEXT_PUBLIC_RECOMMENDATIONS_URL ?? "http://localhost:8003";

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Can’t reach the Recommendations service. Start it with `make up`.");
  }
  if (res.status === 401) throw new Error(SESSION_ENDED);
  if (!res.ok) {
    // 429: "Ask Lumen needs a moment: try again in N seconds." comes with the answer.
    const data = await res.json().catch(() => null);
    const detail = typeof data?.detail === "string" ? data.detail : `Request failed (${res.status}).`;
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const advise = (plan: Plan, term: TermRef, question: string, limit = 4) =>
  post<AdviseResult>("/advise", { plan, term, question, limit });

// The advisor conversation (POST /chat): the student talks about their plan and worries.
export interface ChatMessage {
  role: "student" | "advisor";
  content: string;
}

export interface ChatResult {
  reply: string;
  facts: string[]; // what Lumen checked itself (e.g. what failing a course would push back)
  // What the answer drew on: courses, program rules, regulations (code ""), the calendar.
  sources: { code: string; title: string; page: number | null; document: string }[];
  llm_used: boolean; // false: the model is unavailable and the reply says so
  plan_checked: boolean;
}

export const chat = (plan: Plan | null, messages: ChatMessage[]) =>
  post<ChatResult>("/chat", { plan, messages });

