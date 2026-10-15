// Reads an AUI "Unofficial Transcript" (the printed my.aui.ma page) from its positioned text.
//
// Input is pure data (text pieces with page and position), so the parser has no PDF or
// browser dependency; read.ts produces the pieces. The student's name and ID are never
// looked at: only semester headings, course rows and the credit totals are used.
//
// Layout of the printed page, per semester: a heading ("2025-2026 Academic Year - Fall
// Semester"), a header row (Course, Title, Grade, Repeat, credits...), one row per course
// and a "Term Totals" row. A course cell wraps over two lines ("COM" above "2404 01"), a
// title may wrap over several, and a title that runs up to the grade can arrive glued to it
// in one piece ("IoT and Big Data Streaming C+"). Rows are therefore found from their
// credit numbers, and every other piece is attached to the nearest row on its page.

import type { Term, TermRef } from "@/lib/audit";

export interface TextPiece {
  page: number;
  x: number;
  y: number; // PDF coordinates: larger y is higher on the page
  text: string;
}

export interface TranscriptCourse {
  code: string; // "CSC2302"
  title: string;
  credits: number;
  grade: string; // A+ ... F, P, W (the transcript's CR is read as P); "" while in progress
  term: TermRef;
  credited?: boolean; // graded CR: credit the university granted, not a class taken
}

export interface ParsedTranscript {
  completed: TranscriptCourse[]; // attempts that count (including failed and withdrawn)
  inProgress: TranscriptCourse[]; // WIP rows
  superseded: TranscriptCourse[]; // earlier attempts a later repeat replaced
  serviceLearning: TranscriptCourse[]; // "SL" component rows (1 credit each): civic engagement
  warnings: string[];
}

// The grades the audit service knows.
const GRADES = new Set(["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "P", "NRP", "W", "WF", "WP"]);
// Every grade token the transcript can print, for splitting a grade off a glued title.
const TOKENS = new Set([...GRADES, "CR", "NG", "WIP", "IP", "I", "AU", "NP", "D-"]);

const HEADING = /^(\d{4})-(\d{4}) Academic Year - (Fall|Spring|Summer) (?:Semester|Session)/;
const COURSE = /^([A-Z]{2,4})\s*(\d{4})\s+(\d{1,3})(?:\s*([A-Z]{1,3}))?$/;
const NUMBER = /^-?\d+\.\d\d$/;
const TOTALS = /^(Term|Career) Totals:\s*(-?\d+\.\d\d)?/;
// What the browser prints on every page: a date and time (any locale: "30/9/2026, 2:26 pm",
// "9/28/26, 3:16 AM"), the page title and address, and "1 of 6" or "1/3" page numbers. The date
// sits just above the first row of a page, so it must not be taken for part of that row.
const PAGE_NOISE = new RegExp(
  [
    String.raw`\d+\s*(of|/)\s*\d+`,
    String.raw`https?:\/\/\S+`,
    String.raw`\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+\d{1,2}:\d{2}(:\d{2})?\s*([ap]\.?m\.?)?`,
    "My Unofficial Transcript - .*",
    "Transcript report",
    String.raw`Server: \d+`,
  ]
    .map((alternative) => `(?:${alternative})`)
    .join("|")
    .replace(/^/, "^(?:")
    .concat(")$"),
  "i",
);

const HEADER_ROW_SPAN = 12; // header words ("Attempted" / "Credits") sit within this of "Course"
const SAME_LINE = 3;
const MAX_ROW_REACH = 26; // a piece further than this from a row's credits belongs to no row

interface Columns {
  title: number;
  grade: number;
  repeat: number;
  numbers: number;
}

type Item =
  | { kind: "piece"; piece: TextPiece }
  | { kind: "heading"; term: TermRef }
  | { kind: "header"; columns: Columns }
  | { kind: "total"; attempted: number };

interface Block {
  term: TermRef;
  columns: Columns | null;
  pieces: TextPiece[];
  totalAttempted: number | null;
}

const seasonOrder = { spring: 0, summer: 1, fall: 2 } as const;
const order = (t: TermRef) => t.year * 10 + seasonOrder[t.term];
const label = (t: TermRef) => `${t.term[0].toUpperCase()}${t.term.slice(1)} ${t.year}`;
const near = (a: TextPiece, b: TextPiece, span: number) => a.page === b.page && Math.abs(a.y - b.y) <= span;

export function parseTranscript(pieces: TextPiece[]): ParsedTranscript {
  const out: ParsedTranscript = {
    completed: [],
    inProgress: [],
    superseded: [],
    serviceLearning: [],
    warnings: [],
  };

  const sorted = pieces
    .filter((p) => p.text.trim() && !PAGE_NOISE.test(p.text.trim()))
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);

  const blocks = toBlocks(sorted, out);
  if (blocks.length === 0) {
    out.warnings.push("No semesters found. Is this the AUI unofficial transcript PDF?");
    return out;
  }

  const attempts: { course: TranscriptCourse; repeat: string }[] = [];
  for (const block of blocks) {
    const read = readBlock(block, out);
    attempts.push(...read.attempts);
    // The transcript's own total is a check that no row was lost (a semester with courses
    // still in progress does not count them in its total, so it cannot be checked).
    if (block.totalAttempted !== null && !read.inProgress) {
      const sum = Math.round(read.attempted * 100) / 100;
      if (sum !== block.totalAttempted) {
        out.warnings.push(
          `${label(block.term)}: the rows add up to ${sum} credits but the transcript says ` +
            `${block.totalAttempted}, so a row may have been missed. Check this semester.`,
        );
      }
    }
  }

  // "*" marks an attempt that a later repeat replaced; only the counting attempts remain.
  const latest = new Map<string, TranscriptCourse>();
  for (const { course, repeat } of attempts) {
    if (repeat === "*") {
      out.superseded.push(course);
      continue;
    }
    const seen = latest.get(course.code);
    if (!seen || order(course.term) >= order(seen.term)) {
      if (seen) out.superseded.push(seen);
      latest.set(course.code, course);
    } else {
      out.superseded.push(course);
    }
  }
  const byTerm = (a: TranscriptCourse, b: TranscriptCourse) => order(a.term) - order(b.term);
  for (const course of latest.values()) (course.grade === "" ? out.inProgress : out.completed).push(course);
  out.completed.sort(byTerm);
  out.inProgress.sort(byTerm);
  return out;
}

// Turn the pieces into semester blocks: drop the header and totals rows (keeping what they say),
// then group what remains under the heading above it.
function toBlocks(sorted: TextPiece[], out: ParsedTranscript): Block[] {
  const dropped = new Set<TextPiece>();
  const markers = new Map<TextPiece, Item>();

  for (const p of sorted) {
    if (p.text === "Course" && sorted.some((q) => q.text === "Grade" && near(q, p, SAME_LINE))) {
      const around = sorted.filter((q) => near(q, p, HEADER_ROW_SPAN));
      const x = (word: string) => around.find((q) => q.text === word)?.x;
      const [title, grade, repeat, numbers] = [x("Title"), x("Grade"), x("Repeat"), x("Attempted")];
      around.forEach((q) => dropped.add(q));
      if (title !== undefined && grade !== undefined && repeat !== undefined && numbers !== undefined) {
        markers.set(p, { kind: "header", columns: { title, grade, repeat, numbers } });
      }
    }
    const totals = TOTALS.exec(p.text);
    if (totals) {
      sorted.filter((q) => near(q, p, SAME_LINE)).forEach((q) => dropped.add(q));
      markers.set(p, { kind: "total", attempted: totals[1] === "Term" ? Number(totals[2]) : NaN });
    }
    // The summary table at the top lists transfer credits; they are not read.
    if (/^Transfer\b/.test(p.text)) {
      const credits = sorted.find((q) => near(q, p, SAME_LINE) && q.x > p.x && NUMBER.test(q.text));
      if (credits && Number(credits.text) > 0) {
        out.warnings.push("Transfer credits are not read from the transcript; add those courses by hand.");
      }
    }
  }

  const blocks: Block[] = [];
  let current: Block | null = null;
  let columns: Columns | null = null; // a table's columns carry over a page break
  for (const p of sorted) {
    const heading = HEADING.exec(p.text);
    if (heading) {
      const term = heading[3].toLowerCase() as Term;
      // A fall semester belongs to the first year of the academic year, spring and summer to the second.
      current = {
        term: { term, year: Number(term === "fall" ? heading[1] : heading[2]) },
        columns: null,
        pieces: [],
        totalAttempted: null,
      };
      blocks.push(current);
      continue;
    }
    const marker = markers.get(p);
    if (marker?.kind === "header") columns = marker.columns;
    if (marker?.kind === "total" && current && !Number.isNaN(marker.attempted)) {
      current.totalAttempted = marker.attempted;
    }
    if (current && !dropped.has(p) && !marker) {
      current.columns ??= columns;
      current.pieces.push(p);
    }
  }
  for (const b of blocks) b.columns ??= columns;
  return blocks;
}

interface Row {
  page: number;
  y: number;
  attempted: number;
  pieces: TextPiece[];
}

function readBlock(block: Block, out: ParsedTranscript) {
  const result = { attempts: [] as { course: TranscriptCourse; repeat: string }[], attempted: 0, inProgress: false };
  const cols = block.columns;
  if (!cols) return result;
  const numbersFrom = cols.numbers - 8; // cells start a few points left of their header word

  // A row is anchored by its credit numbers: the first of them (Attempted) in the number column.
  const rows: Row[] = [];
  const others: TextPiece[] = [];
  for (const p of block.pieces) {
    if (NUMBER.test(p.text) && p.x >= numbersFrom && p.x <= cols.numbers + 25) {
      rows.push({ page: p.page, y: p.y, attempted: Number(p.text), pieces: [] });
    } else if (p.x < numbersFrom) {
      others.push(p);
    }
  }
  for (const p of others) {
    let nearest: Row | undefined;
    for (const r of rows) {
      if (r.page === p.page && (!nearest || Math.abs(r.y - p.y) < Math.abs(nearest.y - p.y))) nearest = r;
    }
    if (nearest && Math.abs(nearest.y - p.y) <= MAX_ROW_REACH) nearest.pieces.push(p);
    else out.warnings.push(`${label(block.term)}: ignored stray text "${p.text}".`);
  }

  for (const row of rows) {
    result.attempted += row.attempted;
    const read = readRow(row, cols, block.term, out);
    if (!read) continue;
    if (read.course.grade === "") result.inProgress = true;
    if (read.keep) result.attempts.push({ course: read.course, repeat: read.repeat });
  }
  return result;
}

function readRow(row: Row, cols: Columns, term: TermRef, out: ParsedTranscript) {
  const edge = (x: number) => x - 8;
  const inReadingOrder = (a: TextPiece, b: TextPiece) => b.y - a.y || a.x - b.x;
  const cell = (from: number, to: number) =>
    row.pieces.filter((p) => p.x >= from && p.x < to).sort(inReadingOrder);

  const courseText = cell(-Infinity, edge(cols.title)).map((p) => p.text.trim()).join(" ");
  let titlePieces = cell(edge(cols.title), edge(cols.grade));
  let grade = cell(edge(cols.grade), edge(cols.repeat)).map((p) => p.text.trim()).join("");
  const repeat = cell(edge(cols.repeat), edge(cols.numbers)).map((p) => p.text.trim()).join("");

  const match = COURSE.exec(courseText);
  if (!match) {
    out.warnings.push(`${label(term)}: could not read a course row ("${courseText || "empty"}").`);
    return null;
  }
  const code = `${match[1]}${match[2]}`;
  const section = match[3];
  const suffix = match[4] ?? "";

  // A title that runs up to the grade arrives with the grade glued on, on the row's centre line.
  if (!grade) {
    const centre = titlePieces.filter((p) => Math.abs(p.y - row.y) <= SAME_LINE).at(-1);
    const last = centre?.text.trim().split(/\s+/).at(-1) ?? "";
    if (centre && TOKENS.has(last)) {
      grade = last;
      const trimmed = centre.text.trim().slice(0, -last.length).trim();
      titlePieces = titlePieces.map((p) => (p === centre ? { ...p, text: trimmed } : p));
    }
  }
  const title = titlePieces.map((p) => p.text.trim()).filter(Boolean).join(" ");
  const course: TranscriptCourse = { code, title, credits: row.attempted, grade, term };
  const skip = { course, repeat, keep: false };

  // Lab components (section "L") carry no credit and no grade of their own.
  if (suffix === "L") return skip;
  // A service-learning component: a 1-credit row beside the course's own row.
  if (suffix === "SL") {
    out.serviceLearning.push({ ...course, grade: grade === "CR" ? "P" : grade });
    return skip;
  }
  if (suffix) {
    out.warnings.push(`${label(term)}: ${code} section "${section} ${suffix}" was skipped.`);
    return skip;
  }

  if (grade === "WIP" || grade === "IP") return { course: { ...course, grade: "" }, repeat, keep: true };
  if (grade === "CR") {
    course.grade = "P";
    course.credited = true;
  }
  else if (!GRADES.has(grade)) {
    out.warnings.push(`${label(term)}: ${code} has grade "${grade || "?"}", which Lumen does not use; skipped.`);
    return skip;
  }
  return { course, repeat, keep: true };
}
