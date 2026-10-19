import { describe, expect, it } from "vitest";

import { requireText, SCANNED_PDF, TranscriptFileError } from "./read";

describe("requireText", () => {
  it("explains that a PDF without text is a scan", () => {
    expect(() => requireText([])).toThrow(TranscriptFileError);
    expect(() => requireText([])).toThrow(SCANNED_PDF);
  });

  it("passes text pieces through", () => {
    const pieces = [{ page: 1, x: 0, y: 0, text: "CSC1401" }];
    expect(requireText(pieces)).toBe(pieces);
  });
});
