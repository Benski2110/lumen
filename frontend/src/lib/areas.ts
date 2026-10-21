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
