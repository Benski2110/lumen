// Builds an invented transcript with the same geometry as the AUI unofficial transcript
// page (see parse.ts), for tests. Nothing here is a real student's record.

import type { TextPiece } from "./parse";

export interface FixtureRow {
  dept: string;
  number: string; // "2302"
  section?: string; // "03", "01 L", "03 SL"
  title: string | string[]; // an array wraps the title over several lines
  grade: string; // "B+", "WIP", "NG"...
  repeat?: string; // "-" (default), "R" or "*"
  credits: number;
  glue?: boolean; // the grade arrives glued to the end of the title, as in the real PDF
}

export interface FixtureTerm {
  heading: string; // "2025-2026 Academic Year - Fall Semester"
  rows: FixtureRow[];
  total?: number; // printed "Term Totals"; default: the sum of the rows
  pageBreakAfter?: number; // continue the table on a new page after this many rows
}

const COL = { course: 61, title: 108, grade: 241, repeat: 283, attempted: 331, earned: 398, gpa: 445, quality: 493 };
const ROW_GAP = 34;
const money = (n: number) => n.toFixed(2);

export function buildTranscript(terms: FixtureTerm[], opts: { transfer?: number } = {}): TextPiece[] {
  const out: TextPiece[] = [];
  let page = 1;
  let y = 760;
  const put = (x: number, yy: number, text: string) => out.push({ page, x, y: yy, text });
  const header = () => {
    put(64, y, "Course");
    put(111, y, "Title");
    put(245, y, "Grade");
    put(287, y, "Repeat");
    put(334, y + 7, "Attempted");
    put(334, y - 7, "Credits");
    put(401, y + 7, "Earned");
    put(401, y - 7, "Credits");
    put(449, y + 7, "GPA");
    put(449, y - 7, "Credits");
    put(497, y + 7, "Quality");
    put(497, y - 7, "Points");
    put(546, y, "GPA");
    y -= 34;
  };

  put(58, y, "My Unofficial Transcript - Unofficial Transcript Details | Acad…");
  put(58, y - 30, "Unofficial Transcript for: Test STUDENT Invented"); // never read
  y -= 70;
  put(60, y, "Transfer");
  put(150, y, money(opts.transfer ?? 0));
  y -= 40;

  for (const term of terms) {
    put(58, y, term.heading);
    y -= 31;
    header();
    let n = 0;
    for (const row of term.rows) {
      if (term.pageBreakAfter !== undefined && n === term.pageBreakAfter) {
        put(58, 30, `${page} of 9`);
        page += 1;
        y = 743;
        // What the browser prints at the top of every page, close above the first row.
        put(24, 770, "9/28/26, 3:16 AM");
        put(191, 770, "My Unofficial Transcript - Unofficial Transcript Details | Portal");
        put(577, 17, `${page}/9`);
      }
      n += 1;
      const lines = Array.isArray(row.title) ? row.title : [row.title];
      const top = y + (lines.length - 1) * 7;
      put(COL.course, y + 7, row.dept);
      put(COL.course, y - 7, `${row.number}${row.section ? ` ${row.section}` : ""}`);
      lines.forEach((line, i) => {
        const centre = i === Math.floor((lines.length - 1) / 2);
        const text = centre && row.glue ? `${line} ${row.grade}` : line;
        put(COL.title, top - i * 14, text);
      });
      if (!row.glue) put(COL.grade, y, row.grade);
      put(COL.repeat, y, row.repeat ?? "-");
      put(COL.attempted, y, money(row.credits));
      put(COL.earned, y, money(row.credits));
      put(COL.gpa, y, money(row.credits));
      put(COL.quality, y, money(row.credits * 3));
      y -= ROW_GAP + (lines.length - 1) * 7;
    }
    const sum = term.rows.reduce((s, r) => s + r.credits, 0);
    put(217, y, `Term Totals: ${money(term.total ?? sum)}`);
    put(398, y, money(sum));
    put(445, y, money(sum));
    put(493, y, money(sum * 3));
    put(542, y, "3.00");
    y -= 19;
    put(210, y, "Career Totals: 99.00");
    put(398, y, "99.00");
    y -= 50;
  }
  put(58, 30, `${page} of ${page}`);
  put(58, 60, "Transcript report");
  return out;
}

// The registrar's "Transcript report" layout (a second printout the user supplied, 2026-10-15):
// one line per course, codes without a space ("CSC1402", "CSC1402-L", "EGR2302-SL"), a course
// type column (LG, NG, PF, LC) before the grade, "Term Totals :" with its numbers in separate
// pieces, and a semester that runs over a page break repeats its heading on the next page.
export interface ReportRow {
  code: string; // "CSC1402", "CSC1402-L", "EGR2302-SL"
  title: string;
  type?: string; // LG (default), NG, PF, LC
  grade: string;
  repeat?: string; // "", "R" or "*"
  credits: number;
  organization?: string; // an exchange semester's "Organization : <school>" line above this row
}

export interface ReportTerm {
  heading: string; // "2024-2025 Academic Year : Summer Session"
  rows: ReportRow[];
  total?: number; // printed "Term Totals"; default: the sum of the rows
  pageBreakAfter?: number; // continue on a new page (heading repeated) after this many rows
  probation?: string; // printed beside the career totals
}

const RCOL = { code: 60, title: 125.2, type: 266.2, grade: 291, repeat: 318, att: 342.1, ern: 378.8, gpa: 415.7, qual: 452.4 };

export function buildReport(terms: ReportTerm[], opts: { major?: string } = {}): TextPiece[] {
  const out: TextPiece[] = [];
  let page = 1;
  let y = 0;
  const put = (x: number, yy: number, text: string) => out.push({ page, x, y: yy, text });
  const top = () => {
    put(63.4, 733.9, "ID :"); // never read
    put(79.4, 733.9, "000000");
    put(36, 651.7, "Undergraduate Division");
    put(45.4, 641.3, "Advisors :");
    put(60.5, 604.9, "Course Number");
    put(126.8, 604.9, "Title");
    put(248.3, 604.9, "CR Type Grade");
    put(311.3, 604.9, "Rpt");
    put(331.6, 604.9, "Hrs Att");
    put(365.4, 604.9, "Hrs Ern");
    put(400, 604.9, "Hrs Gpa Qual Pts");
    put(488.2, 604.9, "GPA");
    y = 592.1;
  };
  const newPage = () => {
    put(38.3, 38.4, `Page : ${page} of 9`);
    page += 1;
    top();
  };

  top();
  for (const term of terms) {
    put(36, y, term.heading);
    y -= 34;
    term.rows.forEach((row, n) => {
      if (term.pageBreakAfter !== undefined && n === term.pageBreakAfter) {
        newPage();
        put(36, y, term.heading);
        y -= 34;
      }
      if (row.organization) {
        // As printed: label left of the code column, the school's name left of the title column.
        put(53.2, y + 0.6, "Organization :");
        put(111.6, y + 0.8, row.organization);
        y -= 10.3;
      }
      put(RCOL.code, y + 0.5, row.code);
      put(RCOL.title, y, row.title);
      put(RCOL.type, y, row.type ?? "LG");
      put(RCOL.grade, y, row.grade);
      if (row.repeat) put(RCOL.repeat, y, row.repeat);
      const earned = ["F", "W", "WF", "WP", "WIP", "NG"].includes(row.grade) ? 0 : row.credits;
      put(RCOL.att, y, money(row.credits));
      put(RCOL.ern, y, money(earned));
      put(RCOL.gpa, y, money(earned));
      put(RCOL.qual, y, money(earned * 3));
      y -= 9.7;
    });
    y -= 5;
    const sum = term.rows.reduce((s, r) => s + r.credits, 0);
    put(273.2, y, "Term Totals :");
    put(337.6, y - 0.1, money(term.total ?? sum));
    put(374.3, y - 0.1, money(sum));
    put(480.1, y - 0.1, "3.0000");
    y -= 11.5;
    put(266.2, y, "Career Totals :");
    if (term.probation) {
      put(42.7, y - 0.5, "Probation :");
      put(88.4, y - 0.5, term.probation);
    }
    put(333.1, y - 0.7, "99.00");
    put(369.8, y - 0.7, "99.00");
    y -= 34;
  }
  put(333.1, y + 22, "99.00");
  put(233.3, y + 21.5, "Division Career Totals :");
  put(36.7, y + 10, "Degree Information :");
  put(43.4, y - 2, "(1) 'Bachelor of Science'");
  put(145.2, y - 2, "Date Conferred :");
  put(50.2, y - 15, "Major(s)");
  put(59.2, y - 27, opts.major ?? "Computer Science");
  put(38.3, 38.4, `Page : ${page} of ${page}`);
  return out;
}
