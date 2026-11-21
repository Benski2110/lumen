// Which catalog edition a student follows. The rules of the edition in force when they
// entered apply to them (ASSUMPTIONS A29).

import type { Catalog, Plan, TermRef } from "./audit";

export interface EditionChoice {
  year: string; // edition id, e.g. "2023-2025"
  exact: boolean; // false: nothing covers that entry year, so the nearest edition was used
}

// The fall year an academic year started: a spring or summer semester belongs to the year before.
export const academicYearStart = (t: TermRef) => (t.term === "fall" ? t.year : t.year - 1);

// The edition for a first-year entry year. Earlier than every edition: the oldest; later
// than every edition: the newest. `catalogs` are in any order.
export function editionForEntry(catalogs: Catalog[], entryYear: number): EditionChoice | null {
  // A provisional edition (built from a chart, not a published catalog) is chosen by hand, never from an entry year.
  const settled = catalogs.filter((c) => !c.provisional);
  if (settled.length === 0) return null;
  const byAge = [...settled].sort((a, b) => a.year.localeCompare(b.year));
  const exact = byAge.find((c) => c.entry_years.includes(entryYear));
  if (exact) return { year: exact.year, exact: true };
  const first = Math.min(...byAge[0].entry_years);
  return { year: (entryYear < first ? byAge[0] : byAge[byAge.length - 1]).year, exact: false };
}

export function describeEdition(c: Catalog): string {
  if (c.provisional) return `${c.year} · provisional`;
  const years = [...c.entry_years].sort();
  const entered =
    years.length === 0
      ? ""
      : years.length === 1
        ? `entered ${years[0]}`
        : `entered ${years[0]}–${years[years.length - 1]}`;
  return entered ? `${c.year} · ${entered}` : c.year;
}

// The edition whose rules apply to a saved plan: its own choice; a plan saved before editions
// existed (no key at all) follows the oldest; a fresh plan (null) follows its first semester,
// read as the year the student entered. Undefined until the catalogs are known. Everything
// that checks a plan (planner, Home, mentor dashboard, Advisor) must use this, or the same plan
// is checked against different rules in different places.
export function planEdition(plan: Plan, start: TermRef, catalogs: Catalog[] | undefined): string | undefined {
  if (plan.catalog_year) return plan.catalog_year;
  if (!catalogs || catalogs.length === 0) return undefined;
  if (plan.catalog_year === null) return editionForEntry(catalogs, academicYearStart(start))?.year;
  return [...catalogs].filter((c) => !c.provisional).sort((a, b) => a.year.localeCompare(b.year))[0].year;
}

// The plan as the audit service should check it: with its edition filled in.
export const withEdition = (plan: Plan, start: TermRef, catalogs: Catalog[] | undefined): Plan => ({
  ...plan,
  catalog_year: planEdition(plan, start, catalogs),
});

