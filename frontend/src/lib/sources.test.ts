import { describe, expect, it } from "vitest";

import { sourceUrl } from "./sources";

describe("sourceUrl", () => {
  it("opens the catalog at the cited page", () => {
    expect(sourceUrl({ page: 105, document: "AUI Academic Catalog 2026" })).toBe(
      "https://aui.ma/hubfs/Academic%20Catalog-2026-Nov04.pdf#page=105",
    );
  });

  it("uses the 2024-2025 catalog for the older edition", () => {
    expect(sourceUrl({ page: 236, document: "AUI Academic Catalog 2024-2025" })).toContain("2024-2025%20V2.pdf#page=236");
  });

  it("opens the handbook at its page", () => {
    expect(sourceUrl({ page: 61, document: "AUI Student Handbook 2026-2027" })).toBe(
      "https://aui.ma/hubfs/2026-2027_Student_Handbook_Updated.pdf#page=61",
    );
  });

  it("opens the calendar without a page", () => {
    const url = sourceUrl({ page: null, document: "AUI Academic Calendar 2026-2027 (V9)" });
    expect(url).toMatch(/^https:\/\/aui\.ma\/hubfs\/Academic_Calendar_2026-2027/);
    expect(url).not.toContain("#");
  });

  it("has no link when a paged document gives no page (program rules)", () => {
    expect(sourceUrl({ page: null, document: "AUI Academic Catalog 2026 (program rules as Lumen checks them)" })).toBeNull();
    expect(sourceUrl({ page: null, document: "AUI Academic Catalog 2026" })).toBeNull();
  });

  it("never builds a link from an unknown document name", () => {
    expect(sourceUrl({ page: 3, document: "https://evil.example/x.pdf" })).toBeNull();
    expect(sourceUrl({ page: 3, document: "" })).toBeNull();
  });
});
