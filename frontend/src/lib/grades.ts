// Grades that earn no credit, and those that earn it but leave the course to be retaken.
export const NO_CREDIT = new Set(["F", "NRP", "W", "WF", "WP"]);
// D and D+ give the course's credits once but do not satisfy a requirement or a prerequisite;
// a retake adds no credits (ASSUMPTIONS A24).
export const RETAKE_FOR_REQUIREMENT = new Set(["D", "D+"]);

export const earnsCredit = (grade: string) => !NO_CREDIT.has(grade);
export const needsRetake = (grade: string) => NO_CREDIT.has(grade) || RETAKE_FOR_REQUIREMENT.has(grade);

export function retakeNote(grade: string): string {
  if (["W", "WF", "WP"].includes(grade)) return "Withdrawn: plan it again";
  if (RETAKE_FOR_REQUIREMENT.has(grade)) return "Credits earned, but plan a retake (they count once)";
  return "Not passed: plan a retake";
}

// AUI grade points per credit (catalog 2025-2026 p. 97; A+ and A both carry 4.00).
export const GRADE_POINTS: Record<string, number> = {
  "A+": 4, A: 4, "A-": 3.67, "B+": 3.33, B: 3, "B-": 2.67, "C+": 2.33, C: 2, "C-": 1.67, "D+": 1.33, D: 1, F: 0,
};
