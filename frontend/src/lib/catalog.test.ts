import { describe, expect, it } from "vitest";

import type { Catalog } from "./audit";
import { academicYearStart, describeEdition, editionForEntry } from "./catalog";

const ed = (year: string, entry_years: number[]): Catalog => ({ year, entry_years, degrees: [] });
const CATALOGS = [ed("2025-2026", [2025]), ed("2023-2025", [2023, 2024])];

describe("editionForEntry", () => {
  it("picks the edition that lists the entry year", () => {
    expect(editionForEntry(CATALOGS, 2023)).toEqual({ year: "2023-2025", exact: true });
    expect(editionForEntry(CATALOGS, 2024)).toEqual({ year: "2023-2025", exact: true });
    expect(editionForEntry(CATALOGS, 2025)).toEqual({ year: "2025-2026", exact: true });
  });

  it("holds earlier entrants to the oldest edition and later ones to the newest", () => {
    expect(editionForEntry(CATALOGS, 2022)).toEqual({ year: "2023-2025", exact: false });
    expect(editionForEntry(CATALOGS, 2026)).toEqual({ year: "2025-2026", exact: false });
  });

  it("has no answer without editions", () => {
    expect(editionForEntry([], 2024)).toBeNull();
  });
});

describe("academicYearStart", () => {
  it("counts spring and summer in the year before", () => {
    expect(academicYearStart({ term: "fall", year: 2023 })).toBe(2023);
    expect(academicYearStart({ term: "spring", year: 2024 })).toBe(2023);
    expect(academicYearStart({ term: "summer", year: 2024 })).toBe(2023);
  });
});

describe("describeEdition", () => {
  it("shows who entered under it", () => {
    expect(describeEdition(ed("2023-2025", [2023, 2024]))).toBe("2023-2025 · entered 2023–2024");
    expect(describeEdition(ed("2025-2026", [2025]))).toBe("2025-2026 · entered 2025");
    expect(describeEdition(ed("X", []))).toBe("X");
  });
});
