import { describe, expect, it } from "vitest";

import { areaTag, byAreaOrder } from "./areas";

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
