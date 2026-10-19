import { describe, expect, it } from "vitest";

import type { Plan } from "@/lib/audit";
import { countsAs, exchangeEntries, exchangeKey, placeExchange, removeExchange, statusOf, type ExchangeInput } from "./exchange";

const CATALOG = new Set(["CSC2302", "CSC3374", "FREE1", "FREE2", "MINOR1"]);
const plan: Plan = { program: "BSCSC", terms: [{ term: "fall", year: 2026, courses: ["CSC3374"] }] };
const input = (countsAs: string, code = "ABC1459"): ExchangeInput => ({
  origin: { code, title: "Invented course", school: "Northwind University", credits: 3 },
  term: "spring",
  year: 2025,
  countsAs,
});
const placed = (p: Plan, i: ExchangeInput, replacing?: string) => {
  const r = placeExchange(p, i, CATALOG, replacing);
  if ("error" in r) throw new Error(r.error);
  return r.plan;
};

describe("placeExchange", () => {
  it("fills the next open slot of the chosen kind", () => {
    const one = placed(plan, input("free"));
    const two = placed(one, input("free", "XYZ2000"));
    expect(exchangeEntries(two).map((c) => c.course)).toEqual(["FREE1", "FREE2"]);
    expect("error" in placeExchange(two, input("free", "QRS3000"), CATALOG)).toBe(true);
  });

  it("records an AUI course and takes it out of the planned semesters", () => {
    const p = placed(plan, input("CSC3374"));
    expect(exchangeEntries(p)[0]).toMatchObject({ course: "CSC3374", grade: "TR" });
    expect(p.terms[0].courses).toEqual([]);
  });

  it("refuses an unknown course or one already completed", () => {
    expect(placeExchange(plan, input("XYZ9999"), CATALOG)).toEqual({ error: "XYZ9999 is not a course in your catalog." });
    const taken: Plan = { ...plan, completed: [{ course: "CSC2302", grade: "A" }] };
    expect(placeExchange(taken, input("CSC2302"), CATALOG)).toEqual({ error: "CSC2302 is already among your completed courses." });
  });

  it("replaces the entry it edits, and removes one by key", () => {
    const p = placed(plan, input("free"));
    const key = exchangeKey(exchangeEntries(p)[0]);
    const edited = placed(p, input("CSC2302"), key);
    expect(exchangeEntries(edited).map((c) => c.course)).toEqual(["CSC2302"]);
    expect(exchangeEntries(removeExchange(edited, key))).toEqual([]);
  });
});

describe("statusOf", () => {
  const entry = exchangeEntries(placed(plan, input("free")))[0];
  const approval = { course_key: exchangeKey(entry), counts_as: "free", mentor_name: "Mentor", approved_at: "2026-10-19T10:00:00Z" };

  it("is approved only for the match the mentor approved", () => {
    expect(countsAs(entry)).toBe("free");
    expect(statusOf(entry, [approval])).toEqual({ approved: true, by: "Mentor", at: approval.approved_at });
    expect(statusOf(entry, [{ ...approval, counts_as: "CSC2302" }])).toEqual({ approved: false });
    expect(statusOf(entry, [])).toEqual({ approved: false });
  });
});
