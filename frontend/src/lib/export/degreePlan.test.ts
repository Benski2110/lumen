import { describe, expect, it } from "vitest";

import type { Course, Degree, Plan, ValidationResult } from "@/lib/audit";
import { buildSheet, exportBlocker } from "./degreePlan";

const course = (code: string, title: string, credits = 3): [string, Course] => [
  code,
  { code, title, credits, offered: ["fall", "spring", "summer"], prereq: null, coreqs: [], degree_credit: true },
];
const catalog = new Map([
  course("ENG1301", "English Composition"),
  course("MTH1303", "Calculus I"),
  course("CSC1401", "Computer Programming", 4),
  course("CSC2302", "Data Structures"),
  course("MINOR1", "Minor course 1"),
  course("EGR4402", "Capstone Design", 4),
]);
const degree: Degree = {
  code: "BSCSC",
  title: "Bachelor of Science in Computer Science",
  min_credits: 134,
  specializations: [],
  specialization_label: "Specialization",
  internship: "EGR4300",
  capstone: "EGR4402",
  minors: ["Communication Studies"],
  minor_required: true,
};
const group = (area: string, courses: string[], satisfied = true) => ({
  id: area,
  name: area,
  area,
  required_credits: 3,
  earned_credits: 3,
  satisfied,
  courses,
  missing: [],
  note: null,
});
const result: ValidationResult = {
  valid: true,
  issues: [],
  total_credits: 134,
  earned_credits: 20,
  requirements: [
    group("General Education", ["ENG1301"]),
    group("Computer Science Core", ["CSC1401", "CSC2302"]),
    group("Minor", ["MINOR1"]),
  ],
};
const plan: Plan = {
  program: "BSCSC",
  specialization: "SE",
  minor: "Communication Studies",
  completed: [
    { course: "ENG1301", grade: "A", term: "fall", year: 2025 },
    { course: "CSC1401", grade: "D+", term: "fall", year: 2025 },
    { course: "MTH1303", grade: "B", term: "spring", year: 2026 },
    { course: "MINOR1", grade: "A-", term: "spring", year: 2026, title: "COM1304 · New Media Technologies" },
  ],
  earlier_attempts: [{ course: "MTH1303", grade: "F", term: "fall", year: 2025 }],
  terms: [
    { term: "fall", year: 2026, courses: ["CSC2302"] },
    { term: "spring", year: 2027, courses: ["EGR4402"] },
  ],
};

describe("buildSheet", () => {
  const sheet = buildSheet({ plan, result, degree, catalog, name: "Test Student", studentId: "112233", now: new Date("2026-10-16") });

  it("fills the header from the account and the plan", () => {
    expect([sheet.name, sheet.studentId, sheet.major, sheet.minor, sheet.school]).toEqual([
      "Test Student",
      "112233",
      "BSCSC - SE",
      "Communication Studies",
      "SSE",
    ]);
  });

  it("groups semesters by academic year, fall first", () => {
    expect(sheet.years.map((y) => [y.label, y.semesters.map((s) => s?.label ?? null)])).toEqual([
      ["2025 / 2026", ["Fall 2025", "Spring 2026", null]],
      ["2026 / 2027", ["Fall 2026", "Spring 2027", null]],
    ]);
  });

  it("marks statuses: passed, repeat, D*, failed, taking now, ahead", () => {
    const rows = sheet.years.flatMap((y) => y.semesters.flatMap((s) => s?.rows ?? []));
    expect(rows.map((r) => [r.code, r.status])).toEqual([
      ["MTH1303", "F"],
      ["ENG1301", "P"],
      ["CSC1401", "D*"],
      ["MTH1303", "P*"],
      ["COM1304", "P"],
      ["CSC2302", "C"],
      ["EGR4402", ""],
    ]);
  });

  it("colours courses by what they count toward, with the capstone as a graduation course", () => {
    const rows = sheet.years.flatMap((y) => y.semesters.flatMap((s) => s?.rows ?? []));
    const cat = Object.fromEntries(rows.map((r) => [r.code, r.category]));
    expect(cat).toMatchObject({ ENG1301: "gened", CSC2302: "core", COM1304: "minor", EGR4402: "graduation" });
    expect(cat.MTH1303).toBeNull();
  });

  it("totals each semester without failed attempts, and keeps a running total", () => {
    const sems = sheet.years.flatMap((y) => y.semesters).filter(Boolean);
    expect(sems.map((s) => [s!.total, s!.cumulative])).toEqual([
      [7, 7],
      [6, 13],
      [3, 16],
      [4, 20],
    ]);
  });
});

describe("exportBlocker", () => {
  it("allows a plan that reaches graduation, and says what is missing otherwise", () => {
    expect(exportBlocker(result, 134)).toBeNull();
    expect(exportBlocker(undefined, 134)).toBe("Checking the plan…");
    const err = { ...result, issues: [{ code: "PREREQ_UNMET", severity: "error" as const, message: "x", course: null, term: null }] };
    expect(exportBlocker(err, 134)).toBe("1 problem to fix first");
    const unmet = { ...result, requirements: [group("Minor", [], false)] };
    expect(exportBlocker(unmet, 134)).toBe("1 requirement not planned yet");
    expect(exportBlocker({ ...result, total_credits: 130 }, 134)).toBe("4 credits short of 134");
  });
});

describe("intersessions on the sheet", () => {
  it("lists a winter course with the spring and a summer intersession course with the summer, named", () => {
    const plan: Plan = {
      program: "BSCSC",
      terms: [
        { term: "fall", year: 2026, courses: ["CSC1401"] },
        { term: "winter", year: 2027, courses: ["ENG1301"] },
        { term: "spring", year: 2027, courses: ["CSC2302"] },
        { term: "summer_start", year: 2027, courses: ["MTH1303"] },
      ],
    };
    const sheet = buildSheet({ plan, result, degree, catalog, name: "Invented Student" });
    const cells = sheet.years[0].semesters;
    expect(cells[0]?.rows.map((r) => r.code)).toEqual(["CSC1401"]);
    expect(cells[1]?.rows.map((r) => [r.code, r.title])).toEqual([
      ["ENG1301", "English Composition (winter intersession)"],
      ["CSC2302", "Data Structures"],
    ]);
    expect(cells[2]?.rows.map((r) => [r.code, r.title])).toEqual([["MTH1303", "Calculus I (early-summer intersession)"]]);
  });
});
