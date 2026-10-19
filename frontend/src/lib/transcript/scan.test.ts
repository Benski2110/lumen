// Invented scan data only: the OCR mistakes below are the kinds seen on a real official copy
// (2026-10-19), but no real transcript is reproduced.
import { describe, expect, it } from "vitest";

import { readCode, readGradeToken, readNumber, readScan, scanToParsed, termProblems, type OcrPage } from "./scan";

const KNOWN = new Set(["CSC1300", "ECO2301", "HRD4304", "INT4302", "SSC3303", "ART1305", "MTH1305", "FYE1102", "GEO1301", "COM1301"]);

// A page whose columns hold the given lines. As OCR does, the i-th left and right lines come back
// as one line running across both columns.
function page(n: number, left: string[], right: string[] = [], confidence = 90): OcrPage {
  const words = (line: string | undefined, column: number, i: number) => {
    let x = column * 500 + 20;
    return (line ?? "").split(" ").filter(Boolean).map((text) => {
      const w = { text, x0: x, x1: x + text.length * 8, y0: 100 + i * 30, y1: 118 + i * 30, confidence };
      x += text.length * 8 + 8;
      return w;
    });
  };
  const count = Math.max(left.length, right.length);
  const lines = Array.from({ length: count }, (_, i) => [...words(left[i], 0, i), ...words(right[i], 1, i)]);
  return { page: n, width: 1000, lines };
}

describe("readNumber", () => {
  it("reads numbers with and without their decimal point", () => {
    expect(readNumber("3.00")).toBe(3);
    expect(readNumber("300")).toBe(3);
    expect(readNumber("1200")).toBe(12);
    expect(readNumber("11.01")).toBe(11.01);
    expect(readNumber("Totals")).toBeNull();
  });
});

describe("readCode", () => {
  it("repairs OCR damage, preferring codes the catalog knows", () => {
    expect(readCode("©SC1300", KNOWN)).toEqual({ code: "CSC1300", sure: false });
    expect(readCode("EC02301", KNOWN)).toEqual({ code: "ECO2301", sure: false });
    expect(readCode("$SC3303", KNOWN)?.code).toBe("SSC3303");
    expect(readCode("INTA302", KNOWN)?.code).toBe("INT4302");
    expect(readCode("HRDA4304", KNOWN)?.code).toBe("HRD4304");
    expect(readCode("ARTA305", KNOWN)?.code).toBe("ART1305");
  });

  it("is sure of a clean known code and keeps a component suffix", () => {
    expect(readCode("MTH1305", KNOWN)).toEqual({ code: "MTH1305", sure: true });
    expect(readCode("BIO1400-L", KNOWN)?.code).toBe("BIO1400-L");
  });

  it("drops stray marks inside a code", () => {
    expect(readCode("C€SC1300", KNOWN)?.code).toBe("CSC1300");
    expect(readCode("§SC3303", KNOWN)?.code).toBe("SSC3303");
  });

  it("reads a component whose dash was misread or whose title is glued on", () => {
    expect(readCode("STA24014L", KNOWN)?.code).toBe("STA2401-L");
    expect(readCode("COM2427-LARTAND", KNOWN)?.code).toBe("COM2427-L");
    expect(readCode("EGR2302-SL", KNOWN)?.code).toBe("EGR2302-SL");
  });
});

describe("readGradeToken", () => {
  it("turns OCR shapes back into grades, never as clean", () => {
    expect(readGradeToken("8")).toEqual({ grade: "B", clean: false });
    expect(readGradeToken("Cc").grade).toBe("C-");
    expect(readGradeToken("c+").grade).toBe("C+");
    expect(readGradeToken("At").grade).toBe("A+");
    expect(readGradeToken("B+")).toEqual({ grade: "B+", clean: true });
  });
});

describe("readScan", () => {
  const scan = readScan(
    [
      page(
        1,
        [
          "Name : Someone Invented", // the header: never becomes a row
          "2022-2023 Academic Year : Fall Semester",
          "©SC1300 Introduction to Computers Cc 300 501",
          "MTH1305 Mathematics for Business c+ 300 6.99 ~~",
          "FYE102 First Year Seminar II P 1.00 0.00",
          "Tem Totals: 7.00 700 7.00 12.00 1.71",
        ],
        [
          "2022:2023 Academic Year; Summer Session",
          "GEO1301 Introduction To Geography Dt 300 3.00",
          "COM1301 Public Speaking A 300.1101",
          "Term Totals: 6.00 6.00 6.00 14.01 2.34",
          "Career Totals: 13.00 13.00 10.00 26.01 2.60",
        ],
      ),
    ],
    KNOWN,
  );
  const byCode = Object.fromEntries(scan.rows.map((r) => [r.code, r]));

  it("finds the semesters and their rows, and nothing from the header", () => {
    expect(scan.terms.map((t) => `${t.term.term} ${t.term.year} ${t.attempted}`)).toEqual(["fall 2022 7", "summer 2023 6"]);
    expect(scan.rows.map((r) => r.code)).toEqual(["CSC1300", "MTH1305", "FYE102", "GEO1301", "COM1301"]);
    expect(scan.careerEarned).toBe(13);
  });

  it("flags the values the mentor must look at", () => {
    expect(byCode.CSC1300).toMatchObject({ grade: "C-", credits: 3, doubtful: ["code"] });
    // A repaired letter the quality points confirm ("c+" worth 6.99 points) needs no flag.
    expect(byCode.MTH1305).toMatchObject({ grade: "C+", doubtful: [] });
    expect(byCode.FYE102.doubtful).toContain("code");
  });

  it("checks grades against the quality points", () => {
    // "Dt": D (1.00 x 3 = 3.00) with its repeat star read as "+".
    expect(byCode.GEO1301).toMatchObject({ grade: "D", repeat: "*" });
    // An A read cleanly but worth 11.01 points: it is an A-, and the cell is flagged.
    expect(byCode.COM1301).toMatchObject({ grade: "A", credits: 3, doubtful: ["grade"] });
  });

  it("compares each semester with its printed Term Totals", () => {
    expect(termProblems(scan, scan.rows)).toEqual([]);
    const lost = scan.rows.filter((r) => r.code !== "MTH1305");
    expect(termProblems(scan, lost)).toEqual([{ term: { term: "fall", year: 2022 }, sum: 4, printed: 7 }]);
  });
});

describe("scanToParsed", () => {
  it("applies the transcript rules to the checked rows", () => {
    const term = { term: "fall" as const, year: 2023 };
    const later = { term: "spring" as const, year: 2024 };
    const parsed = scanToParsed(
      [
        { id: "a", term, code: "GEO1301", title: "", grade: "D", credits: 3, repeat: "*", doubtful: [] },
        { id: "b", term: later, code: "GEO1301", title: "", grade: "A", credits: 3, repeat: "R", doubtful: [] },
        { id: "c", term, code: "BIO1400-L", title: "", grade: "NG", credits: 0, repeat: "", doubtful: [] },
        { id: "d", term, code: "CSC2309", title: "", grade: "B", credits: 3, repeat: "", doubtful: [] },
        { id: "e", term, code: "FYE102", title: "", grade: "P", credits: 1, repeat: "", doubtful: ["code"] },
      ],
      120,
    );
    expect(parsed.completed.map((c) => `${c.code} ${c.grade}`)).toEqual(["CSC3308 B", "GEO1301 A"]);
    expect(parsed.superseded.map((c) => c.code)).toEqual(["GEO1301"]);
    expect(parsed.renamed).toEqual([{ from: "CSC2309", to: "CSC3308" }]);
    expect(parsed.warnings[0]).toMatch(/FYE102/);
    expect(parsed.careerEarned).toBe(120);
  });
});
