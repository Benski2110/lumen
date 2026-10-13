// Which catalog edition a student follows. The rules of the edition in force when they
// entered apply to them (ASSUMPTIONS A29).

import type { Catalog, TermRef } from "./audit";

export interface EditionChoice {
  year: string; // edition id, e.g. "2023-2025"
  exact: boolean; // false: nothing covers that entry year, so the nearest edition was used
}

// The fall year an academic year started: a spring or summer semester belongs to the year before.
export const academicYearStart = (t: TermRef) => (t.term === "fall" ? t.year : t.year - 1);

// The edition for a first-year entry year. Earlier than every edition: the oldest; later
// than every edition: the newest. `catalogs` are in any order.
export function editionForEntry(catalogs: Catalog[], entryYear: number): EditionChoice | null {
  if (catalogs.length === 0) return null;
  const byAge = [...catalogs].sort((a, b) => a.year.localeCompare(b.year));
  const exact = byAge.find((c) => c.entry_years.includes(entryYear));
  if (exact) return { year: exact.year, exact: true };
  const first = Math.min(...byAge[0].entry_years);
  return { year: (entryYear < first ? byAge[0] : byAge[byAge.length - 1]).year, exact: false };
}

export function describeEdition(c: Catalog): string {
  const years = [...c.entry_years].sort();
  const entered =
    years.length === 0
      ? ""
      : years.length === 1
        ? `entered ${years[0]}`
        : `entered ${years[0]}–${years[years.length - 1]}`;
  return entered ? `${c.year} · ${entered}` : c.year;
}
