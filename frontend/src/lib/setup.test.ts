import { describe, expect, it } from "vitest";

import type { Degree, Plan } from "./audit";
import { allFilled, degreeFilled, placementsFilled, scheduleFilled } from "./setup";

const degree = (specializations: string[], minors: string[]) =>
  ({ code: "BSCSC", specializations: specializations.map((code) => ({ code, title: code })), minors }) as unknown as Degree;
const plan = (extra: Partial<Plan> = {}) => ({ program: "BSCSC", terms: [], ...extra }) as unknown as Plan;

describe("degreeFilled", () => {
  it("needs a specialization when the program has some, and a minor when it offers some", () => {
    const d = degree(["CSYS", "AI"], ["Business Administration"]);
    expect(degreeFilled(plan(), "2023-2025", d)).toBe(false);
    expect(degreeFilled(plan({ specialization: "AI" }), "2023-2025", d)).toBe(false);
    expect(degreeFilled(plan({ minor: "Business Administration" }), "2023-2025", d)).toBe(false);
    expect(degreeFilled(plan({ specialization: "AI", minor: "Business Administration" }), "2023-2025", d)).toBe(true);
  });

  it("lets a program whose minor is optional wait for it", () => {
    const optional = { ...degree(["AI"], ["Psychology"]), minor_required: false } as Degree;
    expect(degreeFilled(plan({ specialization: "AI" }), "2025-2026", optional)).toBe(true);
    expect(degreeFilled(plan(), "2025-2026", optional)).toBe(false); // the specialization is still asked
    const required = { ...optional, minor_required: true } as Degree;
    expect(degreeFilled(plan({ specialization: "AI" }), "2025-2026", required)).toBe(false);
  });

  it("asks only for what the program has", () => {
    expect(degreeFilled(plan(), "2023-2025", degree([], []))).toBe(true);
    expect(degreeFilled(plan(), "2023-2025", degree(["AI"], []))).toBe(false);
    expect(degreeFilled(plan({ specialization: "AI" }), "2023-2025", degree(["AI"], []))).toBe(true);
  });

  it("is not filled before the catalog and the program are known", () => {
    expect(degreeFilled(plan(), undefined, degree([], []))).toBe(false);
    expect(degreeFilled(plan(), "2023-2025", undefined)).toBe(false);
  });
});

describe("scheduleFilled", () => {
  it("holds with a first semester and a sensible year, and not when the year is cleared", () => {
    expect(scheduleFilled({ term: "fall", year: 2026 })).toBe(true);
    expect(scheduleFilled({ term: "fall", year: 0 })).toBe(false);
    expect(scheduleFilled({ term: "fall", year: Number.NaN })).toBe(false);
    expect(scheduleFilled({ term: "fall", year: 2500 })).toBe(false);
  });
});

describe("placementsFilled", () => {
  it("counts once something is ticked or the student said none apply", () => {
    expect(placementsFilled(plan(), false)).toBe(false);
    expect(placementsFilled(plan({ placements: ["FRN_EXEMPT"] }), false)).toBe(true);
    expect(placementsFilled(plan(), true)).toBe(true);
  });
});

describe("allFilled", () => {
  it("needs all three sections", () => {
    expect(allFilled({ degree: true, schedule: true, placements: false })).toBe(false);
    expect(allFilled({ degree: false, schedule: true, placements: true })).toBe(false);
    expect(allFilled({ degree: true, schedule: true, placements: true })).toBe(true);
  });
});
