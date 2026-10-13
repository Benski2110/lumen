// Typed client for the Recommendations service. Mirrors
// services/recommendations/src/recommendations/schemas.py; keep them in sync.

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

export async function advise(
  plan: Plan,
  term: TermRef,
  question: string,
  limit = 4,
): Promise<AdviseResult> {
  let res: Response;
  try {
    res = await fetch(`${URL}/advise`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan, term, question, limit }),
    });
  } catch {
    throw new Error("Can’t reach the Recommendations service. Start it with `make up`.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : `Request failed (${res.status}).`;
    throw new Error(detail);
  }
  return res.json() as Promise<AdviseResult>;
}
