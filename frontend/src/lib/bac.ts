// Who may meet the French requirement with any language course instead (A45): every student
// with an international bac, and French-bac students who entered in Fall 2025 or later
// (Mentor Admins, 2026-10-18), that is, those on the 2025-2026 catalog edition or a later one.

import type { Plan } from "./audit";
import type { Bac } from "./users";

export const LANGUAGE_PLACEMENT = "INTL_STUDENT";
const FRENCH_BAC_FROM = "2025-2026"; // first edition whose French-bac students may swap French

export function languageInsteadOfFrench(bac: Bac | null | undefined, edition: string | null | undefined): boolean {
  if (bac === "international") return true;
  return bac === "french" && !!edition && edition >= FRENCH_BAC_FROM;
}

// The plan with the language placement set or cleared; the same object when nothing changes.
export function withLanguagePlacement(plan: Plan, on: boolean): Plan {
  const placements = plan.placements ?? [];
  if (placements.includes(LANGUAGE_PLACEMENT) === on) return plan;
  const rest = placements.filter((p) => p !== LANGUAGE_PLACEMENT);
  return { ...plan, placements: on ? [...rest, LANGUAGE_PLACEMENT] : rest };
}
