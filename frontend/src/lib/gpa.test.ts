import { describe, expect, it } from "vitest";

import type { Course, Plan } from "./audit";
import { cumulative, formatGpa, gpaOf, neededGpa, projected, semesterGpas, tally } from "./gpa";

const course = (code: string, credits: number, degree_credit = true): [string, Course] => [
  code,
  { code, title: code, credits, offered: ["fall", "spring"], prereq: null, coreqs: [], degree_credit },
];
const catalog = new Map([
  course("HIS1301", 3),
  course("CHE1400", 4),
  course("ACC2301", 3),
  course("MGT3301", 3),
  course("MTH1311", 3),
  course("FAS0210", 2, false),
]);

describe("tally", () => {
  it("reproduces the catalog's worked example (p. 98): 47.33 points over 16 credits, GPA 2.95", () => {
    const t = tally(
      [
        { course: "HIS1301", grade: "B" },
        { course: "CHE1400", grade: "C+" },
        { course: "ACC2301", grade: "A" },
        { course: "MGT3301", grade: "B-" },
        { course: "MTH1311", grade: "B" },
      ],
      catalog,
    );
    expect(t.credits).toBe(16);
    expect(t.points).toBeCloseTo(47.33, 2);
    expect(formatGpa(gpaOf(t))).toBe("2.96"); // 2.958, rounded as transcripts print it
    expect(formatGpa(353.72 / 115)).toBe("3.08"); // a real transcript's career GPA
    expect(formatGpa(4)).toBe("4.00");
  });

  it("counts WF as 0.00 and leaves out P, W, WP, TR and non-degree credit", () => {
    const t = tally(
      [
        { course: "HIS1301", grade: "A" },
        { course: "ACC2301", grade: "WF" },
        { course: "MGT3301", grade: "P" },
        { course: "MTH1311", grade: "W" },
        { course: "CHE1400", grade: "TR" },
        { course: "FAS0210", grade: "A" },
      ],
      catalog,
    );
    expect(t).toEqual({ points: 12, credits: 6 });
    expect(gpaOf({ points: 0, credits: 0 })).toBeNull();
  });
});

const plan: Plan = {
  program: "BSCSC",
  completed: [
    { course: "HIS1301", grade: "A", term: "fall", year: 2026 },
    { course: "MTH1311", grade: "B", term: "spring", year: 2027 },
  ],
  // MTH 1311 was failed in Fall 2026 and passed with a B in Spring 2027.
  earlier_attempts: [{ course: "MTH1311", grade: "F", term: "fall", year: 2026 }],
  terms: [{ term: "fall", year: 2027, courses: ["ACC2301", "MGT3301"] }],
};

describe("cumulative and semester GPAs", () => {
  it("counts only the latest grade of a repeated course in the CGPA", () => {
    expect(gpaOf(cumulative(plan, catalog))).toBeCloseTo(3.5);
  });

  it("still counts an earlier attempt the transcript printed without the repeat mark", () => {
    const kept: Plan = { ...plan, earlier_attempts: plan.earlier_attempts!.map((a) => ({ ...a, in_gpa: true })) };
    expect(cumulative(kept, catalog)).toEqual({ points: 21, credits: 9 }); // A, B and the F
  });

  it("keeps the failed attempt in its own semester's GPA", () => {
    const gpas = semesterGpas(plan, catalog);
    expect(gpas.get("fall-2026")).toBeCloseTo(2); // A and F
    expect(gpas.get("spring-2027")).toBeCloseTo(3);
  });
});

describe("projected", () => {
  it("adds expected grades, and a planned retake replaces the completed grade", () => {
    expect(gpaOf(projected(plan, catalog, { ACC2301: "A", MGT3301: "B" }))).toBeCloseTo((12 + 9 + 12 + 9) / 12);
    expect(gpaOf(projected(plan, catalog, { MTH1311: "A" }))).toBeCloseTo(4);
    expect(projected(plan, catalog, {}, ["MTH1311"])).toEqual({ points: 12, credits: 3 });
  });
});

describe("neededGpa", () => {
  it("is the semester GPA that reaches the target", () => {
    expect(neededGpa({ points: 21, credits: 6 }, 6, 3.75)).toBeCloseTo(4);
    expect(neededGpa({ points: 21, credits: 6 }, 6, 3)).toBeCloseTo(2.5);
    expect(neededGpa({ points: 21, credits: 6 }, 0, 3)).toBeNull();
  });
});
