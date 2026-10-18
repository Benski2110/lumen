import { describe, expect, it } from "vitest";

import type { Plan } from "./audit";
import { languageInsteadOfFrench, withLanguagePlacement } from "./bac";

describe("languageInsteadOfFrench", () => {
  it("always holds for an international bac", () => {
    expect(languageInsteadOfFrench("international", "2023-2025")).toBe(true);
    expect(languageInsteadOfFrench("international", undefined)).toBe(true);
  });

  it("holds for a French bac from the 2025-2026 edition on", () => {
    expect(languageInsteadOfFrench("french", "2023-2025")).toBe(false);
    expect(languageInsteadOfFrench("french", "2025-2026")).toBe(true);
    expect(languageInsteadOfFrench("french", undefined)).toBe(false);
  });

  it("never holds for a Moroccan bac or none", () => {
    expect(languageInsteadOfFrench("moroccan", "2025-2026")).toBe(false);
    expect(languageInsteadOfFrench(null, "2025-2026")).toBe(false);
  });
});

describe("withLanguagePlacement", () => {
  const plan = { program: "BSCSC", placements: ["MATH_ADVANCED"], completed: [], terms: [] } as unknown as Plan;

  it("adds and removes the placement, keeping the others", () => {
    const on = withLanguagePlacement(plan, true);
    expect(on.placements).toEqual(["MATH_ADVANCED", "INTL_STUDENT"]);
    expect(withLanguagePlacement(on, false).placements).toEqual(["MATH_ADVANCED"]);
  });

  it("returns the same plan when nothing changes", () => {
    expect(withLanguagePlacement(plan, false)).toBe(plan);
  });
});
