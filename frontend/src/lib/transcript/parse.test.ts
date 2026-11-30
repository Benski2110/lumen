import { describe, expect, it } from "vitest";

import { buildReport, buildTranscript, type FixtureRow, type FixtureTerm, type ReportRow, type ReportTerm } from "./fixture";
import { parseTranscript } from "./parse";

const row = (dept: string, number: string, grade: string, extra: Partial<FixtureRow> = {}): FixtureRow => ({
  dept,
  number,
  section: "01",
  title: `${dept} ${number} title`,
  grade,
  credits: 3,
  ...extra,
});

const fall22: FixtureTerm = {
  heading: "2022-2023 Academic Year - Fall Semester",
  rows: [row("CSC", "1401", "B+", { credits: 4 }), row("ENG", "1301", "A-")],
};

const codes = (cs: { code: string }[]) => cs.map((c) => c.code);

describe("parseTranscript", () => {
  it("reads codes, grades, credits and semesters", () => {
    const r = parseTranscript(buildTranscript([fall22]));
    expect(r.warnings).toEqual([]);
    expect(r.completed).toEqual([
      { code: "CSC1401", title: "CSC 1401 title", credits: 4, grade: "B+", term: { term: "fall", year: 2022 } },
      { code: "ENG1301", title: "ENG 1301 title", credits: 3, grade: "A-", term: { term: "fall", year: 2022 } },
    ]);
  });

  it("puts spring and summer in the second year of the academic year", () => {
    const r = parseTranscript(
      buildTranscript([
        fall22,
        { heading: "2022-2023 Academic Year - Spring Semester", rows: [row("MTH", "1303", "C")] },
        { heading: "2022-2023 Academic Year - Summer Session", rows: [row("MTH", "1304", "A+")] },
      ]),
    );
    const when = Object.fromEntries(r.completed.map((c) => [c.code, `${c.term.term} ${c.term.year}`]));
    expect(when).toMatchObject({ CSC1401: "fall 2022", MTH1303: "spring 2023", MTH1304: "summer 2023" });
  });

  it("reads wrapped titles and a grade glued to the title", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2023-2024 Academic Year - Fall Semester",
          rows: [
            row("CSC", "2305", "B+", { title: ["Computer", "Organization and", "Architect"], glue: true }),
            row("CSC", "3329", "C+", { title: "IoT and Big Data Streaming", glue: true }),
            row("COM", "2404", "A", { title: ["Introduction to", "Film Making"] }),
          ],
        },
      ]),
    );
    expect(r.warnings).toEqual([]);
    const byCode = Object.fromEntries(r.completed.map((c) => [c.code, c]));
    expect(byCode.CSC2305).toMatchObject({ grade: "B+", title: "Computer Organization and Architect" });
    expect(byCode.CSC3329).toMatchObject({ grade: "C+", title: "IoT and Big Data Streaming" });
    expect(byCode.COM2404.grade).toBe("A");
  });

  it("marks a replaced attempt printed with \"-\" as still in the GPA, and one with \"*\" as not", () => {
    const r = parseTranscript(
      buildTranscript([
        { heading: "2022-2023 Academic Year - Fall Semester", rows: [row("MTH", "1304", "F"), row("MTH", "1303", "F", { repeat: "*" })] },
        { heading: "2022-2023 Academic Year - Spring Semester", rows: [row("MTH", "1304", "B"), row("MTH", "1303", "C", { repeat: "R" })] },
      ]),
    );
    expect(r.superseded.map((c) => [c.code, c.grade, c.countsInGpa ?? false])).toEqual(
      expect.arrayContaining([
        ["MTH1304", "F", true],
        ["MTH1303", "F", false],
      ]),
    );
    expect(r.completed.map((c) => [c.code, c.grade])).toEqual([
      ["MTH1304", "B"],
      ["MTH1303", "C"],
    ]);
  });

  it("keeps the counting attempt of a repeated course and lists the replaced one", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2022-2023 Academic Year - Spring Semester",
          rows: [row("CSC", "2302", "D", { repeat: "*" }), row("MTH", "1303", "F", { repeat: "*" })],
        },
        {
          heading: "2023-2024 Academic Year - Fall Semester",
          rows: [row("CSC", "2302", "A-", { repeat: "R" }), row("MTH", "1303", "B", { repeat: "R" })],
        },
      ]),
    );
    expect(r.completed.map((c) => `${c.code}:${c.grade}`).sort()).toEqual(["CSC2302:A-", "MTH1303:B"]);
    expect(r.superseded.map((c) => `${c.code}:${c.grade}`).sort()).toEqual(["CSC2302:D", "MTH1303:F"]);
  });

  it("reads the withdrawal grades W, WF and WP", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2022-2023 Academic Year - Fall Semester",
          rows: [row("CSC", "2302", "WF"), row("MTH", "1303", "WP"), row("MTH", "1304", "W")],
        },
      ]),
    );
    expect(r.warnings).toEqual([]);
    expect(r.completed.map((c) => `${c.code}:${c.grade}`).sort()).toEqual(["CSC2302:WF", "MTH1303:WP", "MTH1304:W"]);
  });

  it("keeps the latest of two attempts that are both unmarked", () => {
    const r = parseTranscript(
      buildTranscript([
        { heading: "2022-2023 Academic Year - Fall Semester", rows: [row("CSC", "2302", "F")] },
        { heading: "2023-2024 Academic Year - Spring Semester", rows: [row("CSC", "2302", "B")] },
      ]),
    );
    expect(r.completed.map((c) => c.grade)).toEqual(["B"]);
    expect(r.superseded.map((c) => c.grade)).toEqual(["F"]);
  });

  it("keeps failed and withdrawn courses, and reads CR as P", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2022-2023 Academic Year - Fall Semester",
          rows: [row("MTH", "1304", "F"), row("CSC", "2305", "W"), row("FRN", "3210", "CR", { credits: 2 }), row("FYE", "1101", "P", { credits: 1 })],
        },
      ]),
    );
    expect(Object.fromEntries(r.completed.map((c) => [c.code, c.grade]))).toEqual({
      MTH1304: "F",
      CSC2305: "W",
      FRN3210: "P",
      FYE1101: "P",
    });
  });

  it("reads courses in progress separately and does not check that semester's total", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2026-2027 Academic Year - Fall Semester",
          rows: [row("CSC", "3328", "WIP"), row("EGR", "4402", "WIP", { credits: 4 })],
          total: 0,
        },
      ]),
    );
    expect(r.completed).toEqual([]);
    expect(codes(r.inProgress)).toEqual(["CSC3328", "EGR4402"]);
    expect(r.inProgress[0].term).toEqual({ term: "fall", year: 2026 });
    expect(r.warnings).toEqual([]);
  });

  it("skips lab rows and notes a service-learning component", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2024-2025 Academic Year - Spring Semester",
          rows: [
            row("COM", "2301", "A", { section: "03" }),
            row("COM", "2301", "P", { section: "03 SL", credits: 1 }),
            row("PHY", "1401", "B-", { credits: 4 }),
            row("PHY", "1401", "NG", { section: "09 L", credits: 0 }),
          ],
        },
      ]),
    );
    expect(r.warnings).toEqual([]);
    expect(codes(r.completed)).toEqual(["COM2301", "PHY1401"]);
    expect(r.serviceLearning.map((c) => [c.code, c.grade, c.credits])).toEqual([["COM2301", "P", 1]]);
  });

  it("follows a table over a page break", () => {
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2023-2024 Academic Year - Fall Semester",
          rows: [row("CSC", "2302", "A"), row("CSC", "2306", "B"), row("MTH", "2301", "C"), row("PHY", "1401", "D")],
          pageBreakAfter: 2,
        },
      ]),
    );
    expect(r.warnings).toEqual([]);
    expect(codes(r.completed)).toEqual(["CSC2302", "CSC2306", "MTH2301", "PHY1401"]);
  });

  it("ignores the printed date and page numbers, whatever their format", () => {
    // The first row of a page sits right under the browser's date line ("9/28/26, 3:16 AM").
    const r = parseTranscript(
      buildTranscript([
        {
          heading: "2025-2026 Academic Year - Fall Semester",
          rows: [row("CSC", "2302", "A"), row("MTH", "1311", "C+")],
          pageBreakAfter: 1,
        },
      ]),
    );
    expect(r.warnings).toEqual([]);
    expect(codes(r.completed)).toEqual(["CSC2302", "MTH1311"]);
  });

  it("drops the browser's page title even when the PDF splits it into fragments", () => {
    // pdf.js splits the title at the "fi" ligature ("My Unof" + "fi" + "cial Transcript - …"); the
    // fragments sit just above the first row of the next page and used to be glued to its grade.
    const pieces = buildTranscript([
      {
        heading: "2025-2026 Academic Year - Fall Semester",
        rows: [row("CSC", "2302", "A"), row("HUM", "3399", "A"), row("MTH", "1311", "C+")],
        pageBreakAfter: 1,
      },
    ]);
    const title = pieces.findIndex((p) => p.page === 2 && p.text.startsWith("My Unofficial Transcript"));
    const { x, y } = pieces[title];
    const fragments = ["My Unof", "fi", "cial Transcript - Unof", "fi", "cial Transcript Details | Portal"];
    pieces.splice(title, 1, ...fragments.map((text, i) => ({ page: 2, x: x + i * 40, y, text })));
    const r = parseTranscript(pieces);
    expect(r.warnings).toEqual([]);
    expect(r.completed.map((c) => [c.code, c.grade])).toEqual([
      ["CSC2302", "A"],
      ["HUM3399", "A"],
      ["MTH1311", "C+"],
    ]);
  });

  it.each(["30/9/2026, 2:26 pm", "9/28/26, 3:16 AM", "2026-09-28, 15:16", "28.09.2026, 3:16:05 PM", "3/3", "1 of 6"])(
    "treats %s as page noise",
    (text) => {
      const pieces = buildTranscript([fall22]);
      pieces.push({ page: 1, x: 24, y: 744 + 14, text });
      expect(parseTranscript(pieces).warnings).toEqual([]);
    },
  );

  it("warns when the rows do not add up to the transcript's own total", () => {
    const r = parseTranscript(buildTranscript([{ ...fall22, total: 10 }]));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/Fall 2022.*7 credits.*10/);
  });

  it("warns about a grade Lumen does not use and about transfer credits", () => {
    const r = parseTranscript(
      buildTranscript(
        [{ heading: "2022-2023 Academic Year - Fall Semester", rows: [row("CSC", "1401", "AU", { credits: 4 })] }],
        { transfer: 6 },
      ),
    );
    expect(r.completed).toEqual([]);
    expect(r.warnings.join("\n")).toMatch(/grade "AU"/);
    expect(r.warnings.join("\n")).toMatch(/Transfer credits/);
  });

  it("never carries the student's name into the result", () => {
    const r = parseTranscript(buildTranscript([fall22]));
    expect(JSON.stringify(r)).not.toMatch(/STUDENT|Invented/i);
  });

  it("says so when the file is not a transcript", () => {
    const r = parseTranscript([{ page: 1, x: 10, y: 10, text: "Quarterly report" }]);
    expect(r.completed).toEqual([]);
    expect(r.warnings[0]).toMatch(/No semesters found/);
  });
});

describe("parseTranscript, Transcript report layout", () => {
  const report = (rows: ReportRow[], heading = "2022-2023 Academic Year : Fall Semester"): ReportTerm => ({
    heading,
    rows,
  });
  const r = (code: string, grade: string, extra: Partial<ReportRow> = {}): ReportRow => ({
    code,
    title: `${code} title`,
    grade,
    credits: 3,
    ...extra,
  });

  it("reads codes, grades, credits and semesters, skipping the course type column", () => {
    const res = parseTranscript(
      buildReport([report([r("CSC1402", "B-", { credits: 4 }), r("FAS0210", "P", { type: "LC", credits: 2 })])]),
    );
    expect(res.warnings).toEqual([]);
    expect(res.completed).toEqual([
      { code: "CSC1402", title: "CSC1402 title", credits: 4, grade: "B-", term: { term: "fall", year: 2022 } },
      { code: "FAS0210", title: "FAS0210 title", credits: 2, grade: "P", term: { term: "fall", year: 2022 } },
    ]);
  });

  it("skips labs, records service learning, and reads repeats, withdrawals and work in progress", () => {
    const res = parseTranscript(
      buildReport([
        report(
          [
            r("ENG1301", "F", { repeat: "*" }),
            r("CSC1402", "B", { credits: 4 }),
            r("CSC1402-L", "NG", { type: "NG", credits: 0 }),
            r("MTH2301", "W", { repeat: "*" }),
          ],
          "2021-2022 Academic Year : Fall Semester",
        ),
        report(
          [
            r("ENG1301", "C", { repeat: "R" }),
            r("EGR2302", "C+"),
            r("EGR2302-SL", "P", { type: "PF", credits: 1 }),
            r("MTH2301", "C-", { repeat: "R" }),
          ],
          "2021-2022 Academic Year : Spring Semester",
        ),
        {
          ...report(
            [r("EGR4402", "WIP", { credits: 4 }), r("EGR4402-L", "WIP", { type: "NG", credits: 0 })],
            "2026-2027 Academic Year : Fall Semester",
          ),
          total: 0,
        },
      ]),
    );
    expect(res.warnings).toEqual([]);
    expect(res.completed.map((c) => [c.code, c.grade])).toEqual([
      ["CSC1402", "B"],
      ["ENG1301", "C"],
      ["EGR2302", "C+"],
      ["MTH2301", "C-"],
    ]);
    expect(res.superseded.map((c) => [c.code, c.grade])).toEqual([
      ["ENG1301", "F"],
      ["MTH2301", "W"],
    ]);
    expect(res.serviceLearning.map((c) => [c.code, c.grade, c.credits])).toEqual([["EGR2302", "P", 1]]);
    expect(codes(res.inProgress)).toEqual(["EGR4402"]);
    expect(res.inProgress[0].term).toEqual({ term: "fall", year: 2026 });
  });

  it("joins a semester split over a page break and ignores the page furniture", () => {
    const res = parseTranscript(
      buildReport(
        [
          { ...report([r("EGR3302", "B-"), r("MTH3301", "W", { repeat: "*" })], "2024-2025 Academic Year : Summer Session"), pageBreakAfter: 1, probation: "Warning" },
          report([r("EGR3314", "C-")], "2025-2026 Academic Year : Fall Semester"),
        ],
        { major: "General Engineering" },
      ),
    );
    expect(res.warnings).toEqual([]);
    expect(codes(res.completed)).toEqual(["EGR3302", "EGR3314"]);
    expect(res.completed[0].term).toEqual({ term: "summer", year: 2025 });
    expect(codes(res.superseded)).toEqual(["MTH3301"]);
  });

  it("warns when a semester's rows do not add up to its printed total", () => {
    const res = parseTranscript(buildReport([{ ...report([r("CSC1402", "B")]), total: 6 }]));
    expect(res.warnings).toEqual([
      "Fall 2022: the rows add up to 3 credits but the transcript says 6, so a row may have been missed. Check this semester.",
    ]);
  });
});

describe("older course numbers", () => {
  it("are read under today's number when the catalog says so, and the change is reported", () => {
    const res = parseTranscript(
      buildReport([
        {
          heading: "2023-2024 Academic Year : Spring Semester",
          rows: [
            { code: "CSC2309", title: "Data Analysis", grade: "C+", credits: 3 },
            { code: "CHE1302", title: "General Chemistry II", grade: "A-", credits: 3 },
            { code: "CHE1302-L", title: "General Chemistry II Lab", type: "NG", grade: "NG", credits: 0 },
            { code: "EGR3328", title: "Embedded Systems", grade: "C+", credits: 3 },
          ],
        },
      ]),
    );
    expect(res.warnings).toEqual([]);
    // Only CSC 2309 has a catalog source; other numbers are read as printed.
    expect(res.completed.map((c) => [c.code, c.grade])).toEqual([
      ["CSC3308", "C+"],
      ["CHE1302", "A-"],
      ["EGR3328", "C+"],
    ]);
    expect(res.renamed).toEqual([{ from: "CSC2309", to: "CSC3308" }]);
  });
});

describe("a retake in progress", () => {
  it("leaves the graded attempt counting until the retake has a grade", () => {
    const res = parseTranscript(
      buildTranscript([
        {
          heading: "2026-2027 Academic Year - Fall Semester",
          rows: [row("MTH", "1312", "WIP", { repeat: "R" })],
          total: 0,
        },
        {
          heading: "2025-2026 Academic Year - Summer Session",
          rows: [row("MTH", "1312", "D+")],
        },
      ]),
    );
    expect(res.warnings).toEqual([]);
    expect(res.completed.map((c) => [c.code, c.grade])).toEqual([["MTH1312", "D+"]]);
    expect(codes(res.inProgress)).toEqual(["MTH1312"]);
    expect(res.superseded).toEqual([]);
  });
});

describe("careerEarned", () => {
  it("reads the transcript's own earned total in both layouts", () => {
    expect(parseTranscript(buildTranscript([fall22])).careerEarned).toBe(99);
    const report = buildReport([{ heading: "2022-2023 Academic Year : Fall Semester", rows: [] }]);
    expect(parseTranscript(report).careerEarned).toBe(99);
  });
});

describe("exchange semesters (Transcript report)", () => {
  const r = (code: string, grade: string, extra: Partial<ReportRow> = {}): ReportRow => ({
    code,
    title: `${code} title`,
    grade,
    credits: 3,
    ...extra,
  });
  // An invented exchange semester: the "Exchange Program" row, the partner school's line, then
  // the courses taken there with their own codes, typed and graded TR.
  const exchange: ReportTerm = {
    heading: "2024-2025 Academic Year : Spring Semester",
    rows: [
      r("EXC3333", "NG", { type: "NG", credits: 0, title: "Exchange Program" }),
      r("ABC 1459", "TR", { type: "TR", organization: "NORTHWIND STATE UNIVERSITY OF ARTS" }),
      r("WXYZ1320", "TR", { type: "TR" }),
      r("ECON 101", "TR", { type: "TR" }),
    ],
  };

  it("reads the courses taken on exchange with their school, and nothing else from the semester", () => {
    const res = parseTranscript(buildReport([exchange]));
    expect(res.warnings).toEqual([]);
    expect(res.completed.map((c) => [c.code, c.grade, c.credits, c.exchange])).toEqual([
      ["ABC1459", "TR", 3, "Northwind State University of Arts"],
      ["WXYZ1320", "TR", 3, "Northwind State University of Arts"],
      ["ECON101", "TR", 3, "Northwind State University of Arts"],
    ]);
  });

  it("marks courses before the school line, and in other semesters, as AUI courses", () => {
    const res = parseTranscript(
      buildReport([report([r("CSC1402", "B")]), { ...exchange, rows: [r("CSC2302", "A"), ...exchange.rows] }]),
    );
    const byCode = new Map(res.completed.map((c) => [c.code, c]));
    expect(byCode.get("CSC1402")?.exchange).toBeUndefined();
    expect(byCode.get("CSC2302")?.exchange).toBeUndefined();
    expect(byCode.get("ABC1459")?.exchange).toBe("Northwind State University of Arts");
  });

  it("reads credit granted (CR) when the course type column repeats it", () => {
    const res = parseTranscript(buildReport([report([r("FRN3210", "CR", { type: "CR", credits: 2 })])]));
    expect(res.warnings).toEqual([]);
    expect(res.completed).toMatchObject([{ code: "FRN3210", grade: "P", credited: true, credits: 2 }]);
  });

  function report(rows: ReportRow[]): ReportTerm {
    return { heading: "2022-2023 Academic Year : Fall Semester", rows };
  }
});

describe("intersessions (catalog p. 96)", () => {
  const portal = (heading: string, rows: FixtureRow[]): FixtureTerm => ({ heading, rows });
  const whenOf = (r: ReturnType<typeof parseTranscript>) =>
    Object.fromEntries(r.completed.map((c) => [c.code, `${c.term.term} ${c.term.year}`]));

  it("reads a winter intersession as its own term, in the second year of the academic year", () => {
    const res = parseTranscript(
      buildTranscript([
        { heading: "2024-2025 Academic Year - Fall Semester", rows: [row("CSC", "1401", "B+", { credits: 4 }), row("ENG", "1301", "A-")] },
        portal("2024-2025 Academic Year - Winter Intersession", [row("COM", "3399", "A+")]),
        { heading: "2024-2025 Academic Year - Spring Semester", rows: [row("MTH", "1303", "C")] },
      ]),
    );
    expect(res.warnings).toEqual([]); // no stray heading, no "rows add up to" warning
    expect(whenOf(res)).toMatchObject({ CSC1401: "fall 2024", COM3399: "winter 2025", MTH1303: "spring 2025" });
  });

  it("reads the registrar report's winter intersession the same way", () => {
    const res = parseTranscript(
      buildReport([
        { heading: "2024-2025 Academic Year : Fall Semester", rows: [{ code: "CSC1401", title: "t", grade: "B+", credits: 4 }] },
        { heading: "2024-2025 Academic Year : Winter Intersession", rows: [{ code: "COM3399", title: "t", grade: "A+", credits: 3 }] },
      ]),
    );
    expect(res.warnings).toEqual([]);
    expect(whenOf(res)).toMatchObject({ CSC1401: "fall 2024", COM3399: "winter 2025" });
  });

  it("tells the two summer intersessions apart by a qualifier, else by where they come", () => {
    const early = parseTranscript(
      buildTranscript([
        portal("2025-2026 Academic Year - Summer Intersession", [row("MTH", "1303", "B")]),
        portal("2025-2026 Academic Year - Summer Session", [row("MTH", "1304", "B")]),
        portal("2025-2026 Academic Year - Summer Intersession", [row("PHY", "1401", "B")]),
      ]),
    );
    expect(whenOf(early)).toMatchObject({ MTH1303: "summer_start 2026", MTH1304: "summer 2026", PHY1401: "summer_end 2026" });
    const marked = parseTranscript(
      buildTranscript([portal("2025-2026 Academic Year - Summer Intersession II", [row("MTH", "1303", "B")])]),
    );
    expect(whenOf(marked)).toMatchObject({ MTH1303: "summer_end 2026" });
  });

  it("reads exchange codes that start with a digit or hold slashes and hyphens", () => {
    const rr = (code: string, extra: Partial<ReportRow> = {}): ReportRow => ({
      code,
      title: `${code} title`,
      grade: "TR",
      type: "TR",
      credits: 3,
      ...extra,
    });
    const res = parseTranscript(
      buildReport([
        {
          heading: "2025-2026 Academic Year : Spring Semester",
          rows: [
            { code: "PLE3333", title: "Planned Educational Leave", grade: "NG", type: "NG", credits: 0 },
            rr("440-2215/", { organization: "NORTHWIND TECHNICAL UNIVERSITY" }),
            rr("460-2001/06-460-2"),
            rr("6590102"),
          ],
        },
      ]),
    );
    expect(res.warnings).toEqual([]);
    expect(res.completed.map((c) => [c.code, c.credits, c.exchange])).toEqual([
      ["4402215", 3, "Northwind Technical University"],
      ["4602001064602", 3, "Northwind Technical University"],
      ["6590102", 3, "Northwind Technical University"],
    ]);
  });
});
