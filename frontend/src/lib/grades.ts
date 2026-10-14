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
