import { describe, expect, it } from "vitest";

import type { GroupStatus } from "./audit";
import { areaTag, byAreaOrder, categoryChips, inCategory, NONE } from "./areas";

describe("areaTag", () => {
  it("has a short tag for every program's areas", () => {
    expect(areaTag("Mathematics and Basic Sciences")).toBe("MBS");
    expect(areaTag("Engineering Thematic Area")).toBe("AREA");
    expect(areaTag("Computer Science Core")).toBe("CS");
  });

  it("falls back to at most four initials", () => {
    expect(areaTag("Business Administration Core and Electives")).toBe("BACE");
    expect(areaTag("Communication")).toBe("C");
  });
});

describe("byAreaOrder", () => {
  it("puts the listed areas first, in their order, and unknown ones last", () => {
    expect(["Free Electives", "Unknown area", "Engineering Core"].sort(byAreaOrder)).toEqual([
      "Engineering Core",
      "Free Electives",
      "Unknown area",
    ]);
  });
});

const group = (id: string, area: string, courses: string[]): GroupStatus => ({
  id,
  name: id,
  area,
  required_credits: 3,
  earned_credits: 3,
  satisfied: true,
  courses,
  missing: [],
  note: null,
});

describe("categoryChips", () => {
  const groups = [
    group("free", "Free Electives", ["FREE1"]),
    group("humanities", "General Education", ["PHI2302", "LIT3370"]),
    group("art", "General Education", ["ART1301"]),
    group("cs", "Computer Science Core", ["CSC2305", "CSC2306"]),
  ];

  it("counts the courses of every group of an area, in the display order", () => {
    expect(categoryChips(groups, 0)).toEqual([
      { area: "Computer Science Core", count: 2 },
      { area: "General Education", count: 3 },
      { area: "Free Electives", count: 1 },
    ]);
  });

  it("adds a last chip for courses that count toward nothing, only when there are some", () => {
    expect(categoryChips(groups, 2).at(-1)).toEqual({ area: NONE, count: 2 });
    expect(categoryChips(groups, 0).some((c) => c.area === NONE)).toBe(false);
  });
});

describe("inCategory", () => {
  it("treats a course with no area as the one that counts toward nothing", () => {
    expect(inCategory("General Education", "General Education")).toBe(true);
    expect(inCategory("General Education", "Free Electives")).toBe(false);
    expect(inCategory(undefined, NONE)).toBe(true);
    expect(inCategory(undefined, "Free Electives")).toBe(false);
  });
});
