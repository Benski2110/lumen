import { describe, expect, it } from "vitest";

import type { Plan } from "./audit";
import { needsReview, planChanges, reviewState } from "./review";
import type { PlanReview } from "./users";

const plan: Plan = {
  program: "BSCSC",
  specialization: "AI",
  completed: [{ course: "FYE1101", grade: "A" }],
  terms: [
    { term: "fall", year: 2026, courses: ["CSC1401", "MTH1304"] },
    { term: "spring", year: 2027, courses: ["CSC2302"] },
  ],
};

const review = (status: PlanReview["status"], snapshot: Plan = plan): PlanReview => ({
  status,
  snapshot: { plan: snapshot, start: { term: "fall", year: 2026 }, allowSummer: true },
  comment: "",
  mentor_name: "Amal",
  submitted_at: "2026-10-21T10:00:00Z",
  reviewed_at: null,
});

describe("needsReview", () => {
  it("covers freshmen and sophomores only", () => {
    expect(needsReview(0)).toBe(true);
    expect(needsReview(59)).toBe(true);
    expect(needsReview(60)).toBe(false);
  });
});

describe("planChanges", () => {
  it("is empty for the same plan", () => {
    expect(planChanges(plan, structuredClone(plan))).toEqual([]);
  });

  it("names added, moved and removed courses and changed choices", () => {
    const after: Plan = {
      ...plan,
      specialization: "SE",
      terms: [
        { term: "fall", year: 2026, courses: ["CSC1401", "ENG1301"] },
        { term: "spring", year: 2027, courses: ["CSC2302", "MTH1304"] },
      ],
    };
    expect(planChanges(plan, after)).toEqual([
      "Specialization changed from AI to SE",
      "ENG1301 added in Fall 2026",
      "MTH1304 moved from Fall 2026 to Spring 2027",
    ]);
    expect(planChanges(after, plan)).toContain("ENG1301 removed from Fall 2026");
  });

  it("treats a planned course recorded as completed as a move", () => {
    const after: Plan = { ...plan, completed: [...plan.completed!, { course: "CSC2302", grade: "B" }], terms: [plan.terms[0]] };
    expect(planChanges(plan, after)).toEqual(["CSC2302 moved from Spring 2027 to completed courses"]);
  });
});

describe("reviewState", () => {
  it("follows the mentor's answer while the plan is unchanged", () => {
    expect(reviewState(null, plan)).toBe("none");
    expect(reviewState(review("submitted"), plan)).toBe("submitted");
    expect(reviewState(review("approved"), plan)).toBe("approved");
    expect(reviewState(review("returned"), plan)).toBe("returned");
  });

  it("marks an edited plan as changed, but a returned one stays returned", () => {
    const edited = { ...plan, minor: "Mathematics" };
    expect(reviewState(review("approved"), edited)).toBe("changed");
    expect(reviewState(review("submitted"), edited)).toBe("changed");
    expect(reviewState(review("returned"), edited)).toBe("returned");
  });
});
