// Reads a scanned AUI transcript (the registrar's official copy) from OCR output. Pure data in,
// pure data out: ocr.ts turns the page images into words with boxes, this module turns the words
// into course rows a mentor then checks in a table before anything enters the plan.
//
// OCR misreads exactly what matters (tested 2026-10-19: B as "8", C- as "Cc", A- as "A", decimal
// points dropped, a whole row lost), so nothing here is trusted silently: every repaired or
// doubtful value is flagged, each grade is checked against the row's quality points (grade
// points x credits), and each semester's rows are checked against its printed Term Totals.
//
// Layout of the official copy: two columns per page; per semester a heading ("2022-2023 Academic
// Year : Fall Semester"), one line per course ("CSC1300 Introduction to Computers C- 3.00 5.01",
// with an "R" or "*" repeat mark before the hours), then "Term Totals :" and "Career Totals :".
// The page header (name, ID, address) matches none of these and is never read or shown.

import type { TermRef } from "@/lib/audit";
import { GRADE_POINTS } from "../grades";
import { termOrder } from "../plan";
import { headingTerm } from "./heading";
import { GRADES, LATEST, label, settle, type ParsedTranscript, type TranscriptCourse } from "./parse";

export interface OcrWord {
  text: string;
  x0: number;
  y0: number; // image pixels, y grows downwards
  x1: number;
  y1: number;
  confidence: number; // 0-100
}

export interface OcrPage {
  page: number;
  width: number;
  lines: OcrWord[][]; // OCR text lines, which may run across both columns
}

export type ScanField = "code" | "grade" | "credits";

export interface ScanRow {
  id: string;
  term: TermRef;
  code: string; // with a "-L" / "-SL" component suffix when there is one
  title: string;
  grade: string;
  credits: number;
  repeat: string; // "*" (replaced by a later attempt), "R" or ""
  doubtful: ScanField[]; // cells the mentor must look at
}

export interface ScanTerm {
  term: TermRef;
  attempted: number | null; // the printed Term Totals, when it could be read
}

export interface ScanResult {
  rows: ScanRow[];
  terms: ScanTerm[];
  careerEarned: number | null;
}

// AUI grade points per credit (quality points = points x credits; A+ and A both carry 4.00).
const POINTS = GRADE_POINTS;
// Grades that carry no quality points (pass/fail, labs, withdrawals).
const NO_POINTS = new Set(["P", "NRP", "W", "WF", "WP", "NG", "CR"]);
const ALL_GRADES = new Set([...GRADES, "NG", "CR"]);

const HEADING = /(\d{4})\s*\D\s*(\d{4})\s*Academic\s*Year\W*(Fall|Spring|Summer|Winter)\s*(Semester|Session|Intersession)?(?:\s+(\S+))?/i;
const TERM_TOTALS = /Te?r?m\s*Totals/i; // OCR often prints "Tem Totals" or "TermTotals"
const CAREER_TOTALS = /Care?er\s*Totals/i;

// ---------------------------------------------------------------- numbers

// "3.00", "3,00", "300" (point dropped), "12.00", "1200" -> the number; anything else -> null.
export function readNumber(raw: string): number | null {
  const t = raw.replace(/^[^\d]+|[^\d]+$/g, "");
  if (/^\d{1,3}[.,:]\d{2}$/.test(t)) return Number(t.replace(/[,:]/, "."));
  if (/^\d{3,5}$/.test(t)) return Number(t) / 100;
  return null;
}

// A credit-hours cell: 0 to 6 credits printed as "3.00" (or "300").
const isHours = (n: number | null) => n !== null && n >= 0 && n <= 6 && Number.isInteger(n);

// "300.1101" or "3.0012.00": hours and quality points run together, points moved or lost. Hours
// are always one digit and "00", so the digits alone say where to cut.
function splitGlued(raw: string): [number, number] | null {
  const d = raw.replace(/\D/g, "");
  if (d.length < 6 || d.length > 7 || d.slice(1, 3) !== "00") return null;
  return [Number(d[0]), Number(d.slice(3)) / 100];
}

// ---------------------------------------------------------------- course codes

const LETTER_FOR: Record<string, string> = { "©": "C", $: "S", "§": "S", "0": "O", "5": "S", "8": "B", "1": "I" };
const DIGITS_FOR: Record<string, string[]> = {
  O: ["0"], o: ["0"], Q: ["0"], D: ["0"], I: ["1"], l: ["1"], "|": ["1"], i: ["1"], "!": ["1"],
  S: ["5"], s: ["5"], $: ["5"], B: ["8"], Z: ["2"], z: ["2"], G: ["6"], T: ["7"], A: ["4", "1"],
};

// A printed course code ("CSC1300", "BIO1400-L") repaired from OCR ("©SC1300", "EC02301",
// "HRDA4304"). `known` holds the edition's codes: among the repairs, one it knows wins.
export function readCode(raw: string, known: ReadonlySet<string>): { code: string; sure: boolean } | null {
  const token = raw
    .replace(/[.,;:]+$/, "")
    .replace(/[^A-Za-z0-9©$§-]/g, "") // stray marks inside the code ("C€SC1300")
    // A lab or service-learning component: "-L" / "-SL", the dash sometimes read as "4" or "~",
    // and the title sometimes glued on ("COM2427-LARTAND").
    .replace(/^(\S{7})[-~_4]?(SL|L)(?:[A-Za-z]{2,})?$/, "$1-$2");
  const [body, suffix] = token.split("-", 2) as [string, string | undefined];
  if (body.length < 6 || body.length > 9) return null;
  const letters = [...body.slice(0, 3)].map((c) => LETTER_FOR[c] ?? c.toUpperCase()).join("");
  if (!/^[A-Z]{3}$/.test(letters)) return null;
  const tail = body.slice(3);
  const options = [...tail].map((c) => (/\d/.test(c) ? [c] : (DIGITS_FOR[c] ?? [])));
  let candidates = combine(options).filter((d) => d.length === 4);
  // One character too many ("HRDA4304"): try without each.
  if (tail.length === 5) {
    for (let skip = 0; skip < 5; skip++) {
      candidates.push(...combine(options.filter((_, i) => i !== skip)).filter((d) => d.length === 4));
    }
  }
  candidates = [...new Set(candidates)];
  if (candidates.length === 0) return null;
  const end = suffix ? `-${suffix.toUpperCase().replace(/[^A-Z]/g, "")}` : "";
  const exact = token === `${letters}${candidates[0]}${end}`;
  const knownOnes = candidates.filter((d) => known.has(`${letters}${d}`));
  const digits = knownOnes[0] ?? candidates[0];
  return { code: `${letters}${digits}${end}`, sure: exact && (knownOnes.length > 0 || candidates.length === 1) };
}

function combine(options: string[][]): string[] {
  return options.reduce<string[]>((acc, opts) => acc.flatMap((a) => opts.map((o) => a + o)), [""]).slice(0, 64);
}

// ---------------------------------------------------------------- grades

// A grade cell as OCR prints it ("8", "8+", "Cc", "c+", "At", "(s", "Dt") -> candidate grade and
// whether a repeat star ("D *" read as "Dt") may be glued on.
export function readGradeToken(raw: string): { grade: string; clean: boolean } {
  const t = raw.replace(/^[|~_(\[{]+|[|~_)\]},.]+$/g, "");
  if (ALL_GRADES.has(t)) return { grade: t, clean: true };
  let g = t.toUpperCase().replace(/^8/, "B").replace(/^\(S$/, "C").replace(/^\(/, "C");
  g = g.replace(/T$/, "+").replace(/(?<=^[A-D])C$/, "-");
  return { grade: g, clean: false };
}

// The grades whose quality points match the row's (A+ and A tie).
function gradesForPoints(hours: number, quality: number): string[] {
  if (hours <= 0) return [];
  return Object.entries(POINTS)
    .filter(([, p]) => Math.abs(p * hours - quality) < 0.03)
    .map(([g]) => g);
}

// ---------------------------------------------------------------- lines

interface Line {
  text: string;
  tokens: string[];
  confidence: number;
}

// A page's lines split at the middle into its two columns: left column first, top to bottom.
export function pageLines(page: OcrPage): Line[] {
  const middle = page.width / 2;
  const columns: { y: number; words: OcrWord[] }[][] = [[], []];
  for (const line of page.lines) {
    for (const column of [0, 1]) {
      const words = line
        .filter((w) => w.text.trim() && ((w.x0 + w.x1) / 2 < middle ? 0 : 1) === column)
        .sort((a, b) => a.x0 - b.x0);
      if (words.length) columns[column].push({ y: Math.min(...words.map((w) => w.y0)), words });
    }
  }
  return columns.flatMap((lines) =>
    lines
      .sort((a, b) => a.y - b.y)
      .map(({ words }) => {
        const tokens = words.map((w) => w.text.trim());
        return { text: tokens.join(" "), tokens, confidence: Math.min(...words.map((w) => w.confidence)) };
      }),
  );
}

// ---------------------------------------------------------------- reading

export function readScan(pages: OcrPage[], known: ReadonlySet<string>): ScanResult {
  const result: ScanResult = { rows: [], terms: [], careerEarned: null };
  let current: ScanTerm | null = null;
  let id = 0;

  for (const page of [...pages].sort((a, b) => a.page - b.page)) {
    for (const line of pageLines(page)) {
      const heading = HEADING.exec(line.text);
      if (heading) {
        const summerSeen = result.terms.some((t) => t.term.term === "summer" && t.term.year === Number(heading[2]));
        const ref = headingTerm(heading[1], heading[2], heading[3], heading[4], heading[5], summerSeen);
        if (!ref) continue;
        current = result.terms.find((t) => t.term.term === ref.term && t.term.year === ref.year) ?? null;
        if (!current) {
          current = { term: ref, attempted: null };
          result.terms.push(current);
        }
        continue;
      }
      if (/Degree\s*Information|Dearee/i.test(line.text)) {
        current = null; // the record ends; the column below holds the degree, not courses
        continue;
      }
      if (!current) continue;
      if (TERM_TOTALS.test(line.text)) {
        const numbers = numbersAfter(line, TERM_TOTALS);
        if (numbers.length) current.attempted = numbers[0];
        continue;
      }
      if (CAREER_TOTALS.test(line.text)) {
        const numbers = numbersAfter(line, CAREER_TOTALS);
        if (numbers.length > 1) result.careerEarned = Math.max(result.careerEarned ?? 0, numbers[1]);
        continue;
      }
      const row = readRow(line, current.term, known);
      if (row) result.rows.push({ ...row, id: `r${id++}` });
    }
  }
  // Pages may come in any order (a copy can start with "Page 2 of 2"): semesters by date.
  const rank = termOrder;
  result.terms.sort((a, b) => rank(a.term) - rank(b.term));
  return result;
}

function numbersAfter(line: Line, label: RegExp): number[] {
  const at = line.text.search(label);
  return line.text
    .slice(at)
    .split(/\s+/)
    .map(readNumber)
    .filter((n): n is number => n !== null);
}

function readRow(line: Line, term: TermRef, known: ReadonlySet<string>): Omit<ScanRow, "id"> | null {
  // OCR noise: marks with no letter or digit ("©", "~~", "|", "=") anywhere in the line, a repeat
  // star excepted, and anything before the code.
  const tokens = line.tokens.filter((t) => /[A-Za-z0-9*]/.test(t));
  while (tokens.length && !/[A-Za-z0-9©$§]{3}/.test(tokens[0])) tokens.shift();
  if (tokens.length < 3) return null;
  // A code OCR damaged beyond repair ("FYE102") is kept as printed for the mentor to correct,
  // as long as the line ends like a course row.
  const read =
    readCode(tokens[0], known) ??
    (/^[A-Za-z©$§€]{3,4}[\w|$-]{2,7}$/.test(tokens[0]) && /\d/.test(tokens[0])
      ? { code: tokens[0].toUpperCase(), sure: false }
      : null);
  if (!read) return null;
  const doubtful: ScanField[] = read.sure ? [] : ["code"];

  // From the end: quality points, then hours (possibly glued together).
  let rest = tokens.slice(1);
  let hours: number | null = null;
  let quality: number | null = null;
  const lastTwo = rest.slice(-2).map(readNumber);
  if (isHours(lastTwo[0]) && lastTwo[1] !== null) {
    [hours, quality] = lastTwo as [number, number];
    rest = rest.slice(0, -2);
  } else {
    const glued = rest.length ? splitGlued(rest.at(-1)!) : null;
    if (glued && isHours(glued[0])) {
      [hours, quality] = glued;
      rest = rest.slice(0, -1);
    }
  }
  if (hours === null || quality === null) return null; // not a course row

  // A repeat mark, then the grade (sometimes glued to the end of the title).
  let repeat = "";
  if (rest.length && /^[_]?[R*]$/.test(rest.at(-1)!)) repeat = rest.pop()!.replace("_", "");
  let gradeRaw = rest.pop() ?? "";
  const glued = /^(.*[a-z])((?:[A-D8][+-]?)|P|W|NG)$/.exec(gradeRaw);
  if (glued && !ALL_GRADES.has(gradeRaw)) {
    rest.push(glued[1]);
    gradeRaw = glued[2];
  }
  const title = rest.join(" ").replace(/[|~]+/g, "").replace(/\s+/g, " ").trim();
  const token = readGradeToken(gradeRaw);
  let grade = token.grade;

  // Check the grade against the quality points, which OCR reads more reliably than letters.
  const byPoints = gradesForPoints(hours, quality);
  if (quality === 0 && (NO_POINTS.has(grade) || hours === 0)) {
    if (!ALL_GRADES.has(grade)) doubtful.push("grade");
  } else if (byPoints.length && !byPoints.includes(grade)) {
    // "Dt": a D whose repeat star was read as a "+" (D* = 1.00 x hours, D+ would be 1.33).
    if (/\+$/.test(grade) && byPoints.includes(grade.slice(0, -1))) {
      grade = grade.slice(0, -1);
      repeat ||= "*";
    } else {
      if (!token.clean || !ALL_GRADES.has(grade)) grade = byPoints.at(-1)!; // A over A+ when tied
      doubtful.push("grade");
    }
  } else if (!byPoints.length && !NO_POINTS.has(grade)) {
    doubtful.push("grade"); // the points match no grade: one of the two was misread
  }
  // A repaired letter ("8" for B) needs no flag when the points confirm it, unless A and A+ tie.
  const confirmed = byPoints.length === 1 && byPoints[0] === grade;
  if (!token.clean && !confirmed && !doubtful.includes("grade")) doubtful.push("grade");
  // Credits are flagged only when the grade's points do not fit them either.
  if (doubtful.includes("grade") && hours > 0 && !byPoints.length) doubtful.push("credits");
  if (!ALL_GRADES.has(grade)) grade = "";

  return { term, code: read.code, title, grade, credits: hours, repeat, doubtful };
}

// ---------------------------------------------------------------- checks and result

// Semesters whose rows do not add up to the printed Term Totals (a row was lost or misread).
export function termProblems(scan: Pick<ScanResult, "terms">, rows: ScanRow[]): { term: TermRef; sum: number; printed: number | null }[] {
  return scan.terms
    .map((t) => {
      const sum = rows
        .filter((r) => r.term.term === t.term.term && r.term.year === t.term.year)
        .reduce((s, r) => s + r.credits, 0);
      return { term: t.term, sum: Math.round(sum * 100) / 100, printed: t.attempted };
    })
    .filter((t) => t.printed === null || t.sum !== t.printed);
}

// The checked rows as a parsed transcript, read by the same rules as the text transcripts.
export function scanToParsed(rows: ScanRow[], careerEarned: number | null): ParsedTranscript {
  const out: ParsedTranscript = {
    completed: [],
    inProgress: [],
    superseded: [],
    serviceLearning: [],
    renamed: [],
    careerEarned,
    warnings: [],
  };
  const attempts: { course: TranscriptCourse; repeat: string }[] = [];
  for (const row of rows) {
    const [printed, suffix = ""] = row.code.toUpperCase().replace(/\s+/g, "").split("-", 2);
    if (!/^[A-Z]{3}\d{4}$/.test(printed)) {
      out.warnings.push(`${label(row.term)}: "${row.code}" is not a course code; skipped.`);
      continue;
    }
    const code = LATEST[printed] ?? printed;
    if (code !== printed && !out.renamed.some((r) => r.from === printed)) out.renamed.push({ from: printed, to: code });
    const course: TranscriptCourse = { code, title: row.title, credits: row.credits, grade: row.grade, term: row.term };
    if (suffix === "L") continue; // labs carry no credit or grade of their own
    if (suffix === "SL") {
      out.serviceLearning.push({ ...course, grade: row.grade === "CR" ? "P" : row.grade });
      continue;
    }
    if (row.grade === "CR") {
      course.grade = "P";
      course.credited = true;
    } else if (!GRADES.has(row.grade)) {
      out.warnings.push(`${label(row.term)}: ${code} has grade "${row.grade || "?"}", which Lumen does not use; skipped.`);
      continue;
    }
    attempts.push({ course, repeat: row.repeat });
  }
  settle(attempts, out);
  return out;
}
