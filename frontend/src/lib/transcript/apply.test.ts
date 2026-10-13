import { describe, expect, it } from "vitest";

import type { Plan } from "@/lib/audit";
import { applyTranscript, firstTerm, review, type Slot } from "./apply";
import type { ParsedTranscript, TranscriptCourse } from "./parse";

import type { TermRef } from "@/lib/audit";

const fall22: TermRef = { term: "fall", year: 2022 };
const course = (code: string, grade: string, term: TermRef = fall22): TranscriptCourse => ({
  code,
  title: code,
  credits: 3,
  grade,
  term,
});
const parsed = (p: Partial<ParsedTranscript>): ParsedTranscript => ({
  completed: [],
  inProgress: [],
  superseded: [],
  serviceLearning: false,
  warnings: [],
  ...p,
});

const CATALOG = new Set(["CSC1401", "CSC2302", "ENG1301", "CSC3328", "MINOR1"]);
const empty: Plan = { program: "BSCSC", specialization: "CSYS", terms: [] };

describe("review", () => {
  it("splits courses by whether the catalog has them", () => {
    const r = review(
      parsed({
        completed: [course("CSC1401", "A"), course("GER1301", "B")],
        inProgress: [course("CSC3328", ""), course("EGR4402", "")],
      }),
      CATALOG,
    );
    expect(r.known.map((c) => c.code)).toEqual(["CSC1401"]);
    expect(r.unknown.map((c) => c.code)).toEqual(["GER1301"]);
    expect(r.progressKnown.map((c) => c.code)).toEqual(["CSC3328"]);
    expect(r.progressUnknown.map((c) => c.code)).toEqual(["EGR4402"]);
  });
});

describe("applyTranscript", () => {
  it("adds catalog courses as completed and lets the transcript win on grades", () => {
    const plan: Plan = { ...empty, completed: [{ course: "CSC1401", grade: "C" }, { course: "ENG1301", grade: "B" }] };
    const { plan: next } = applyTranscript(plan, parsed({ completed: [course("CSC1401", "A"), course("CSC2302", "B+")] }), CATALOG, {});
    expect(Object.fromEntries(next.completed!.map((c) => [c.course, c.grade]))).toEqual({
      ENG1301: "B", // the mentor's own entry stays
      CSC1401: "A",
      CSC2302: "B+",
    });
  });

  it("leaves courses outside the catalog out unless the mentor picks a slot", () => {
    const p = parsed({ completed: [course("GER1301", "B"), course("COM2404", "A")] });
    expect(applyTranscript(empty, p, CATALOG, {}).plan.completed).toEqual([]);

    const choices: Record<string, Slot> = { GER1301: "free", COM2404: "minor" };
    const { plan, slotted } = applyTranscript(empty, p, CATALOG, choices);
    expect(slotted).toBe(2);
    expect(plan.completed).toEqual([
      { course: "FREE1", grade: "B" },
      { course: "MINOR1", grade: "A" },
    ]);
  });

  it("never gives a slot to a course that was failed or withdrawn", () => {
    const p = parsed({ completed: [course("GER1301", "F"), course("COM2404", "W")] });
    const { plan } = applyTranscript(empty, p, CATALOG, { GER1301: "free", COM2404: "free" });
    expect(plan.completed).toEqual([]);
  });

  it("skips slots already used and reports the courses that found no room", () => {
    const plan: Plan = { ...empty, completed: [{ course: "FREE1", grade: "B" }] };
    const p = parsed({ completed: [course("A", "A"), course("B", "A"), course("C", "A")].map((c, i) => ({ ...c, code: `XXX100${i}` })) });
    const choices: Record<string, Slot> = { XXX1000: "free", XXX1001: "free", XXX1002: "free" };
    const { plan: next, noRoom } = applyTranscript(plan, p, CATALOG, choices);
    expect(next.completed!.map((c) => c.course)).toEqual(["FREE1", "FREE2"]);
    expect(noRoom).toEqual(["XXX1001", "XXX1002"]);
  });

  it("puts courses in progress into their semester", () => {
    const now: TermRef = { term: "fall", year: 2026 };
    const { plan } = applyTranscript(empty, parsed({ inProgress: [course("CSC3328", "", now), course("EGR4402", "", now)] }), CATALOG, {});
    expect(plan.terms).toEqual([{ term: "fall", year: 2026, courses: ["CSC3328"] }]);
  });

  it("does not plan a passed course again, but keeps a planned retake of a failed one", () => {
    const plan: Plan = {
      ...empty,
      terms: [{ term: "spring", year: 2027, courses: ["CSC1401", "CSC2302", "ENG1301"] }],
    };
    const p = parsed({ completed: [course("CSC1401", "A"), course("CSC2302", "F")] });
    const { plan: next } = applyTranscript(plan, p, CATALOG, {});
    expect(next.terms[0].courses).toEqual(["CSC2302", "ENG1301"]);
  });

  it("notes the civic-engagement placement once", () => {
    const p = parsed({ serviceLearning: true });
    const once = applyTranscript(empty, p, CATALOG, {}).plan;
    expect(once.placements).toEqual(["CIVIC_ENGAGEMENT_MET"]);
    expect(applyTranscript(once, p, CATALOG, {}).plan.placements).toEqual(["CIVIC_ENGAGEMENT_MET"]);
  });
});

describe("firstTerm", () => {
  it("is the earliest semester across completed and in-progress courses", () => {
    const spring23: TermRef = { term: "spring", year: 2023 };
    const p = parsed({
      completed: [course("CSC1401", "A", spring23), course("ENG1301", "A", { term: "fall", year: 2023 })],
      inProgress: [course("CSC3328", "", { term: "fall", year: 2026 })],
    });
    expect(firstTerm(p)).toEqual(spring23);
    expect(firstTerm(parsed({}))).toBeNull();
  });
});

describe("applyTranscript catalog year", () => {
  it("records the edition the student entered under", () => {
    const next = applyTranscript(empty, parsed({}), CATALOG, {}, "2023-2025").plan;
    expect(next.catalog_year).toBe("2023-2025");
    expect(applyTranscript(empty, parsed({}), CATALOG, {}).plan.catalog_year).toBeUndefined();
  });
});
