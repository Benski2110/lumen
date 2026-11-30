import { describe, expect, it } from "vitest";

import type { Plan, TermRef } from "./audit";
import { availableIntersessions, compareTerms, currentTerm, ensureTerm, moveCourse, nextTerm, parseLabel, takenSemesters, termLabel } from "./plan";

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

describe("intersessions", () => {
  it("labels and parses every term, the intersessions with their plain names", () => {
    expect(termLabel({ term: "winter", year: 2027 })).toBe("Winter 2027");
    expect(termLabel({ term: "summer_start", year: 2027 })).toBe("Early summer 2027");
    expect(termLabel({ term: "summer_end", year: 2027 })).toBe("Late summer 2027");
    for (const term of ["spring", "summer", "fall", "winter", "summer_start", "summer_end"] as const) {
      expect(parseLabel(termLabel({ term, year: 2027 }))).toEqual({ term, year: 2027 });
    }
    expect(parseLabel("summer_end 2027")).toEqual({ term: "summer_end", year: 2027 });
  });

  it("orders terms in time within a year", () => {
    const refs = (["fall", "summer_end", "summer", "summer_start", "spring", "winter"] as const).map((term) => ({ term, year: 2027 }));
    expect([...refs].sort(compareTerms).map((r) => r.term)).toEqual(["winter", "spring", "summer_start", "summer", "summer_end", "fall"]);
  });

  it("moves on to the next regular semester, skipping an intersession", () => {
    expect(nextTerm({ term: "winter", year: 2027 })).toEqual({ term: "spring", year: 2027 });
    expect(nextTerm({ term: "summer_start", year: 2027 })).toEqual({ term: "summer", year: 2027 });
    expect(nextTerm({ term: "summer_start", year: 2027 }, false)).toEqual({ term: "fall", year: 2027 });
    expect(nextTerm({ term: "summer_end", year: 2027 })).toEqual({ term: "fall", year: 2027 });
    expect(nextTerm({ term: "fall", year: 2026 })).toEqual({ term: "spring", year: 2027 });
  });

  it("offers the intersessions inside the plan's dates, not the ones already added", () => {
    const refs: TermRef[] = [
      { term: "fall", year: 2026 },
      { term: "spring", year: 2027 },
    ];
    expect(availableIntersessions(refs).map((r) => `${r.term} ${r.year}`)).toEqual(["winter 2027", "summer_start 2027"]);
    const added = [...refs, { term: "winter" as const, year: 2027 }];
    expect(availableIntersessions(added).map((r) => r.term)).toEqual(["summer_start"]);
    expect(availableIntersessions([])).toEqual([]);
  });

  it("adds an intersession in date order and keeps it when moving courses", () => {
    const plan: Plan = {
      program: "BSCSC",
      terms: [
        { term: "fall", year: 2026, courses: ["CSC1401"] },
        { term: "spring", year: 2027, courses: [] },
      ],
    };
    const next = ensureTerm(plan, { term: "winter", year: 2027 });
    expect(next.terms.map((t) => t.term)).toEqual(["fall", "winter", "spring"]);
    const moved = moveCourse(next, "CSC1401", "fall-2026", "winter-2027");
    expect(moved.terms.find((t) => t.term === "winter")?.courses).toEqual(["CSC1401"]);
  });
});
