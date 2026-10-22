import { describe, expect, it } from "vitest";

import type { Course } from "./audit";
import { formCredits, formKeywords, readFormKeywords, row, signedForm } from "./prereg";
import type { FormPayload } from "./users";

const catalog = new Map<string, Course>([
  ["COM2404", { code: "COM2404", title: "Introduction to Film Making", credits: 3, offered: [], prereq: null, coreqs: [], degree_credit: true }],
]);

const payload: FormPayload = {
  v: 1,
  form: "AUI pre-registration form",
  code: "7KQ2M-9XD4R",
  student: { name: "Sara El Amrani", student_id: "112233" },
  school: "SSE",
  program: "Bachelor of Science in Computer Science",
  degree: "Computer Systems",
  term: "summer",
  year: 2027,
  courses: ["COM2404"],
  alternates: ["ART1302"],
  mentor: { name: "Amal", approved_at: "2027-04-02T10:00:00+00:00" },
  advisor: { name: "Dr. Idrissi", cleared_at: "2027-04-03T10:00:00+00:00" },
};

describe("form rows", () => {
  it("split the department off the code and take the title and credits from the catalog", () => {
    expect(row("COM2404", catalog)).toEqual({ department: "COM", title: "Introduction to Film Making", code: "COM2404", credits: 3 });
    expect(row("ART1302", catalog)).toEqual({ department: "ART", title: "", code: "ART1302", credits: null });
  });

  it("an approved form shows exactly the signed courses", () => {
    const f = signedForm(payload, catalog);
    expect([f.code, f.courses.map((r) => r.code), f.alternates.map((r) => r.code), formCredits(f)]).toEqual([
      "7KQ2M-9XD4R",
      ["COM2404"],
      ["ART1302"],
      3,
    ]);
  });
});

describe("PDF keywords", () => {
  it("carry the payload and signature both ways, names with accents included", () => {
    const accented = { ...payload, student: { name: "Saïd Benali", student_id: "112233" } };
    expect(readFormKeywords(formKeywords(accented, "ab12"))).toEqual({ payload: accented, signature: "ab12" });
  });

  it("read nothing from other PDFs", () => {
    expect(readFormKeywords("")).toBeNull();
    expect(readFormKeywords("degree plan, AUI")).toBeNull();
    expect(readFormKeywords("lumen-form not-base64 sig")).toBeNull();
  });
});
