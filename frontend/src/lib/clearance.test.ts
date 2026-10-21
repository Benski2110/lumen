import { describe, expect, it } from "vitest";

import type { Plan } from "./audit";
import { clearanceState, nextSemester } from "./clearance";
import type { Clearance } from "./users";

const plan: Plan = {
  program: "BSCSC",
  terms: [
    { term: "spring", year: 2027, courses: ["CSC2302"] },
    { term: "fall", year: 2026, courses: ["CSC1401", "MTH1304"] },
    { term: "summer", year: 2026, courses: [] },
  ],
};

const cleared = (courses: string[]): Clearance => ({
  term: "fall",
  year: 2026,
  courses,
  advisor_name: "Dr. Idrissi",
  cleared_at: "2026-10-21T10:00:00Z",
});

describe("nextSemester", () => {
  it("is the earliest planned semester with courses", () => {
    expect(nextSemester(plan)).toEqual({ term: "fall", year: 2026, courses: ["CSC1401", "MTH1304"] });
    expect(nextSemester({ program: "BSCSC", terms: [] })).toBeNull();
  });
});

describe("clearanceState", () => {
  const fall = nextSemester(plan)!;
  it("is none, cleared, or changed once the courses differ", () => {
    expect(clearanceState([], fall).status).toBe("none");
    expect(clearanceState([cleared(["MTH1304", "CSC1401"])], fall).status).toBe("cleared");
    expect(clearanceState([cleared(["CSC1401"])], fall).status).toBe("changed");
  });
  it("ignores clearances for other semesters", () => {
    expect(clearanceState([{ ...cleared(["CSC2302"]), term: "spring", year: 2027 }], fall).status).toBe("none");
  });
});
