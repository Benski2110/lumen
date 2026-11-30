// The semester an academic-year heading names, for the portal transcript and for a scan of it:
// "2024-2025 Academic Year : Fall Semester", "... : Summer Session" and, since intersessions
// (catalog p. 96), "... : Winter Intersession" or "... : Summer Intersession".
//
// A fall semester belongs to the first year of the academic year; everything else to the second.
// The two summer intersessions (late May, before the summer session, and late August, after it)
// are told apart by a qualifier when the heading has one ("I", "II", "Early", "Late"...), else by
// position: a transcript lists terms in date order, so one after the summer session is the late one
// (assumption A81: no transcript with a summer intersession has been seen).

import type { TermRef } from "@/lib/audit";

const EARLY = /^(i|1|1st|first|early|beginning|start)$/i;
const LATE = /^(ii|2|2nd|second|late|end)$/i;

export function headingTerm(
  first: string,
  second: string,
  season: string,
  kind: string | undefined,
  qualifier: string | undefined,
  summerSessionSeen: boolean,
): TermRef | null {
  const name = season.toLowerCase();
  const inter = /inter/i.test(kind ?? "");
  const year = Number(second);
  if (name === "fall") return { term: "fall", year: Number(first) };
  if (name === "spring") return { term: "spring", year: year };
  if (name === "winter") return { term: "winter", year };
  if (name !== "summer") return null;
  if (!inter) return { term: "summer", year };
  if (qualifier && EARLY.test(qualifier)) return { term: "summer_start", year };
  if (qualifier && LATE.test(qualifier)) return { term: "summer_end", year };
  return { term: summerSessionSeen ? "summer_end" : "summer_start", year };
}
