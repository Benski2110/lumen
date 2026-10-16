// Draws a DegreePlanSheet as a landscape A4 PDF in the CLE degree-plan layout and starts the
// download. Runs in the browser only; nothing is uploaded. Loaded on demand (the libraries are
// large), so call it from a click handler.

import type { Category, DegreePlanSheet, Row, Semester, Status } from "./degreePlan";

type RGB = [number, number, number];

// The sheet's key, in the template's colours (softened a little so the text stays readable).
const CATEGORY: Record<Category, { label: string; fill: RGB; text?: RGB }> = {
  elective: { label: "Elective courses", fill: [255, 242, 0] },
  minor: { label: "Minor courses", fill: [77, 217, 236] },
  graduation: { label: "Graduation courses", fill: [230, 57, 53], text: [255, 255, 255] },
  gened: { label: "Gen Ed courses", fill: [86, 222, 86] },
  core: { label: "Core courses", fill: [245, 110, 220] },
};
const STATUS: Record<Exclude<Status, "">, { text: string; label: string; fill: RGB }> = {
  P: { text: "P", label: "passed", fill: [146, 208, 80] },
  "P*": { text: "P", label: "passed as repeat", fill: [255, 242, 0] },
  "D*": { text: "D*", label: "failed with a D (to retake)", fill: [255, 192, 0] },
  F: { text: "F", label: "failed", fill: [255, 160, 160] },
  W: { text: "W", label: "withdrawn", fill: [210, 210, 210] },
  C: { text: "C", label: "currently taking", fill: [91, 180, 229] },
};
const INK: RGB = [20, 30, 22];
const GREY: RGB = [235, 235, 235];

export async function downloadSheet(sheet: DegreePlanSheet): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const left = 28;
  const width = doc.internal.pageSize.getWidth() - left * 2;

  // Header: who, which program.
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  const line1 = [`Name: ${sheet.name}`, `Student ID: ${sheet.studentId ?? "—"}`, `Major: ${sheet.major}`];
  line1.forEach((text, i) => doc.text(text, left + (width / 3) * i, 36));
  doc.text(`School: ${sheet.school}`, left, 54);
  doc.text(`Minor: ${sheet.minor ?? "—"}`, left + width / 3, 54);
  let y = 66;

  const course = (r: Row) => ({
    content: r.code,
    styles: r.category
      ? { fillColor: CATEGORY[r.category].fill, textColor: CATEGORY[r.category].text ?? INK }
      : {},
  });
  const status = (r: Row) =>
    r.status ? { content: STATUS[r.status].text, styles: { fillColor: STATUS[r.status].fill, halign: "center" as const } } : "";

  if (sheet.undated.length) {
    autoTable(doc, {
      startY: y,
      margin: { left, right: left },
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 3, textColor: INK, lineColor: [150, 150, 150], lineWidth: 0.4 },
      headStyles: { fillColor: GREY, textColor: INK, fontStyle: "bold" },
      head: [[{ content: "Completed (semester not recorded)", colSpan: 3 }]],
      body: sheet.undated.map((r) => [course(r), r.title, status(r)]),
      tableWidth: width / 3,
    });
    y = lastY(doc) + 10;
  }

  // One table per academic year: fall, spring and summer side by side.
  const third = (width - 46) / 3;
  const columnStyles = Object.fromEntries(
    [0, 1, 2].flatMap((k) => [
      [1 + k * 3, { cellWidth: 46 }],
      [2 + k * 3, { cellWidth: third - 46 - 24 }],
      [3 + k * 3, { cellWidth: 24, halign: "center" as const }],
    ]),
  );
  for (const year of sheet.years) {
    const start = Number(year.label.slice(0, 4));
    const labels = [`Fall ${start}`, `Spring ${start + 1}`, `Summer ${start + 1}`];
    const sems = year.semesters;
    const height = Math.max(1, ...sems.map((s) => s?.rows.length ?? 0));
    const body: unknown[][] = [];
    for (let i = 0; i < height; i++) {
      const row: unknown[] = i === 0 ? [{ content: year.label.replace(" / ", "\n/\n"), rowSpan: height + 2, styles: { valign: "middle", halign: "center", fontStyle: "bold", fillColor: GREY } }] : [];
      for (const s of sems) {
        const r = s?.rows[i];
        row.push(r ? course(r) : "", r ? r.title : "", r ? status(r) : "");
      }
      body.push(row);
    }
    const totals = (pick: (s: Semester) => number, label: string) =>
      sems.flatMap((s) => [
        { content: label, colSpan: 2, styles: { halign: "right" as const, fontStyle: "bold" as const } },
        { content: s ? String(pick(s)) : "", styles: { halign: "center" as const, fontStyle: "bold" as const } },
      ]);
    body.push(totals((s) => s.total, "Total SCH:"), totals((s) => s.cumulative, "Cumulative SCH:"));

    autoTable(doc, {
      startY: y,
      margin: { left, right: left },
      theme: "grid",
      pageBreak: "avoid",
      styles: { fontSize: 8, cellPadding: 3, textColor: INK, lineColor: [150, 150, 150], lineWidth: 0.4, overflow: "linebreak" },
      headStyles: { fillColor: GREY, textColor: INK, fontStyle: "bold", halign: "center" },
      columnStyles: { 0: { cellWidth: 46 }, ...columnStyles },
      head: [
        [{ content: "Year", rowSpan: 2 }, ...labels.map((l) => ({ content: l, colSpan: 3 }))],
        labels.flatMap(() => ["Course ID", "Course Title", "P/F"]),
      ],
      body: body as never,
    });
    y = lastY(doc) + 10;
  }

  // Footer: the requirement and the key.
  if (y > doc.internal.pageSize.getHeight() - 130) {
    doc.addPage();
    y = 36;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Minimum degree requirements (SCH): ${sheet.minCredits}. This plan: ${sheet.totalCredits}.`, left, y + 10);
  y += 30;
  doc.text("Key:", left, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const keys: [RGB, string, RGB?][] = [
    ...Object.values(CATEGORY).map((c) => [c.fill, c.label, c.text] as [RGB, string, RGB?]),
    ...Object.entries(STATUS).map(([, s]) => [s.fill, `${s.text}: ${s.label}`] as [RGB, string]),
  ];
  keys.forEach(([fill, label], i) => {
    const col = i < 5 ? 0 : 1;
    const row = i < 5 ? i : i - 5;
    const x = left + 40 + col * 220;
    const yy = y - 8 + row * 15;
    doc.setFillColor(...fill);
    doc.rect(x, yy, 18, 10, "F");
    doc.setTextColor(...INK);
    doc.text(label, x + 24, yy + 8);
  });
  doc.setFontSize(7);
  doc.setTextColor(120, 120, 120);
  doc.text("Made with Lumen. Statuses as of the date of download; semesters ahead are planned.", left, doc.internal.pageSize.getHeight() - 16);

  doc.save(`Degree plan - ${sheet.name.replace(/[^\p{L}\p{N} .-]/gu, "")}.pdf`);
}

function lastY(doc: unknown): number {
  return (doc as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}
