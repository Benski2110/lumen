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
