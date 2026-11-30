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

const cleared = (courses: string[], status: Clearance["status"] = "cleared"): Clearance => ({
  term: "fall",
  year: 2026,
  courses,
  alternates: [],
  advisor_name: "Dr. Idrissi",
  cleared_at: "2026-10-21T10:00:00Z",
  status,
  comment: status === "denied" ? "Take MTH 2301 first." : "",
  code: null,
  payload: null,
  signature: null,
});

describe("nextSemester", () => {
  it("is the earliest planned semester with courses", () => {
    const before = new Date("2026-05-01"); // Spring 2026: Fall 2026 has not started
    expect(nextSemester(plan, before)).toEqual({ term: "fall", year: 2026, courses: ["CSC1401", "MTH1304"] });
    expect(nextSemester({ program: "BSCSC", terms: [] })).toBeNull();
  });

  it("never takes an intersession as the semester to register for", () => {
    const withWinter = { ...plan, terms: [{ term: "winter" as const, year: 2026, courses: ["ENG1301"] }, ...plan.terms] };
    expect(nextSemester(withWinter, new Date("2026-01-05"))?.term).toBe("fall");
  });

  it("skips the semester under way when a later one is planned", () => {
    const underway = new Date("2026-11-10"); // Fall 2026 is current
    expect(nextSemester(plan, underway)).toEqual({ term: "spring", year: 2027, courses: ["CSC2302"] });
  });

  it("keeps the earliest semester when nothing later is planned", () => {
    const only: Plan = { program: "BSCSC", terms: [{ term: "fall", year: 2026, courses: ["CSC1401"] }] };
    expect(nextSemester(only, new Date("2026-11-10"))?.term).toBe("fall");
  });
});

describe("clearanceState", () => {
  const fall = nextSemester(plan, new Date("2026-05-01"))!;
  it("is none, cleared, or changed once the courses differ", () => {
    expect(clearanceState([], fall).status).toBe("none");
    expect(clearanceState([cleared(["MTH1304", "CSC1401"])], fall).status).toBe("cleared");
    expect(clearanceState([cleared(["CSC1401"])], fall).status).toBe("changed");
  });
  it("is denied while the courses are the ones the advisor saw, changed once they differ", () => {
    expect(clearanceState([cleared(["CSC1401", "MTH1304"], "denied")], fall).status).toBe("denied");
    expect(clearanceState([cleared(["CSC1401"], "denied")], fall).status).toBe("changed");
  });

  it("ignores clearances for other semesters", () => {
    expect(clearanceState([{ ...cleared(["CSC2302"]), term: "spring", year: 2027 }], fall).status).toBe("none");
  });
});
