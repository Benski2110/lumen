// Courses taken on exchange (A56). The plan records each as the AUI course or the open slot it
// counts as, with the partner school's course kept beside it (`exchange`). The student decides
// what each counts as, at transcript import or by hand on their profile; their mentor approves
// each match. An approval is for one match: when the student changes what a course counts as,
// it waits for the mentor again.

import type { CompletedEntry, ExchangeOrigin, Plan, Term } from "@/lib/audit";
import type { Approval } from "@/lib/users";

export type SlotKind = "minor" | "free" | "language";

export const SLOT_CODES: Record<SlotKind, string[]> = {
  minor: ["MINOR1", "MINOR2", "MINOR3", "MINOR4", "MINOR5"],
  free: ["FREE1", "FREE2", "FREE3"],
  // An international-bac student's language course in place of French (A45).
  language: ["LANG1"],
};

// Slots only some editions define (the SSAH programs' third elective, 2025-2026); used only
// where the course list has them.
const EDITION_SLOTS = new Set(["FREE3"]);

// The slots of a kind this edition's course list can take.
export const slotsFor = (kind: SlotKind, catalog: ReadonlySet<string>) =>
  SLOT_CODES[kind].filter((s) => !EDITION_SLOTS.has(s) || catalog.has(s));

const SLOT_KIND: [RegExp, SlotKind][] = [
  [/^FREE\d$/, "free"],
  [/^MINOR\d$/, "minor"],
  [/^LANG1$/, "language"],
];

export type ExchangeEntry = CompletedEntry & { exchange: ExchangeOrigin };

export const isExchange = (c: CompletedEntry): c is ExchangeEntry => !!c.exchange;

export const exchangeEntries = (plan: Plan): ExchangeEntry[] => (plan.completed ?? []).filter(isExchange);

// Identifies one exchange course across edits: the partner's code and the semester taken.
export const exchangeKey = (c: { exchange: { code: string }; term?: Term; year?: number }) =>
  `${c.exchange.code}|${c.term ?? ""}-${c.year ?? ""}`;

// What a course counts as, independent of which numbered slot it happens to fill: "free",
// "minor", "language", or an AUI course code.
export function countsAs(c: CompletedEntry): string {
  return SLOT_KIND.find(([re]) => re.test(c.course))?.[1] ?? c.course;
}

const KIND_LABEL: Record<SlotKind, string> = {
  free: "Free elective",
  minor: "Minor course",
  language: "Language (instead of French)",
};

export function describeCountsAs(value: string, title?: (code: string) => string | undefined): string {
  if (value in KIND_LABEL) return KIND_LABEL[value as SlotKind];
  const name = title?.(value);
  return name ? `${value} ${name}` : value;
}

export type ExchangeStatus = { approved: true; by: string; at: string } | { approved: false };

export function statusOf(c: ExchangeEntry, approvals: readonly Approval[]): ExchangeStatus {
  const a = approvals.find((x) => x.course_key === exchangeKey(c) && x.counts_as === countsAs(c));
  return a ? { approved: true, by: a.mentor_name, at: a.approved_at } : { approved: false };
}

export interface ExchangeInput {
  origin: ExchangeOrigin;
  term: Term;
  year: number;
  grade?: string; // "TR" unless the transcript says otherwise
  countsAs: string; // a slot kind or an AUI course code
}

// Record an exchange course in the plan (replacing the entry with key `replacing`, or the same
// course already recorded). An AUI course it counts as no longer needs to be planned.
export function placeExchange(
  plan: Plan,
  input: ExchangeInput,
  catalog: ReadonlySet<string>,
  replacing?: string,
): { plan: Plan } | { error: string } {
  const key = exchangeKey({ exchange: input.origin, term: input.term, year: input.year });
  const others = (plan.completed ?? []).filter((c) => !isExchange(c) || ![key, replacing].includes(exchangeKey(c)));
  const kind = input.countsAs in KIND_LABEL ? (input.countsAs as SlotKind) : null;

  let course: string;
  if (kind) {
    const used = new Set(others.map((c) => c.course));
    const slot = slotsFor(kind, catalog).find((s) => !used.has(s) && catalog.has(s));
    if (!slot) return { error: `No ${KIND_LABEL[kind].toLowerCase()} slot is left in this program.` };
    course = slot;
  } else {
    course = input.countsAs.replace(/\s+/g, "").toUpperCase();
    if (!catalog.has(course)) return { error: `${course} is not a course in your catalog.` };
    if (others.some((c) => c.course === course)) return { error: `${course} is already among your completed courses.` };
  }

  const entry: ExchangeEntry = {
    course,
    grade: input.grade ?? "TR",
    term: input.term,
    year: input.year,
    ...(kind ? { title: `${input.origin.code} · ${input.origin.title}` } : {}),
    exchange: input.origin,
  };
  return {
    plan: {
      ...plan,
      completed: [...others, entry],
      terms: kind ? plan.terms : plan.terms.map((t) => ({ ...t, courses: t.courses.filter((c) => c !== course) })),
    },
  };
}

export function removeExchange(plan: Plan, key: string): Plan {
  return { ...plan, completed: (plan.completed ?? []).filter((c) => !isExchange(c) || exchangeKey(c) !== key) };
}
