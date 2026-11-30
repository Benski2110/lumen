// Lays a finished plan out as the CLE degree-plan sheet: one block per academic year with its
// fall, spring and summer semesters side by side, each course with its status, colour-coded by
// what it counts toward, and semester and cumulative credit totals. Pure data; pdf.ts draws it.

import type { CompletedEntry, Course, Degree, Plan, Term, ValidationResult } from "@/lib/audit";
import { needsRetake, NO_CREDIT } from "@/lib/grades";
import { compareTerms, currentTerm, isIntersession, isPlaceholder, TERM_TITLES, termLabel } from "@/lib/plan";

// The sheet's key: what a course counts toward.
export type Category = "gened" | "core" | "elective" | "minor" | "graduation";
// P passed, P* passed as a repeat, D* a D or D+ (to retake), F failed, W withdrawn, C taking now,
// "" still ahead.
export type Status = "P" | "P*" | "D*" | "F" | "W" | "C" | "";

export interface Row {
  code: string;
  title: string;
  credits: number;
  status: Status;
  category: Category | null;
}

export interface Semester {
  term: Term;
  year: number;
  label: string; // "Fall 2022"
  rows: Row[];
  total: number; // credits earned or planned this semester (failed and withdrawn add none)
  cumulative: number;
}

export interface AcademicYear {
  label: string; // "2022 / 2023"
  semesters: [Semester | null, Semester | null, Semester | null]; // fall, spring, summer
}

export interface DegreePlanSheet {
  name: string;
  studentId: string | null;
  major: string; // "BSCSC - SE"
  minor: string | null;
  school: string;
  years: AcademicYear[];
  undated: Row[]; // completed courses with no recorded semester
  minCredits: number;
  totalCredits: number;
}

const AREA_CATEGORY: Record<string, Category> = {
  "General Education": "gened",
  "Computer Science Core": "core",
  "Engineering Core": "core",
  "General Engineering": "core",
  "Engineering Management": "core",
  "Renewable Energy Major": "core",
  "SSAH Core": "core",
  "Business Core": "core",
  "Major Core": "core",
  "Major Optional Courses": "elective",
  Concentration: "elective",
  Specialization: "elective",
  "Engineering Thematic Area": "elective",
  "Free Electives": "elective",
  Minor: "minor",
};

// The school of each program Lumen covers.
export const SCHOOL: Record<string, string> = {
  BSCSC: "SSE",
  BSEMS: "SSE",
  BSGE: "SSE",
  BSRESE: "SSE",
  BACS: "SSAH",
  BAIS: "SSAH",
  BSESS: "SSAH",
  BSHRD: "SSAH",
  BSPSY: "SSAH",
  BSTPM: "SSAH",
  BBA: "SBA",
};

// The plan may be exported once it reaches graduation: no errors, every requirement met and the
// program's credits reached. Warnings and notes do not block it.
export function exportBlocker(result: ValidationResult | undefined, minCredits: number): string | null {
  if (!result) return "Checking the plan…";
  const errors = result.issues.filter((i) => i.severity === "error").length;
  if (errors) return `${errors} problem${errors === 1 ? "" : "s"} to fix first`;
  const unmet = result.requirements.filter((g) => !g.satisfied).length;
  if (unmet) return `${unmet} requirement${unmet === 1 ? "" : "s"} not planned yet`;
  if (result.total_credits < minCredits) return `${minCredits - result.total_credits} credits short of ${minCredits}`;
  return null;
}

// A placeholder slot filled from a transcript keeps the real course as "CODE · Title".
function describe(code: string, entryTitle: string | undefined, catalog: Map<string, Course>) {
  if (entryTitle && isPlaceholder(code)) {
    const [real, ...rest] = entryTitle.split(" · ");
    if (rest.length) return { code: real, title: rest.join(" · ") };
  }
  return { code, title: catalog.get(code)?.title ?? entryTitle ?? code };
}

function gradeStatus(grade: string, repeated: boolean): Status {
  if (grade === "W" || grade === "WP") return "W";
  if (NO_CREDIT.has(grade)) return "F";
  if (needsRetake(grade)) return "D*";
  return repeated ? "P*" : "P";
}

export function buildSheet(args: {
  plan: Plan;
  result: ValidationResult;
  degree: Degree;
  catalog: Map<string, Course>;
  name: string;
  studentId?: string | null;
  now?: Date;
}): DegreePlanSheet {
  const { plan, result, degree, catalog } = args;
  const credits = (code: string) => catalog.get(code)?.credits ?? 3;
  const counted = (s: Status) => s !== "F" && s !== "W";

  // What each course counts toward, from the audit's allocation; internship and capstone are
  // the graduation courses.
  const category = new Map<string, Category>();
  for (const g of result.requirements) for (const c of g.courses) {
    const cat = AREA_CATEGORY[g.area];
    if (cat) category.set(c, cat);
  }
  for (const c of [degree.internship, degree.capstone]) if (c) category.set(c, "graduation");

  const bySemester = new Map<string, { term: Term; year: number; rows: Row[] }>();
  const at = (term: Term, year: number) => {
    const key = `${term}-${year}`;
    if (!bySemester.has(key)) bySemester.set(key, { term, year, rows: [] });
    return bySemester.get(key)!;
  };
  // The sheet has a Fall, Spring and Summer cell per year: an intersession's courses are listed in the
  // cell of the semester it sits beside (winter with spring, both summer ones with summer) and named.
  const SHEET_TERM: Record<Term, Term> = { fall: "fall", spring: "spring", summer: "summer", winter: "spring", summer_start: "summer", summer_end: "summer" };
  const put = (term: Term, year: number, row: Row) => {
    const shown = isIntersession(term) ? { ...row, title: `${row.title} (${TERM_TITLES[term].toLowerCase()})` } : row;
    at(SHEET_TERM[term], year).rows.push(shown);
  };
  const undated: Row[] = [];
  const retaken = new Set((plan.earlier_attempts ?? []).map((a) => a.course));

  for (const a of plan.earlier_attempts ?? []) {
    if (!a.term || !a.year) continue;
    const { code, title } = describe(a.course, undefined, catalog);
    put(a.term, a.year, { code, title, credits: credits(a.course), status: gradeStatus(a.grade, false), category: null });
  }
  for (const c of plan.completed ?? []) {
    const row = completedRow(c, catalog, credits(c.course), retaken.has(c.course), category.get(c.course) ?? null);
    if (c.term && c.year) put(c.term, c.year, row);
    else undated.push(row);
  }
  const now = currentTerm(args.now);
  for (const t of plan.terms) {
    for (const code of t.courses) {
      const status: Status = compareTerms(t, now) === 0 ? "C" : "";
      const { code: shown, title } = describe(code, undefined, catalog);
      put(t.term, t.year, { code: shown, title, credits: credits(code), status, category: category.get(code) ?? null });
    }
  }

  // Semesters in order, with running totals, grouped into academic years (fall starts one).
  const semesters = [...bySemester.values()]
    .filter((s) => s.rows.length)
    .sort((a, b) => compareTerms(a, b));
  let cumulative = undated.filter((r) => counted(r.status)).reduce((n, r) => n + r.credits, 0);
  const years = new Map<number, AcademicYear>();
  for (const s of semesters) {
    const total = s.rows.filter((r) => counted(r.status)).reduce((n, r) => n + r.credits, 0);
    cumulative += total;
    const start = s.term === "fall" ? s.year : s.year - 1;
    if (!years.has(start)) years.set(start, { label: `${start} / ${start + 1}`, semesters: [null, null, null] });
    const slot = s.term === "fall" ? 0 : s.term === "spring" ? 1 : 2;
    years.get(start)!.semesters[slot] = { ...s, label: termLabel(s), total, cumulative };
  }

  return {
    name: args.name,
    studentId: args.studentId ?? null,
    major: [plan.program, plan.specialization].filter(Boolean).join(" - "),
    minor: plan.minor ?? null,
    school: SCHOOL[plan.program] ?? "",
    years: [...years.entries()].sort(([a], [b]) => a - b).map(([, y]) => y),
    undated,
    minCredits: degree.min_credits,
    totalCredits: result.total_credits,
  };
}

function completedRow(c: CompletedEntry, catalog: Map<string, Course>, credits: number, repeated: boolean, cat: Category | null): Row {
  const { code, title } = describe(c.course, c.title, catalog);
  return { code, title, credits, status: gradeStatus(c.grade, repeated), category: cat };
}
