import { describe, expect, it } from "vitest";

import type { Plan } from "@/lib/audit";
import { applyTranscript, firstTerm, lastTerm, review, slotsFor, suggestSpecialization, uncounted, type Slot } from "./apply";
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
  serviceLearning: [],
  renamed: [],
  careerEarned: null,
  warnings: [],
  ...p,
});

const CATALOG = new Set(["CSC1401", "CSC2302", "ENG1301", "CSC3328", "MINOR1"]);
const empty: Plan = { program: "BSCSC", specialization: "CSYS", terms: [] };

describe("a course dropped in a semester still going", () => {
  const now: TermRef = { term: "fall", year: 2026 };
  const p = parsed({
    completed: [course("CSC1401", "A"), course("CSC2302", "W", now)],
    inProgress: [course("CSC3328", "", now)],
  });

  it("is not recorded as taken, so the semester is not over", () => {
    const { plan } = applyTranscript(empty, p, CATALOG, {});
    expect((plan.completed ?? []).map((c) => c.course)).toEqual(["CSC1401"]);
    expect(plan.terms.map((t) => t.courses)).toEqual([["CSC3328"]]);
  });

  it("is taken out of a plan an earlier import put it in", () => {
    const before: Plan = { ...empty, completed: [{ course: "CSC2302", grade: "W", term: "fall", year: 2026 }] };
    const { plan } = applyTranscript(before, p, CATALOG, {});
    expect((plan.completed ?? []).map((c) => c.course)).toEqual(["CSC1401"]);
  });

  it("is recorded once the semester has no course in progress", () => {
    const over = parsed({ completed: [course("CSC2302", "W", now)] });
    const { plan } = applyTranscript(empty, over, CATALOG, {});
    expect((plan.completed ?? []).map((c) => c.course)).toEqual(["CSC2302"]);
  });

  it("keeps a drop from an earlier semester", () => {
    const earlier = parsed({ completed: [course("CSC2302", "W")], inProgress: [course("CSC3328", "", now)] });
    expect(review(earlier, CATALOG).known.map((c) => c.code)).toEqual(["CSC2302"]);
  });
});

describe("a semester under way", () => {
  const now: TermRef = { term: "fall", year: 2026 };

  it("holds only what the transcript shows, not courses an earlier plan put there", () => {
    const before: Plan = { ...empty, terms: [{ term: "fall", year: 2026, courses: ["CSC3328", "CSC2302", "ENG1301"] }] };
    const { plan } = applyTranscript(before, parsed({ inProgress: [course("CSC3328", "", now)] }), CATALOG, {});
    expect(plan.terms.find((t) => t.year === 2026)?.courses).toEqual(["CSC3328"]);
  });

  it("leaves later semesters alone", () => {
    const before: Plan = { ...empty, terms: [{ term: "spring", year: 2027, courses: ["CSC2302"] }] };
    const { plan } = applyTranscript(before, parsed({ inProgress: [course("CSC3328", "", now)] }), CATALOG, {});
    expect(plan.terms.find((t) => t.year === 2027)?.courses).toEqual(["CSC2302"]);
  });
});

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
      { course: "FREE1", grade: "B", term: "fall", year: 2022, title: "GER1301 · GER1301" },
      { course: "MINOR1", grade: "A", term: "fall", year: 2022, title: "COM2404 · COM2404" },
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

  it("keeps a planned retake of a D, whose credits are already earned", () => {
    const plan: Plan = { ...empty, terms: [{ term: "spring", year: 2027, courses: ["CSC2302", "ENG1301"] }] };
    const p = parsed({ completed: [course("CSC2302", "D+")] });
    const { plan: next } = applyTranscript(plan, p, CATALOG, {});
    expect(next.terms[0].courses).toEqual(["CSC2302", "ENG1301"]);
    expect(next.completed!.find((c) => c.course === "CSC2302")?.grade).toBe("D+");
  });

  it("keeps the earlier attempt of a repeated course in the history", () => {
    const fall25: TermRef = { term: "fall", year: 2025 };
    const p = parsed({ completed: [course("CSC2302", "B")], superseded: [course("CSC2302", "F", fall25), course("XXX9999", "F")] });
    const { plan } = applyTranscript(empty, p, CATALOG, {});
    expect(plan.earlier_attempts).toEqual([{ course: "CSC2302", grade: "F", term: "fall", year: 2025 }]);
  });

  it("for an international bac, leaves out French credited CR and fills the language slot", () => {
    const cr = { ...course("FRN3210", "P"), credited: true };
    const p = parsed({ completed: [cr, course("GER1301", "B"), course("SPA1301", "A")] });
    const before: Plan = { ...empty, completed: [{ course: "FRN3210", grade: "P" }] };
    const r = review(p, new Set([...CATALOG, "FRN3210"]), true);
    expect(r.creditedFrench.map((c) => c.code)).toEqual(["FRN3210"]);
    const { plan } = applyTranscript(before, p, new Set([...CATALOG, "FRN3210"]), {}, undefined, true);
    expect(plan.completed!.map((c) => c.course)).toEqual(["LANG1"]);
    expect(plan.completed![0].title).toBe("GER1301 · GER1301");
  });

  it("keeps French credit and offers no language slot without an international bac", () => {
    const cr = { ...course("FRN3210", "P"), credited: true };
    const p = parsed({ completed: [cr, course("GER1301", "B")] });
    const { plan } = applyTranscript(empty, p, new Set([...CATALOG, "FRN3210"]), {});
    expect(plan.completed!.map((c) => c.course)).toEqual(["FRN3210"]);
  });

  it("records a passed service-learning component once, as SL1 with its credit", () => {
    const sl = { ...course("COM2301", "P", { term: "spring", year: 2025 }), credits: 1 };
    const p = parsed({ serviceLearning: [sl] });
    const catalog = new Set([...CATALOG, "SL1"]);
    // An earlier import marked civic engagement met with the placement; the course replaces it.
    const before: Plan = { ...empty, placements: ["CIVIC_ENGAGEMENT_MET", "INTL_STUDENT"] };
    const once = applyTranscript(before, p, catalog, {}).plan;
    expect(once.completed).toEqual([
      { course: "SL1", grade: "P", term: "spring", year: 2025, title: "COM2301 SL · COM2301" },
    ]);
    expect(once.placements).toEqual(["INTL_STUDENT"]);
    expect(applyTranscript(once, p, catalog, {}).plan.completed).toEqual(once.completed);
  });

  it("drops a planned civic engagement course once a service-learning component is recorded", () => {
    const sl = { ...course("COM2301", "P", { term: "spring", year: 2025 }), credits: 1 };
    const before: Plan = { ...empty, terms: [{ term: "fall", year: 2026, courses: ["CSC3328", "SLP1101", "CIP2100"] }] };
    const { plan } = applyTranscript(before, parsed({ serviceLearning: [sl] }), new Set([...CATALOG, "SL1"]), {});
    expect(plan.terms[0].courses).toEqual(["CSC3328"]);
  });

  it("does not record a failed service-learning component", () => {
    const p = parsed({ serviceLearning: [{ ...course("COM2301", "NRP"), credits: 1 }] });
    expect(applyTranscript(empty, p, new Set([...CATALOG, "SL1"]), {}).plan.completed).toEqual([]);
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

describe("completed courses keep the semester they were taken in", () => {
  it("records term and year so history can be shown by semester", () => {
    const spring23: TermRef = { term: "spring", year: 2023 };
    const { plan } = applyTranscript(empty, parsed({ completed: [course("CSC1401", "A", spring23)] }), CATALOG, {});
    expect(plan.completed).toEqual([{ course: "CSC1401", grade: "A", term: "spring", year: 2023 }]);
  });
});

describe("lastTerm", () => {
  it("is the latest semester across completed and in-progress courses", () => {
    const p = parsed({
      completed: [course("CSC1401", "A", { term: "summer", year: 2025 })],
      inProgress: [course("CSC3328", "", { term: "fall", year: 2026 })],
    });
    expect(lastTerm(p)).toEqual({ term: "fall", year: 2026 });
    expect(lastTerm(parsed({}))).toBeNull();
  });
});

describe("suggestSpecialization", () => {
  const specs = [
    { code: "CSYS", required: ["CSC3373", "CSC3328"] },
    { code: "AI", required: ["CSC3309", "CSC3347"] },
  ];
  it("picks the one whose required courses are already taken or in progress", () => {
    const p = parsed({ completed: [course("CSC3373", "C")], inProgress: [course("CSC3328", "", fall22)] });
    expect(suggestSpecialization(p, specs)).toBe("CSYS");
  });
  it("makes no suggestion when nothing points to one, or two tie", () => {
    expect(suggestSpecialization(parsed({ completed: [course("CSC1401", "A")] }), specs)).toBeNull();
    const tie = parsed({ completed: [course("CSC3373", "A"), course("CSC3309", "A")] });
    expect(suggestSpecialization(tie, specs)).toBeNull();
  });
});

describe("uncounted", () => {
  it("lists passed courses that add no degree credit, with the reason", () => {
    const cr = { ...course("FRN3210", "P"), credited: true };
    const p = parsed({ completed: [course("FAS0210", "P"), course("CSC1401", "A"), cr, course("JPN1301", "A"), course("GER1301", "F")] });
    const catalog = new Set([...CATALOG, "FAS0210", "FRN3210"]);
    const r = review(p, catalog, true);
    expect(uncounted(r, {}, new Set(["FAS0210"]), true)).toEqual([
      { code: "FAS0210", credits: 3, reason: "non-degree" },
      { code: "FRN3210", credits: 3, reason: "French credit (CR)" },
      { code: "JPN1301", credits: 3, reason: "left on Skip" },
    ]);
    expect(uncounted(r, { JPN1301: "free" }, new Set(["FAS0210"]), true).map((u) => u.code)).toEqual([
      "FAS0210",
      "FRN3210",
    ]);
  });
});

describe("slotsFor", () => {
  it("offers the third free elective only where the edition has it", () => {
    expect(slotsFor("free", new Set(["FREE1"]))).toEqual(["FREE1", "FREE2"]);
    expect(slotsFor("free", new Set(["FREE3"]))).toEqual(["FREE1", "FREE2", "FREE3"]);
  });
});

describe("exchange courses (A56)", () => {
  const spring25: TermRef = { term: "spring", year: 2025 };
  const away = (code: string, grade = "TR"): TranscriptCourse => ({
    ...course(code, grade, spring25),
    title: `${code} title`,
    exchange: "Northwind University",
  });
  const CAT = new Set([...CATALOG, "FREE1", "FREE2"]);

  it("keeps them apart from the catalog's courses, as free electives by default", () => {
    const p = parsed({ completed: [course("CSC1401", "A"), away("ABC1459"), away("CSC2302")] });
    const r = review(p, CAT);
    expect(r.exchange.map((c) => c.code)).toEqual(["ABC1459", "CSC2302"]);
    expect(r.known.map((c) => c.code)).toEqual(["CSC1401"]);
    const { plan, exchanged } = applyTranscript(empty, p, CAT, {});
    expect(exchanged).toBe(2);
    expect(plan.completed).toContainEqual({
      course: "FREE1",
      grade: "TR",
      term: "spring",
      year: 2025,
      title: "ABC1459 · ABC1459 title",
      exchange: { code: "ABC1459", title: "ABC1459 title", school: "Northwind University", credits: 3 },
    });
  });

  it("records one as the AUI course the student names, and no longer plans that course", () => {
    const p = parsed({ completed: [away("ABC1459")] });
    const start: Plan = { ...empty, terms: [{ term: "fall", year: 2026, courses: ["CSC2302"] }] };
    const { plan } = applyTranscript(start, p, CAT, { ABC1459: "course" }, undefined, false, { ABC1459: "csc 2302" });
    expect(plan.completed?.map((c) => [c.course, c.exchange?.code])).toEqual([["CSC2302", "ABC1459"]]);
    expect(plan.terms[0].courses).toEqual([]);
  });

  it("says why one could not be recorded, and replaces its earlier record on a second import", () => {
    const p = parsed({ completed: [away("ABC1459"), away("XYZ2000")] });
    const first = applyTranscript(empty, p, CAT, { XYZ2000: "course" }, undefined, false, { XYZ2000: "NOPE9999" });
    expect(first.unplaced).toEqual([{ code: "XYZ2000", reason: "NOPE9999 is not a course in your catalog." }]);
    const again = applyTranscript(first.plan, p, CAT, { ABC1459: "skip" });
    expect(again.plan.completed?.filter((c) => c.exchange)).toHaveLength(1); // XYZ2000, now a free elective
  });
});
