// What a student's GPA allows in the semester an advisor reviews (A74), from the 2026 catalog's
// regulations: course load (p. 104), full-time study (p. 103), the Freshman Committee's At Risk
// List (p. 107) and probation (pp. 108-110). Standing follows the latest fall or spring semester's
// GPA, as the probation table does; the sixth course follows the cumulative GPA. GPAs are compared
// as the transcript prints them (two decimals). Advice only: nothing here blocks an answer.

import type { Course, Issue, Plan, PlannedTerm, TermRef, ValidationResult } from "./audit";
import { cumulative, gpaOf, roundGpa, semesterGpas } from "./gpa";
import { compareTerms, isIntersession, parseLabel, termLabel } from "./plan";

type Catalog = ReadonlyMap<string, Course>;

export type Standing = "none" | "good" | "at-risk" | "probation" | "continuous" | "unsatisfactory";

export const STANDING_LABEL: Record<Standing, string> = {
  none: "No grades yet",
  good: "Good standing",
  "at-risk": "At Risk List",
  probation: "Academic probation",
  continuous: "Continuous probation",
  unsatisfactory: "Unsatisfactory standing",
};

export interface LoadLimit {
  courses: number;
  credits: number | null; // null where the catalog gives a number of courses only
  reason: string;
  page: number;
}

export interface LoadAdvice {
  cgpa: number | null;
  last: { semester: TermRef; gpa: number } | null; // the latest graded fall or spring semester
  standing: Standing;
  // The most the catalog allows in the semester under review; null where it gives no figure.
  limit: LoadLimit | null;
  planned: { courses: number; credits: number; labs: number } | null;
  warnings: string[]; // where the planned semester goes against the catalog
  notes: string[]; // what the standing itself asks for
}

// The catalog does not mark lab courses: the 4-credit CSC, PHY, CHE and BIO courses are read as
// the ones with a lab (user's choice, A74).
export const isLab = (code: string, catalog: Catalog) => /^(CSC|PHY|CHE|BIO)\d/.test(code) && catalog.get(code)?.credits === 4;

// Graded fall and spring semesters, latest first. A summer session or an intersession never counts
// toward standing (pp. 96, 109).
function regularSemesters(plan: Plan, catalog: Catalog): { semester: TermRef; gpa: number }[] {
  return [...semesterGpas(plan, catalog)]
    .map(([key, gpa]) => {
      const [term, year] = key.split("-");
      return { semester: parseLabel(`${term} ${year}`), gpa };
    })
    .filter((s): s is { semester: TermRef; gpa: number } => s.gpa !== null && (s.semester.term === "fall" || s.semester.term === "spring"))
    .map((s) => ({ ...s, gpa: roundGpa(s.gpa) }))
    .sort((a, b) => compareTerms(b.semester, a.semester));
}

function standingOf(semesters: { gpa: number }[], earned: number | null): Standing {
  const [last, before] = semesters;
  if (!last) return "none";
  if (last.gpa >= 2) return "good";
  // Under 30 earned credits the Freshman Committee's rules apply, not the probation ones (p. 107).
  if (earned !== null && earned < 30) return "at-risk";
  if (before && before.gpa < 2) return "continuous";
  return last.gpa < 1.5 ? "unsatisfactory" : "probation";
}

function regularLimit(standing: Standing, cgpa: number | null): LoadLimit {
  switch (standing) {
    case "at-risk":
      return { courses: 4, credits: null, reason: "on the At Risk List a student must complete 4 courses and may not withdraw from any", page: 107 };
    case "continuous":
      return { courses: 3, credits: 10, reason: "two semesters in a row under 2.00: the committee reduces the load to 3 courses", page: 110 };
    case "unsatisfactory":
      return { courses: 4, credits: 13, reason: "semester GPA under 1.50: at most 4 courses, and the committee may ask for fewer", page: 108 };
    case "probation":
      return { courses: 4, credits: 13, reason: "semester GPA between 1.50 and 1.99: at most 4 courses", page: 108 };
    default:
      if (cgpa !== null && cgpa >= 3) return { courses: 6, credits: 20, reason: "CGPA of 3.00 or more in good standing: a sixth course is allowed", page: 104 };
      if (cgpa !== null && cgpa >= 2.5)
        return { courses: 6, credits: 19, reason: "CGPA of 2.50 or more: a sixth course is allowed, with at most two lab courses", page: 104 };
      return { courses: 5, credits: 17, reason: "the normal load; a sixth course needs a CGPA of 2.50 or more", page: 104 };
  }
}

function summerLimit(cgpa: number | null): LoadLimit | null {
  if (cgpa !== null && cgpa >= 3) return { courses: 3, credits: 10, reason: "CGPA of 3.00 or more: up to 3 summer courses", page: 104 };
  if (cgpa !== null && cgpa >= 2.5)
    return {
      courses: 3,
      credits: 10,
      reason: "CGPA of 2.50 or more: 3 summer courses only if one is a retake of an F, D or D+, or the student graduates this summer",
      page: 104,
    };
  return null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// `earned`: the student's earned degree credits (null when the plan could not be checked).
export function loadAdvice(plan: Plan, catalog: Catalog, semester: PlannedTerm | null, earned: number | null): LoadAdvice {
  const raw = gpaOf(cumulative(plan, catalog));
  const cgpa = raw === null ? null : roundGpa(raw);
  const semesters = regularSemesters(plan, catalog);
  const last = semesters[0] ?? null;
  const standing = standingOf(semesters, earned);
  const summer = semester?.term === "summer";
  const limit = !semester ? null : summer ? summerLimit(cgpa) : regularLimit(standing, cgpa);
  const planned = semester && {
    courses: semester.courses.length,
    // A slot not chosen yet (minor, elective) is a 3-credit course.
    credits: semester.courses.reduce((n, c) => n + (catalog.get(c)?.credits ?? 3), 0),
    labs: semester.courses.filter((c) => isLab(c, catalog)).length,
  };

  const warnings: string[] = [];
  if (semester && planned) {
    const name = termLabel(semester);
    if (!summer && planned.courses >= 7) {
      warnings.push(`${planned.courses} courses planned in ${name}: the catalog allows no more than six in a semester, whatever the GPA (p. 104).`);
    } else if (limit && planned.courses > limit.courses) {
      warnings.push(`${plural(planned.courses, "course")} planned in ${name}: the most allowed here is ${limit.courses} (p. ${limit.page}).`);
    }
    if (limit?.credits && planned.credits > limit.credits) {
      warnings.push(`${planned.credits} credits planned in ${name}: the most allowed here is ${limit.credits} (p. ${limit.page}).`);
    }
    if (summer) {
      if (!limit) warnings.push("The catalog gives no summer load for a CGPA under 2.50: check with the school before clearing summer courses (p. 104).");
      if (planned.labs > 2 || (planned.labs === 2 && (planned.courses > 2 || planned.credits > 8))) {
        warnings.push("Two lab courses in a summer are allowed only as the only two courses, 8 credits in all (p. 104).");
      }
    } else {
      if (standing === "at-risk" && planned.courses < 4) {
        warnings.push(`${plural(planned.courses, "course")} planned in ${name}: a student on the At Risk List must complete 4 (p. 107).`);
      }
      if (planned.courses === 6 && cgpa !== null && cgpa < 3 && planned.labs > 2) {
        warnings.push(`${planned.labs} lab courses among the six: with a CGPA under 3.00 no more than two may be lab courses (p. 104).`);
      }
      if (planned.courses > 0 && planned.credits < 12) {
        warnings.push(`${planned.credits} credits planned in ${name}: under 12 is not full-time study (p. 103).`);
      }
    }
  }

  const notes: string[] = [];
  if (standing === "at-risk") notes.push("Under 30 earned credits with a semester GPA below 2.00: the Freshman Committee follows this student (p. 107).");
  if (standing === "probation" || standing === "continuous" || standing === "unsatisfactory") {
    notes.push("Regular meetings with the advisor are required while on probation (p. 103).");
    notes.push("The student has 2 semesters or 12 credits, whichever comes first, to bring the GPA back to 2.00 (p. 109).");
  }
  if (standing === "unsatisfactory") notes.push("Needs the Committee on Student Standing's permission before re-enrolling (p. 108).");
  if (standing === "continuous") notes.push("Subject to suspension if the reduced load does not bring back good standing (p. 109).");
  if (cgpa !== null && cgpa < 2 && standing === "good") {
    notes.push("The CGPA is under 2.00, the level the catalog asks for, although the last semester was 2.00 or more (p. 106).");
  }

  return { cgpa, last, standing, limit, planned, warnings, notes };
}

// ---------- intersessions (catalog p. 96) ----------

export type IntersessionLevel = "ok" | "approval" | "blocked";

// Whether the student may take an intersession now: only in good academic standing. A student on
// first probation may be allowed on an exceptional basis, with approval; continuous probation, an
// unsatisfactory standing and the Freshman Committee's At Risk List are not eligible. Standing is
// read from the grades so far (planned grades are not known), as the advisor's card does.
export function intersessionEligibility(
  plan: Plan,
  catalog: Catalog,
  earned: number | null,
): { level: IntersessionLevel; standing: Standing; message: string | null } {
  const standing = standingOf(regularSemesters(plan, catalog), earned);
  if (standing === "good" || standing === "none") return { level: "ok", standing, message: null };
  if (standing === "probation") {
    return {
      level: "approval",
      standing,
      message: "On academic probation: an intersession needs approval, and only good academic standing qualifies (catalog p. 96).",
    };
  }
  return {
    level: "blocked",
    standing,
    message: `${STANDING_LABEL[standing]}: not eligible for an intersession, which is open only to students in good academic standing (catalog p. 96).`,
  };
}

// One issue for each planned intersession that has a course while the student is not in good
// standing, shaped like the audit's issues so the planner shows them on the course.
export function intersessionIssues(plan: Plan, catalog: Catalog, earned: number | null): Issue[] {
  const used = plan.terms.filter((t) => isIntersession(t.term) && t.courses.length > 0);
  if (used.length === 0) return [];
  const { level, message } = intersessionEligibility(plan, catalog, earned);
  if (level === "ok" || !message) return [];
  return used.map((t) => ({
    code: "INTERSESSION_STANDING",
    severity: level === "blocked" ? "error" : "warning",
    message,
    course: t.courses[0],
    term: termLabel(t),
  }));
}

// The audit's answer plus the standing check, which the audit cannot make (it does not compute GPA).
export function withIntersessionStanding(result: ValidationResult, plan: Plan, catalog: Catalog): ValidationResult {
  const extra = intersessionIssues(plan, catalog, result.earned_credits);
  if (extra.length === 0) return result;
  return { ...result, issues: [...result.issues, ...extra], valid: result.valid && !extra.some((i) => i.severity === "error") };
}
