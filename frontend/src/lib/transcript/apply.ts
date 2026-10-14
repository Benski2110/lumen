// Turns a parsed transcript into plan edits.
//
// The audit catalog only holds the courses the B.Sc. in Computer Science names, but a real
// transcript has many more (minor courses, free electives). Courses outside the catalog
// cannot be audited, so the mentor chooses what each one counts as: a minor slot, a free
// elective slot (credit totals only, ASSUMPTIONS A16) or nothing.

import type { Plan, TermRef } from "@/lib/audit";
import { earnsCredit, needsRetake } from "@/lib/grades";
import { addCourse, ensureTerm, isPlaceholder, termKey } from "@/lib/plan";
import type { ParsedTranscript, TranscriptCourse } from "./parse";

export type Slot = "skip" | "minor" | "free";

export const SLOT_CODES: Record<Exclude<Slot, "skip">, string[]> = {
  minor: ["MINOR1", "MINOR2", "MINOR3", "MINOR4", "MINOR5"],
  free: ["FREE1", "FREE2"],
};

export const passed = (c: TranscriptCourse) => earnsCredit(c.grade);

// Placement key in the catalog YAML for "a course with a service-learning component".
export const CIVIC_PLACEMENT = "CIVIC_ENGAGEMENT_MET";

const SEASON = { spring: 0, summer: 1, fall: 2 } as const;

// The earliest semester on the transcript: when the student started.
export function firstTerm(parsed: ParsedTranscript): TermRef | null {
  const all = [...parsed.completed, ...parsed.inProgress].map((c) => c.term);
  if (all.length === 0) return null;
  const when = (t: TermRef) => t.year * 10 + SEASON[t.term];
  return all.reduce((a, b) => (when(b) < when(a) ? b : a));
}

// The latest semester on the transcript: where the rest of the plan starts after.
export function lastTerm(parsed: ParsedTranscript): TermRef | null {
  const all = [...parsed.completed, ...parsed.inProgress].map((c) => c.term);
  if (all.length === 0) return null;
  const when = (t: TermRef) => t.year * 10 + SEASON[t.term];
  return all.reduce((a, b) => (when(b) > when(a) ? b : a));
}

// The specialization whose required courses the student has already taken or is taking
// the most of; none when nothing points to one or two tie.
export function suggestSpecialization(
  parsed: ParsedTranscript,
  specializations: { code: string; required: string[] }[],
): string | null {
  const have = new Set([...parsed.completed, ...parsed.inProgress].map((c) => c.code));
  const scored = specializations
    .map((s) => ({ code: s.code, score: s.required.filter((c) => have.has(c)).length }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return null;
  return scored.length > 1 && scored[1].score === scored[0].score ? null : scored[0].code;
}

export interface Review {
  known: TranscriptCourse[]; // completed, in the catalog
  unknown: TranscriptCourse[]; // completed, outside the catalog
  progressKnown: TranscriptCourse[];
  progressUnknown: TranscriptCourse[];
}

export function review(parsed: ParsedTranscript, catalog: ReadonlySet<string>): Review {
  const split = (courses: TranscriptCourse[]) => ({
    yes: courses.filter((c) => catalog.has(c.code)),
    no: courses.filter((c) => !catalog.has(c.code)),
  });
  const done = split(parsed.completed);
  const doing = split(parsed.inProgress);
  return { known: done.yes, unknown: done.no, progressKnown: doing.yes, progressUnknown: doing.no };
}

export interface Applied {
  plan: Plan;
  slotted: number; // unknown courses placed in a slot
  noRoom: string[]; // unknown courses the mentor chose a slot for but none was left
}

// Merge the transcript into the plan. The transcript wins on grades; everything else the
// mentor entered stays. `choices` maps an unknown course code to the slot it should fill;
// `catalogYear` (the edition the student entered under) is recorded on the plan.
export function applyTranscript(
  plan: Plan,
  parsed: ParsedTranscript,
  catalog: ReadonlySet<string>,
  choices: Record<string, Slot>,
  catalogYear?: string,
): Applied {
  const r = review(parsed, catalog);
  let completed = [...(plan.completed ?? [])];
  // The semester is kept so the planner can lay history out by semester.
  const setGrade = (course: string, grade: string, from: TranscriptCourse, title?: string) => {
    completed = [
      ...completed.filter((c) => c.course !== course),
      { course, grade, term: from.term.term, year: from.term.year, ...(title ? { title } : {}) },
    ];
  };

  for (const c of r.known) setGrade(c.code, c.grade, c);

  // Unknown courses the mentor wants counted take the next free slot of their kind.
  const used = new Set(completed.filter((c) => isPlaceholder(c.course)).map((c) => c.course));
  const noRoom: string[] = [];
  let slotted = 0;
  for (const c of r.unknown) {
    const kind = choices[c.code] ?? "skip";
    if (kind === "skip" || !passed(c)) continue;
    const slot = SLOT_CODES[kind].find((s) => !used.has(s));
    if (!slot) {
      noRoom.push(c.code);
      continue;
    }
    used.add(slot);
    setGrade(slot, c.grade, c, `${c.code} · ${c.title}`);
    slotted += 1;
  }

  // Attempts a later repeat replaced stay in the history, so failed courses remain visible.
  const earlier = [
    ...(plan.earlier_attempts ?? []).filter(
      (a) => !parsed.superseded.some((c) => c.code === a.course && c.term.term === a.term && c.term.year === a.year),
    ),
    ...parsed.superseded
      .filter((c) => catalog.has(c.code) && c.grade !== "")
      .map((c) => ({ course: c.code, grade: c.grade, term: c.term.term, year: c.term.year })),
  ];
  let next: Plan = {
    ...plan,
    completed,
    ...(earlier.length ? { earlier_attempts: earlier } : {}),
    ...(catalogYear ? { catalog_year: catalogYear } : {}),
  };
  // A course passed on the transcript is no longer something to plan; a D or D+ earned its
  // credits but still has to be retaken for the requirement (A24).
  const done = new Set(r.known.filter((c) => passed(c) && !needsRetake(c.grade)).map((c) => c.code));
  next = {
    ...next,
    terms: next.terms.map((t) => ({ ...t, courses: t.courses.filter((c) => !done.has(c)) })),
  };

  // Courses in progress belong in the semester they are being taken.
  for (const c of r.progressKnown) {
    if (next.terms.some((t) => t.courses.includes(c.code))) continue;
    next = ensureTerm(next, c.term);
    next = addCourse(next, termKey(c.term), c.code);
  }

  if (parsed.serviceLearning && !(next.placements ?? []).includes(CIVIC_PLACEMENT)) {
    next = { ...next, placements: [...(next.placements ?? []), CIVIC_PLACEMENT] };
  }
  return { plan: next, slotted, noRoom };
}
