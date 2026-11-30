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
//
// The registrar's "Transcript report" printout is read by the same code: there a heading reads
// "2025-2026 Academic Year : Fall Semester", the header row says "Course Number", "CR Type Grade",
// "Rpt" and "Hrs Att", a course is one line with its code unspaced ("CSC1402", "CSC1402-L",
// "EGR2302-SL"), a course type (LG, NG, PF, LC) sits before the grade, and a semester that runs
// over a page break repeats its heading.

import type { TermRef } from "@/lib/audit";
import { termLabel, termOrder } from "../plan";
import { headingTerm } from "./heading";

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
  // Taken on exchange (or transferred): the partner school as printed ("" when none is), and
  // the partner's own code in `code` (A56).
  exchange?: string;
  // An attempt a later one replaced that the transcript still prints with "-" rather than the
  // "*" repeat mark: AUI keeps counting it in the cumulative GPA (A62).
  countsInGpa?: boolean;
}

export interface ParsedTranscript {
  completed: TranscriptCourse[]; // attempts that count (including failed and withdrawn)
  inProgress: TranscriptCourse[]; // WIP rows
  superseded: TranscriptCourse[]; // earlier attempts a later repeat replaced
  serviceLearning: TranscriptCourse[]; // "SL" component rows (1 credit each): civic engagement
  renamed: { from: string; to: string }[]; // older numbers read under today's (A48)
  careerEarned: number | null; // the transcript's own career earned credits, for comparison
  warnings: string[];
}

// Older or cross-listed numbers that AUI transcripts still show, read under the number the
// latest catalog uses, so a plan only ever holds today's codes (A48). CSC 2309: the 2024-2025
// catalog lists "CSC 3308/2309" (p. 147).
export const LATEST: Record<string, string> = { CSC2309: "CSC3308" };

// The grades the audit service knows.
export const GRADES = new Set(["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "P", "NRP", "W", "WF", "WP", "TR"]);
// Every grade token the transcript can print, for splitting a grade off a glued title.
const TOKENS = new Set([...GRADES, "CR", "NG", "WIP", "IP", "I", "AU", "NP", "D-"]);

const HEADING = /^(\d{4})-(\d{4}) Academic Year\s*[-:]\s*(Fall|Spring|Summer|Winter) (Semester|Session|Intersession)(?:\s+(\S+))?/;
// "COM 2404 01 L" (section, then a component) or "CSC1402-L" (no section).
const COURSE = /^([A-Z]{2,4})\s*(\d{4})(?:\s+(\d{1,3}))?(?:\s*-?\s*([A-Z]{1,3}))?$/;
const NUMBER = /^-?\d+\.\d\d$/;
const FOREIGN_COURSE = /^[A-Z0-9][A-Z0-9 ./-]{1,24}$/i; // e.g. "ECON 101", "6590102", "440-2215/", "460-2001/06-460-2"
const ORGANIZATION = /^Organization\s*:\s*(.*)$/;
const TOTALS = /^(?:Division )?(Term|Career) Totals\s*:\s*(-?\d+\.\d\d)?/;
// Transcript report: a course type column before the grade.
// CR (credit granted) and TR (transfer, e.g. exchange) repeat themselves as the grade.
const COURSE_TYPES = new Set(["LG", "NG", "PF", "LC", "AU", "CR", "TR"]);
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
    // Transcript report: the division, advisor and page lines (the ID line is dropped below).
    "Undergraduate Division",
    String.raw`Advisors\s*:.*`,
    String.raw`Page\s*:\s*\d+\s*of\s*\d+`,
  ]
    .map((alternative) => `(?:${alternative})`)
    .join("|")
    .replace(/^/, "^(?:")
    .concat(")$"),
  "i",
);

// The browser's page title can arrive in fragments: pdf.js splits it at the "fi" ligature ("My
// Unof", "fi", "cial Transcript - …"), so no single piece matches PAGE_NOISE. A line whose pieces,
// joined, read as that title or the page address is dropped whole; otherwise the fragments right
// above a page's first row were glued to its grade and the course was lost.
const TITLE_LINE = /My Unofficial Transcript|Unofficial Transcript Details|my\.aui\.ma\/ICS/i;

function titleLinePieces(pieces: TextPiece[]): Set<TextPiece> {
  const drop = new Set<TextPiece>();
  for (const p of pieces) {
    if (drop.has(p)) continue;
    const line = pieces.filter((q) => q.page === p.page && Math.abs(q.y - p.y) <= SAME_LINE);
    const joined = [...line].sort((a, b) => a.x - b.x).map((q) => q.text).join("");
    if (TITLE_LINE.test(joined)) line.forEach((q) => drop.add(q));
  }
  return drop;
}

const HEADER_ROW_SPAN = 12; // header words ("Attempted" / "Credits") sit within this of "Course"
const SAME_LINE = 3;
const MAX_ROW_REACH = 26; // a piece further than this from a row's credits belongs to no row

interface Columns {
  title: number;
  grade: number;
  repeat: number;
  numbers: number;
  typed: boolean; // a course type column (LG, NG...) shares the grade cell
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

const order = termOrder;
export const label = termLabel;
const near = (a: TextPiece, b: TextPiece, span: number) => a.page === b.page && Math.abs(a.y - b.y) <= span;

export function parseTranscript(pieces: TextPiece[]): ParsedTranscript {
  const out: ParsedTranscript = {
    completed: [],
    inProgress: [],
    superseded: [],
    serviceLearning: [],
    renamed: [],
    careerEarned: null,
    warnings: [],
  };

  // The Transcript report's "ID :" line: the label and the number beside it are never read.
  const idLines = pieces.filter((p) => /^ID\s*:/.test(p.text.trim()));
  const title = titleLinePieces(pieces);
  const sorted = pieces
    .filter((p) => p.text.trim() && !PAGE_NOISE.test(p.text.trim()) && !title.has(p))
    .filter((p) => !idLines.some((id) => near(p, id, SAME_LINE)))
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

  settle(attempts, out);
  return out;
}

// "*" marks an attempt that a later repeat replaced; only the counting attempts remain. A
// retake still in progress replaces nothing yet: the graded attempt keeps counting (a D or D+
// keeps its credits, A24) and the retake is planned in its semester. Also used for scans.
export function settle(attempts: { course: TranscriptCourse; repeat: string }[], out: ParsedTranscript) {
  const latest = new Map<string, TranscriptCourse>();
  const marks = new Map<TranscriptCourse, string>();
  // Replaced by a later attempt; printed with "-", AUI still counts the grade in the CGPA.
  const replace = (c: TranscriptCourse) => out.superseded.push(marks.get(c) === "-" ? { ...c, countsInGpa: true } : c);
  for (const { course, repeat } of attempts) {
    marks.set(course, repeat);
    if (repeat === "*") {
      out.superseded.push(course);
      continue;
    }
    if (course.grade === "") {
      out.inProgress.push(course);
      continue;
    }
    const seen = latest.get(course.code);
    if (!seen || order(course.term) >= order(seen.term)) {
      if (seen) replace(seen);
      latest.set(course.code, course);
    } else {
      replace(course);
    }
  }
  const byTerm = (a: TranscriptCourse, b: TranscriptCourse) => order(a.term) - order(b.term);
  out.completed.push(...latest.values());
  out.completed.sort(byTerm);
  out.inProgress.sort(byTerm);
}

// Turn the pieces into semester blocks: drop the header and totals rows (keeping what they say),
// then group what remains under the heading above it.
function toBlocks(sorted: TextPiece[], out: ParsedTranscript): Block[] {
  const dropped = new Set<TextPiece>();
  const markers = new Map<TextPiece, Item>();

  for (const p of sorted) {
    const isGrade = (q: TextPiece) => /(^|\s)Grade$/.test(q.text);
    if (/^Course( Number)?$/.test(p.text) && sorted.some((q) => isGrade(q) && near(q, p, SAME_LINE))) {
      const around = sorted.filter((q) => near(q, p, HEADER_ROW_SPAN));
      const x = (word: RegExp) => around.find((q) => word.test(q.text))?.x;
      const gradeHeader = around.find(isGrade);
      const [title, repeat, numbers] = [x(/^Title$/), x(/^(Repeat|Rpt)$/), x(/^(Attempted|Hrs Att)$/)];
      around.forEach((q) => dropped.add(q));
      if (title !== undefined && gradeHeader && repeat !== undefined && numbers !== undefined) {
        const typed = /CR Type/.test(gradeHeader.text);
        markers.set(p, { kind: "header", columns: { title, grade: gradeHeader.x, repeat, numbers, typed } });
      }
    }
    const totals = TOTALS.exec(p.text);
    if (totals) {
      const line = sorted.filter((q) => near(q, p, SAME_LINE));
      line.forEach((q) => dropped.add(q));
      // The Transcript report prints the numbers as their own pieces: the first is Attempted.
      const first = totals[2] ?? line.filter((q) => q.x > p.x && NUMBER.test(q.text)).sort((a, b) => a.x - b.x)[0]?.text;
      const isTerm = totals[1] === "Term" && !p.text.startsWith("Division");
      markers.set(p, { kind: "total", attempted: isTerm && first !== undefined ? Number(first) : NaN });
      // Career totals: attempted, then earned. The latest semester's is the largest.
      if (totals[1] === "Career") {
        const numbers = [
          ...(totals[2] !== undefined ? [totals[2]] : []),
          ...line.filter((q) => q.x > p.x && NUMBER.test(q.text)).sort((a, b) => a.x - b.x).map((q) => q.text),
        ];
        if (numbers.length > 1) out.careerEarned = Math.max(out.careerEarned ?? 0, Number(numbers[1]));
      }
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
  let ended = false; // the Transcript report's degree information closes the record
  for (const p of sorted) {
    if (/^Degree Information\b/.test(p.text)) ended = true;
    if (ended) continue;
    const heading = HEADING.exec(p.text);
    if (heading) {
      const summerSeen = blocks.some((b) => b.term.term === "summer" && b.term.year === Number(heading[2]));
      const ref = headingTerm(heading[1], heading[2], heading[3], heading[4], heading[5], summerSeen);
      if (!ref) continue;
      // A heading repeated at the top of a page continues the semester above it.
      if (current && current.term.term === ref.term && current.term.year === ref.year) continue;
      current = { term: ref, columns: null, pieces: [], totalAttempted: null };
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
  // Transcript report: an exchange semester names the partner school on its own line
  // ("Organization : KANSAI ..."); the rows below it were taken there.
  const schools: { page: number; y: number; name: string }[] = [];
  const orgPieces = new Set<TextPiece>();
  for (const p of block.pieces) {
    const org = ORGANIZATION.exec(p.text.trim());
    if (!org) continue;
    const rest = block.pieces.filter((q) => q !== p && q.page === p.page && Math.abs(q.y - p.y) <= SAME_LINE && q.x > p.x);
    [p, ...rest].forEach((q) => orgPieces.add(q));
    const name = [org[1], ...rest.sort((a, b) => a.x - b.x).map((q) => q.text)].join(" ").trim();
    schools.push({ page: p.page, y: p.y, name: titleCase(name) });
  }
  for (const p of block.pieces) {
    if (orgPieces.has(p)) continue;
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
    const school = schools.filter((s) => s.page < row.page || (s.page === row.page && s.y > row.y)).at(-1)?.name;
    const read = readRow(row, cols, block.term, out, school);
    if (!read) continue;
    if (read.course.grade === "") result.inProgress = true;
    if (read.keep) result.attempts.push({ course: read.course, repeat: read.repeat });
  }
  return result;
}

function readRow(row: Row, cols: Columns, term: TermRef, out: ParsedTranscript, school?: string) {
  const edge = (x: number) => x - 8;
  const inReadingOrder = (a: TextPiece, b: TextPiece) => b.y - a.y || a.x - b.x;
  const cell = (from: number, to: number) =>
    row.pieces.filter((p) => p.x >= from && p.x < to).sort(inReadingOrder);

  const courseText = cell(-Infinity, edge(cols.title)).map((p) => p.text.trim()).join(" ");
  let titlePieces = cell(edge(cols.title), edge(cols.grade));
  let gradePieces = cell(edge(cols.grade), edge(cols.repeat));
  // Transcript report: the course type (LG, NG...) comes first in the same cell.
  if (cols.typed && gradePieces.length > 1 && COURSE_TYPES.has(gradePieces[0].text.trim())) {
    gradePieces = gradePieces.slice(1);
  }
  let grade = gradePieces.map((p) => p.text.trim()).join("");
  const repeat = cell(edge(cols.repeat), edge(cols.numbers)).map((p) => p.text.trim()).join("");

  // A partner school's codes need not look like AUI's ("ECON 101"): kept as printed.
  const foreign = school !== undefined || grade === "TR";
  const match = COURSE.exec(courseText);
  if (!match && !(foreign && FOREIGN_COURSE.test(courseText))) {
    out.warnings.push(`${label(term)}: could not read a course row ("${courseText || "empty"}").`);
    return null;
  }
  const printed = match ? `${match[1]}${match[2]}` : courseText.replace(/[\s./-]+/g, "");
  // A partner school's number is its own, never an older AUI one.
  const code = foreign ? printed : (LATEST[printed] ?? printed);
  if (code !== printed && !match?.[4] && !out.renamed.some((r) => r.from === printed)) {
    out.renamed.push({ from: printed, to: code });
  }
  const section = match?.[3];
  const suffix = match?.[4] ?? "";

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

  // Lab components (section "L") carry no credit and no grade of their own, nor does the
  // Transcript report's "Exchange Program" row (NG, 0 credits).
  if (suffix === "L" || (grade === "NG" && row.attempted === 0)) return skip;
  // A service-learning component: a 1-credit row beside the course's own row.
  if (suffix === "SL") {
    out.serviceLearning.push({ ...course, grade: grade === "CR" ? "P" : grade });
    return skip;
  }
  if (suffix) {
    out.warnings.push(`${label(term)}: ${code} section "${[section, suffix].filter(Boolean).join(" ")}" was skipped.`);
    return skip;
  }

  if (grade === "WIP" || grade === "IP") return { course: { ...course, grade: "" }, repeat, keep: true };
  if (foreign) course.exchange = school ?? "";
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

// "KANSAI GAIDAI UNIVERSITY" -> "Kansai Gaidai University"; small joining words stay lower case.
const SMALL = new Set(["of", "and", "the", "de", "du", "des", "la", "le", "for", "in", "at"]);
function titleCase(name: string) {
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
