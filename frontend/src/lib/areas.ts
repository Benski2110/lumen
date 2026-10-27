import type { GroupStatus } from "./audit";

// Short tags for requirement areas, shown on course rows and under the planner's progress bar.
// Every program's areas are listed; an area not listed gets its initials, so a tag always fits.
export const AREA_TAGS: Record<string, string> = {
  "Computer Science Core": "CS",
  "Engineering Core": "ENG",
  "General Engineering": "ENG", // BSRESE's engineering core
  "Engineering Management": "EM",
  "Renewable Energy Major": "RE",
  "Mathematics, Sciences and Engineering": "MSE",
  "Mathematics and Basic Sciences": "MBS",
  "SSAH Core": "SSAH",
  "Business Core": "BUS",
  "Major Core": "CORE",
  "Major Optional Courses": "OPT",
  Concentration: "CONC",
  "General Education": "GE",
  Specialization: "SPEC",
  "Engineering Thematic Area": "AREA",
  Minor: "MIN",
  "Free Electives": "FREE",
};

const ORDER = Object.keys(AREA_TAGS);

export function areaTag(area: string): string {
  return (
    AREA_TAGS[area] ??
    area
      .split(/[\s,]+/)
      .filter((w) => w && !/^(and|of|the|&)$/i.test(w))
      .map((w) => w[0].toUpperCase())
      .join("")
      .slice(0, 4)
  );
}

// Areas in display order: the listed ones first, then any other in the order given.
export function byAreaOrder(a: string, b: string): number {
  const rank = (x: string) => (ORDER.includes(x) ? ORDER.indexOf(x) : ORDER.length);
  return rank(a) - rank(b);
}

// The category bar above the semesters: one chip per area with the number of the plan's courses the
// audit counted toward it, then (when there are any) a chip for courses that count toward nothing,
// whose area is NONE.
export const NONE = "—";

export function categoryChips(groups: GroupStatus[], extra: number): { area: string; count: number }[] {
  const areas = [...new Set(groups.map((g) => g.area))].sort(byAreaOrder);
  const chips = areas.map((area) => ({
    area,
    count: groups.filter((g) => g.area === area).reduce((n, g) => n + g.courses.length, 0),
  }));
  return extra > 0 ? [...chips, { area: NONE, count: extra }] : chips;
}

// Whether a course whose area is `area` (undefined: counts toward nothing) is in the picked category.
export const inCategory = (area: string | undefined, focus: string) => (area ?? NONE) === focus;
