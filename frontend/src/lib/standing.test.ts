import { describe, expect, it } from "vitest";

import type { Course, Plan, PlannedTerm, Term } from "./audit";
import { intersessionEligibility, intersessionIssues, isLab, loadAdvice, withIntersessionStanding } from "./standing";

const course = (code: string, credits: number): [string, Course] => [
  code,
  { code, title: code, credits, offered: ["fall", "spring"], prereq: null, coreqs: [], degree_credit: true },
];
const CODES = ["HIS1301", "ACC2301", "MGT3301", "MTH1311", "ENG1301", "ECO2301", "FIN3301", "MKT3301", "GBU3311", "SSC1310"];
const catalog = new Map([...CODES.map((c) => course(c, 3)), course("CHE1401", 4), course("PHY1401", 4), course("CSC1401", 4), course("COM2427", 4)]);

// A plan whose graded semesters each give the GPA of one grade (four 3-credit courses).
const taken = (semesters: [Term, number, string][]): Plan => ({
  program: "BBA",
  terms: [],
  completed: semesters.flatMap(([term, year, grade], s) =>
    [0, 1, 2, 3].map((i) => ({ course: `X${s}${i}`, grade, term, year })),
  ),
});
// The X courses above are graded through a catalog that knows them.
const withTaken = (plan: Plan) => new Map([...catalog, ...(plan.completed ?? []).map((c) => course(c.course, 3))]);

const fall = (courses: string[]): PlannedTerm => ({ term: "fall", year: 2026, courses });
const advise = (plan: Plan, semester: PlannedTerm | null, earned: number | null = 60) => loadAdvice(plan, withTaken(plan), semester, earned);

describe("loadAdvice", () => {
  it("gives the normal load of five courses under a CGPA of 2.50", () => {
    const a = advise(taken([["spring", 2026, "C+"]]), fall(CODES.slice(0, 5)));
    expect(a.cgpa).toBe(2.33);
    expect(a.standing).toBe("good");
    expect(a.limit).toMatchObject({ courses: 5, credits: 17 });
    expect(a.warnings).toEqual([]);
  });

  it("allows a sixth course from a CGPA of 2.50 (19 credits) and 3.00 (20 credits)", () => {
    expect(advise(taken([["spring", 2026, "B-"]]), fall([])).limit).toMatchObject({ courses: 6, credits: 19 });
    expect(advise(taken([["spring", 2026, "B"]]), fall([])).limit).toMatchObject({ courses: 6, credits: 20 });
  });

  it("warns about a sixth course the CGPA does not allow", () => {
    const a = advise(taken([["spring", 2026, "C+"]]), fall(CODES.slice(0, 6)));
    expect(a.warnings).toHaveLength(2); // six courses, and 18 credits over 17
    expect(a.warnings[0]).toContain("6 courses planned in Fall 2026");
  });

  it("says seven courses are never allowed, even with a 4.00", () => {
    const a = advise(taken([["spring", 2026, "A"]]), fall(CODES.slice(0, 7)));
    expect(a.warnings[0]).toContain("no more than six");
  });

  it("limits the lab courses among six under a CGPA of 3.00", () => {
    const six = ["CHE1401", "PHY1401", "CSC1401", ...CODES.slice(0, 3)];
    expect(advise(taken([["spring", 2026, "B-"]]), fall(six)).warnings.some((w) => w.includes("lab courses"))).toBe(true);
    expect(advise(taken([["spring", 2026, "B"]]), fall(six)).warnings.some((w) => w.includes("lab courses"))).toBe(false);
  });

  it("reads only the 4-credit CSC, PHY, CHE and BIO courses as labs", () => {
    expect(isLab("CHE1401", catalog)).toBe(true);
    expect(isLab("COM2427", catalog)).toBe(false);
    expect(isLab("HIS1301", catalog)).toBe(false);
  });

  it("puts a semester GPA between 1.50 and 1.99 on probation: four courses, 13 credits", () => {
    // Fall B, spring C-: the standing follows the latest semester, not the CGPA (2.34).
    const a = advise(taken([["fall", 2025, "B"], ["spring", 2026, "C-"]]), fall(CODES.slice(0, 5)));
    expect(a.standing).toBe("probation");
    expect(a.last).toEqual({ semester: { term: "spring", year: 2026 }, gpa: 1.67 });
    expect(a.limit).toMatchObject({ courses: 4, credits: 13 });
    expect(a.warnings).toHaveLength(2);
    expect(a.notes.length).toBeGreaterThan(0);
  });

  it("calls a semester GPA under 1.50 unsatisfactory", () => {
    expect(advise(taken([["spring", 2026, "D"]]), fall([])).standing).toBe("unsatisfactory");
  });

  it("reduces the load to three courses after two semesters in a row under 2.00", () => {
    const a = advise(taken([["fall", 2025, "C-"], ["spring", 2026, "C-"]]), fall([]));
    expect(a.standing).toBe("continuous");
    expect(a.limit).toMatchObject({ courses: 3, credits: 10 });
  });

  it("ignores a summer when it looks for the latest semester", () => {
    const a = advise(taken([["spring", 2026, "C-"], ["summer", 2026, "A"]]), fall([]));
    expect(a.standing).toBe("probation");
  });

  it("puts a student under 30 credits on the At Risk List: exactly four courses", () => {
    const plan = taken([["spring", 2026, "C-"]]);
    expect(advise(plan, fall(CODES.slice(0, 4)), 12).standing).toBe("at-risk");
    expect(advise(plan, fall(CODES.slice(0, 4)), 12).warnings).toEqual([]);
    expect(advise(plan, fall(CODES.slice(0, 3)), 12).warnings.some((w) => w.includes("must complete 4"))).toBe(true);
    expect(advise(plan, fall(CODES.slice(0, 5)), 12).warnings[0]).toContain("the most allowed here is 4");
  });

  it("notes a load under 12 credits as not full-time", () => {
    const a = advise(taken([["spring", 2026, "B"]]), fall(CODES.slice(0, 3)));
    expect(a.warnings).toEqual(["9 credits planned in Fall 2026: under 12 is not full-time study (p. 103)."]);
  });

  it("gives a new student the normal load and no standing", () => {
    const a = advise({ program: "BBA", terms: [] }, fall(CODES.slice(0, 5)));
    expect(a).toMatchObject({ cgpa: null, last: null, standing: "none", limit: { courses: 5 }, warnings: [] });
  });

  it("follows the summer rules in a summer", () => {
    const summer = (courses: string[]): PlannedTerm => ({ term: "summer", year: 2026, courses });
    expect(advise(taken([["spring", 2026, "B"]]), summer(CODES.slice(0, 3))).warnings).toEqual([]);
    expect(advise(taken([["spring", 2026, "B"]]), summer(CODES.slice(0, 4))).warnings).toHaveLength(2);
    expect(advise(taken([["spring", 2026, "C"]]), summer(CODES.slice(0, 2))).limit).toBeNull();
    expect(advise(taken([["spring", 2026, "B"]]), summer(["CHE1401", "PHY1401", "HIS1301"])).warnings.some((w) => w.includes("Two lab"))).toBe(true);
  });

  it("gives no limit without a semester to review", () => {
    expect(advise(taken([["spring", 2026, "B"]]), null)).toMatchObject({ limit: null, planned: null, warnings: [] });
  });
});

describe("intersessions (catalog p. 96): good academic standing", () => {
  const winter = (courses: string[]): PlannedTerm => ({ term: "winter", year: 2027, courses });
  const planWith = (base: Plan, ...terms: PlannedTerm[]): Plan => ({ ...base, terms });
  const issues = (plan: Plan, earned = 60) => intersessionIssues(plan, withTaken(plan), earned);

  it("asks nothing of a student in good standing, or with no grades yet", () => {
    const good = planWith(taken([["fall", 2025, "B"]]), winter(["HIS1301"]));
    expect(issues(good)).toEqual([]);
    expect(issues(planWith({ program: "BBA", terms: [] }, winter(["HIS1301"])))).toEqual([]);
    expect(intersessionEligibility(good, withTaken(good), 60).level).toBe("ok");
  });

  it("does not look at a plan with no intersession course", () => {
    const poor = planWith(taken([["fall", 2025, "D"], ["spring", 2026, "D"]]), { term: "winter", year: 2027, courses: [] });
    expect(issues(poor)).toEqual([]);
  });

  it("asks for approval on a first probation (a semester under 2.00)", () => {
    const probation = planWith(taken([["fall", 2025, "B"], ["spring", 2026, "C-"]]), winter(["HIS1301"]));
    const found = issues(probation);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ code: "INTERSESSION_STANDING", severity: "warning", course: "HIS1301", term: "Winter 2027" });
    expect(found[0].message).toContain("needs approval");
  });

  it("refuses continuous probation and the Freshman Committee's At Risk List", () => {
    const continuous = planWith(taken([["fall", 2024, "B"], ["spring", 2025, "D"], ["fall", 2025, "D"]]), winter(["HIS1301"]));
    expect(issues(continuous)[0]).toMatchObject({ severity: "error" });
    const atRisk = planWith(taken([["fall", 2025, "D"]]), winter(["HIS1301"]));
    expect(issues(atRisk, 12)[0]).toMatchObject({ severity: "error" });
  });

  it("does not let a good summer or intersession lift a bad standing (pp. 96, 109)", () => {
    const base = taken([["fall", 2024, "B"], ["spring", 2025, "D"], ["fall", 2025, "D"]]);
    const lifted: Plan = {
      ...base,
      completed: [...(base.completed ?? []), ...[0, 1, 2, 3].map((i) => ({ course: `S${i}`, grade: "A", term: "summer" as Term, year: 2026 }))],
    };
    const plan = planWith(lifted, winter(["HIS1301"]));
    expect(issues(plan)[0]).toMatchObject({ severity: "error" });
  });

  it("adds the issue to the audit's answer and fails a plan that is not eligible", () => {
    const plan = planWith(taken([["fall", 2024, "B"], ["spring", 2025, "D"], ["fall", 2025, "D"]]), winter(["HIS1301"]));
    const audit = { valid: true, issues: [], total_credits: 0, earned_credits: 60, requirements: [] };
    const checked = withIntersessionStanding(audit, plan, withTaken(plan));
    expect(checked.valid).toBe(false);
    expect(checked.issues.map((i) => i.code)).toEqual(["INTERSESSION_STANDING"]);
    expect(withIntersessionStanding(audit, { program: "BBA", terms: [] }, catalog)).toBe(audit);
  });
});
