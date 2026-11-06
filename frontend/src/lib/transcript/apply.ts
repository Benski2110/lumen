// Turns a parsed transcript into plan edits.
//
// The audit catalog only holds the courses the B.Sc. in Computer Science names, but a real
// transcript has many more (minor courses, free electives). Courses outside the catalog
// cannot be audited, so the mentor chooses what each one counts as: a minor slot, a free
// elective slot (credit totals only, ASSUMPTIONS A16) or nothing.

import type { Plan, TermRef } from "@/lib/audit";
import { exchangeKey, isExchange, placeExchange, slotsFor } from "@/lib/exchange";
import { earnsCredit, needsRetake } from "@/lib/grades";
import { addCourse, ensureTerm, isPlaceholder, termKey } from "@/lib/plan";
import type { ParsedTranscript, TranscriptCourse } from "./parse";

export { SLOT_CODES, slotsFor } from "@/lib/exchange";

// "course": an exchange course counts as an AUI course (which one is in `equivalents`).
export type Slot = "skip" | "minor" | "free" | "language" | "course";

// Language courses an international-bac student may take instead of French: French,
// Spanish, German, Korean (A45).
const LANGUAGE_PREFIXES = ["FRN", "SPA", "GER", "KOR"];
export const isLanguage = (code: string) => LANGUAGE_PREFIXES.some((p) => code.startsWith(p));

export const passed = (c: TranscriptCourse) => earnsCredit(c.grade);

// Placement key in the catalog YAML for civic engagement met some other way. Earlier imports set
// it for a service-learning component; the component is now recorded as SL1 instead.
export const CIVIC_PLACEMENT = "CIVIC_ENGAGEMENT_MET";
// The catalog's 1-credit course for a course's service-learning component (A27).
export const SL_COURSE = "SL1";
// The other ways to meet civic engagement (2023-2025: SLP 1101; 2025-2026: CIP 2100): no longer
// needed in a semester once an SL component is recorded.
const CIVIC_COURSES = new Set(["SLP1101", "CIP2100"]);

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

// A course dropped (W) in a semester that is still going: the semester is not over, and the drop
// earns nothing and counts in no GPA, so it is not recorded as taken. Once the semester ends and no
// row is in progress, the next import records it like any other grade.
function droppedWhileUnderway(parsed: ParsedTranscript): (c: { grade: string; term: TermRef }) => boolean {
  const underway = new Set(parsed.inProgress.map((c) => termKey(c.term)));
  return (c) => c.grade === "W" && underway.has(termKey(c.term));
}

export interface Review {
  exchange: TranscriptCourse[]; // completed on exchange (partner codes), placed by the student
  known: TranscriptCourse[]; // completed, in the catalog
  unknown: TranscriptCourse[]; // completed, outside the catalog (or a language course to place)
  progressKnown: TranscriptCourse[];
  progressUnknown: TranscriptCourse[];
  creditedFrench: TranscriptCourse[]; // international bac: French credit granted, not taken; left out
}

// `international`: the student may replace French with a language course (an international bac,
// or a French bac from the 2025-2026 edition on; lib/bac.ts), so French is not required. A French
// course graded CR is credit the university granted, not a class taken, and is left out; French
// courses below FRN 3210 can fill the language slot like any other language course (A45).
export function review(parsed: ParsedTranscript, catalog: ReadonlySet<string>, international = false): Review {
  const exchange = parsed.completed.filter((c) => c.exchange !== undefined);
  const creditedFrench = international ? parsed.completed.filter((c) => c.code.startsWith("FRN") && c.credited) : [];
  const dropped = droppedWhileUnderway(parsed);
  const completed = parsed.completed.filter((c) => !creditedFrench.includes(c) && !exchange.includes(c) && !dropped(c));
  const asLanguage = (c: TranscriptCourse) => international && c.code.startsWith("FRN") && c.code !== "FRN3210";
  const done = {
    yes: completed.filter((c) => catalog.has(c.code) && !asLanguage(c)),
    no: completed.filter((c) => !catalog.has(c.code) || asLanguage(c)),
  };
  return {
    exchange,
    known: done.yes,
    unknown: done.no,
    progressKnown: parsed.inProgress.filter((c) => catalog.has(c.code)),
    progressUnknown: parsed.inProgress.filter((c) => !catalog.has(c.code)),
    creditedFrench,
  };
}

// What each course outside the catalog counts as before the mentor changes anything: for an
// international-bac student the first passed language course fills the language slot; a course
// taken on exchange counts as a free elective until the student says otherwise (A56).
export function defaultChoices(r: Review, international: boolean): Record<string, Slot> {
  const first = international ? r.unknown.find((c) => isLanguage(c.code) && passed(c)) : undefined;
  return {
    ...Object.fromEntries(r.exchange.filter(passed).map((c) => [c.code, "free" as Slot])),
    ...(first ? { [first.code]: "language" as Slot } : {}),
  };
}

export interface Applied {
  plan: Plan;
  slotted: number; // unknown courses placed in a slot
  noRoom: string[]; // unknown courses the mentor chose a slot for but none was left
  exchanged: number; // exchange courses recorded
  unplaced: { code: string; reason: string }[]; // exchange courses that could not be recorded
}

// Merge the transcript into the plan. The transcript wins on grades; everything else the
// mentor entered stays. `choices` maps an unknown course code to the slot it should fill;
// `catalogYear` (the edition the student entered under) is recorded on the plan. `equivalents`
// maps an exchange course chosen as "course" to the AUI course it counts as.
export function applyTranscript(
  plan: Plan,
  parsed: ParsedTranscript,
  catalog: ReadonlySet<string>,
  choices: Record<string, Slot>,
  catalogYear?: string,
  international = false,
  equivalents: Record<string, string> = {},
): Applied {
  const r = review(parsed, catalog, international);
  // An earlier import may have recorded French the student did not take (international bac).
  const notFrench = new Set([...r.creditedFrench, ...r.unknown].map((c) => c.code));
  // Exchange courses on this transcript are recorded afresh below, as now chosen.
  const again = new Set(r.exchange.map((c) => exchangeKey({ exchange: c, term: c.term.term, year: c.term.year })));
  // A drop in a semester still going, recorded by an earlier import, is taken out again.
  const dropped = droppedWhileUnderway(parsed);
  let completed = (plan.completed ?? []).filter(
    (c) =>
      !notFrench.has(c.course) &&
      !(isExchange(c) && again.has(exchangeKey(c))) &&
      !(c.term && c.year && dropped({ grade: c.grade, term: { term: c.term, year: c.year } })),
  );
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
  const chosen = { ...defaultChoices(r, international), ...choices };
  for (const c of r.unknown) {
    const kind = chosen[c.code] ?? "skip";
    if (kind === "skip" || kind === "course" || !passed(c)) continue;
    const slot = slotsFor(kind, catalog).find((s) => !used.has(s));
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
      .map((c) => ({
        course: c.code,
        grade: c.grade,
        term: c.term.term,
        year: c.term.year,
        ...(c.countsInGpa ? { in_gpa: true } : {}),
      })),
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

  // A semester under way holds what the transcript shows and nothing else: courses an earlier
  // import or the planner put there are not being taken.
  const underway = new Map<string, string[]>();
  for (const c of r.progressKnown) underway.set(termKey(c.term), [...(underway.get(termKey(c.term)) ?? []), c.code]);
  next = {
    ...next,
    terms: next.terms.map((t) => (underway.has(termKey(t)) ? { ...t, courses: underway.get(termKey(t))! } : t)),
  };

  // A passed service-learning component meets civic engagement and earns its credit (A27).
  const sl = parsed.serviceLearning.find(passed);
  if (sl && catalog.has(SL_COURSE)) {
    next = {
      ...next,
      completed: [
        ...(next.completed ?? []).filter((c) => c.course !== SL_COURSE),
        { course: SL_COURSE, grade: sl.grade, term: sl.term.term, year: sl.term.year, title: `${sl.code} SL · ${sl.title}` },
      ],
      placements: (next.placements ?? []).filter((p) => p !== CIVIC_PLACEMENT),
      terms: next.terms.map((t) => ({ ...t, courses: t.courses.filter((c) => !CIVIC_COURSES.has(c)) })),
    };
  }
  // Exchange courses: each as the student chose, kept with the partner school's course (A56).
  let exchanged = 0;
  const unplaced: Applied["unplaced"] = [];
  for (const c of r.exchange) {
    const kind = chosen[c.code] ?? "skip";
    if (kind === "skip" || !passed(c)) continue;
    const counts = kind === "course" ? (equivalents[c.code] ?? "").trim() : kind;
    if (!counts) {
      unplaced.push({ code: c.code, reason: "no AUI course chosen" });
      continue;
    }
    const placed = placeExchange(
      next,
      {
        origin: { code: c.code, title: c.title, school: c.exchange ?? "", credits: c.credits },
        term: c.term.term,
        year: c.term.year,
        grade: c.grade,
        countsAs: counts,
      },
      catalog,
    );
    if ("error" in placed) {
      unplaced.push({ code: c.code, reason: placed.error });
      continue;
    }
    next = placed.plan;
    exchanged += 1;
  }
  return { plan: next, slotted, noRoom, exchanged, unplaced };
}

export interface Uncounted {
  code: string;
  credits: number;
  reason: "non-degree" | "French credit (CR)" | "left on Skip";
}

// Passed transcript courses that add no degree credit in Lumen, to explain why its earned total
// can be lower than the transcript's: non-degree credit (FAS 0210, A6), French credit granted to
// an international-bac student (A45), and courses outside the catalog left on Skip (A28).
export function uncounted(
  r: Review,
  choices: Record<string, Slot>,
  nonDegree: ReadonlySet<string>,
  international: boolean,
): Uncounted[] {
  const chosen = { ...defaultChoices(r, international), ...choices };
  return [
    ...r.known.filter((c) => passed(c) && nonDegree.has(c.code)).map((c) => ({ c, reason: "non-degree" as const })),
    ...r.creditedFrench.map((c) => ({ c, reason: "French credit (CR)" as const })),
    ...[...r.unknown, ...r.exchange]
      .filter((c) => passed(c) && (chosen[c.code] ?? "skip") === "skip")
      .map((c) => ({ c, reason: "left on Skip" as const })),
  ].map(({ c, reason }) => ({ code: c.code, credits: c.credits, reason }));
}
