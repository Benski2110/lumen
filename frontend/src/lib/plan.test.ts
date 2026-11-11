import { describe, expect, it } from "vitest";

import { currentTerm, takenSemesters } from "./plan";

describe("takenSemesters", () => {
  it("groups completed courses by the semester they were taken in, oldest first", () => {
    const done = [
      { course: "CSC2302", grade: "A", term: "fall" as const, year: 2023 },
      { course: "CSC1401", grade: "B", term: "summer" as const, year: 2023 },
      { course: "ENG1301", grade: "A", term: "spring" as const, year: 2023 },
      { course: "MTH1304", grade: "A", term: "spring" as const, year: 2023 },
    ];
    const out = takenSemesters(done);
    expect(out.map((s) => `${s.term} ${s.year}`)).toEqual(["spring 2023", "summer 2023", "fall 2023"]);
    expect(out[0].entries.map((e) => e.course)).toEqual(["ENG1301", "MTH1304"]);
  });

  it("puts a replaced attempt in its own semester, with the attempt that counts now", () => {
    const done = [{ course: "CSC2302", grade: "A-", term: "fall" as const, year: 2023 }];
    const earlier = [{ course: "CSC2302", grade: "D", term: "spring" as const, year: 2023 }];
    const out = takenSemesters(done, earlier);
    expect(out.map((s) => `${s.term} ${s.year}`)).toEqual(["spring 2023", "fall 2023"]);
    expect(out[0].entries).toEqual([]);
    expect(out[0].earlier).toEqual([{ ...earlier[0], later: done[0] }]);
  });

  it("leaves out courses without a known semester", () => {
    expect(takenSemesters([{ course: "CSC1401", grade: "A" }])).toEqual([]);
    expect(takenSemesters(undefined)).toEqual([]);
  });
});

describe("currentTerm", () => {
  it("follows the academic calendar", () => {
    expect(currentTerm(new Date(2026, 9, 13))).toEqual({ term: "fall", year: 2026 }); // October
    expect(currentTerm(new Date(2027, 0, 20))).toEqual({ term: "spring", year: 2027 });
    expect(currentTerm(new Date(2027, 5, 15))).toEqual({ term: "summer", year: 2027 });
    expect(currentTerm(new Date(2026, 7, 1))).toEqual({ term: "fall", year: 2026 });
  });
});

describe("nonDegreeEarned", () => {
  it("adds the passed courses the degree does not count", async () => {
    const { nonDegreeEarned } = await import("./plan");
    const catalog = new Map([
      ["FAS0210", { credits: 2, degree_credit: false }],
      ["CSC1401", { credits: 3, degree_credit: true }],
    ]);
    const plan = { program: "X", terms: [], completed: [
      { course: "FAS0210", grade: "P", term: "fall", year: 2024 },
      { course: "CSC1401", grade: "A", term: "fall", year: 2024 },
    ] } as never;
    expect(nonDegreeEarned(plan, catalog)).toBe(2);
  });
});
