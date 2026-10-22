// Draws an approved pre-registration form as a portrait A4 PDF in the registrar's layout (the
// paper "Pre-registration form") and starts the download. Lumen's approvals stand in for the
// signatures; the verification code, a QR link to the verification page and the signed payload
// (in the PDF's Keywords) let anyone check the file against Lumen's record (A63). Runs in the
// browser only; loaded on demand.

import { formCredits, formKeywords, type PreregForm } from "../prereg";
import type { FormPayload } from "../users";

type RGB = [number, number, number];
const INK: RGB = [20, 30, 22];
const GREY: RGB = [217, 217, 217];
const MUTE: RGB = [90, 100, 92];

const LOAD_RULES =
  "The normal course load per semester is five (5) courses (between 12 and 17 CH) for undergraduate students and four (4) courses (up to 12 SCH) for graduate students. Undergraduate student in good standing with CGPA >= 3.0 may take six courses (6) (up to 21 SCH).";
const PROBATION =
  "Students who were on academic probation and were restricted to register in three (3) courses (this current semester), are allowed to pre-register for four (4) courses only.";
const CERTIFY =
  "I certify that I commit to the courses selected with the advising unit. I fully understand that it is my responsibility to meet the graduation requirements, and by registering for any course that does not meet with my degree requirements will delay my graduation.";
const MENTOR_NOTE =
  "*Mentor's signature is mandatory for First-Semester Students Only and optional for sophomore and Non-First-Semester students.";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB") : "");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const verifyUrl = (code: string) => `${window.location.origin}/verify?code=${code}`;

export async function downloadPreregForm(form: PreregForm, payload: FormPayload, signature: string): Promise<void> {
  if (!form.code) throw new Error("Only an approved form can be downloaded");
  const [{ jsPDF }, { autoTable }, QR] = await Promise.all([import("jspdf"), import("jspdf-autotable"), import("qrcode")]);
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 42;
  doc.setTextColor(...INK);
  doc.setDrawColor(...INK);

  // Header: university and office, then the semester box.
  doc.setFont("helvetica", "bold").setFontSize(11).text("AL AKHAWAYN UNIVERSITY", M, 52);
  doc.setFont("helvetica", "bolditalic").setFontSize(16).text("Office of the Registrar", W - M, 52, { align: "right" });
  doc.setLineWidth(1.2).rect(W - M - 290, 66, 290, 34);
  doc.setFont("helvetica", "bold").setFontSize(15).text(`${cap(form.term)} Semester    Year: ${form.year}`, W - M - 145, 88, { align: "center" });
  doc.setFont("helvetica", "bolditalic").setFontSize(17).text("PRE-REGISTRATION FORM", W / 2, 130, { align: "center" });

  doc.setFont("helvetica", "bold").setFontSize(9);
  let y = 152;
  for (const para of [LOAD_RULES, PROBATION]) {
    const lines = doc.splitTextToSize(para, W - 2 * M);
    doc.text(lines, M, y);
    y += lines.length * 11 + 6;
  }

  const table = (body: (string | number)[][], head: string[] | null, widths: number[], extra = {}) => {
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: head ? [head] : undefined,
      body,
      theme: "grid",
      styles: { font: "helvetica", fontSize: 9, textColor: INK, lineColor: INK, lineWidth: 0.6, cellPadding: 3.5 },
      headStyles: { fillColor: [255, 255, 255], textColor: INK, fontStyle: "bold", halign: "center" },
      columnStyles: Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w }])),
      ...extra,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  };
  const inner = W - 2 * M;

  y += 4;
  table(
    [
      ["Student Name:", form.student.name, "Student ID:", form.student.studentId ?? ""],
      ["School:", form.school, "Degree:", [form.program, form.degree].filter(Boolean).join(" · ")],
    ],
    null,
    [inner * 0.18, inner * 0.3, inner * 0.16, inner * 0.36],
    { columnStyles: { 0: { fontStyle: "bolditalic", cellWidth: inner * 0.18 }, 2: { fontStyle: "bolditalic", cellWidth: inner * 0.16 } } },
  );

  const rows = (list: PreregForm["courses"], n: number) =>
    Array.from({ length: Math.max(n, list.length) }, (_, i) => [`${i + 1}.`, list[i]?.department ?? "", list[i]?.title ?? "", list[i]?.code ?? ""]);

  y += 14;
  doc.setFont("helvetica", "bold").setFontSize(10).text("Selected Courses:", M, y);
  y += 4;
  table(rows(form.courses, 6), ["", "Department", "Course Title", "Course ID"], [inner * 0.05, inner * 0.2, inner * 0.5, inner * 0.25]);
  doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTE);
  doc.text(`${form.courses.length} courses, ${formCredits(form)} SCH`, W - M, y + 10, { align: "right" });
  doc.setTextColor(...INK);

  y += 24;
  doc.setFont("helvetica", "bold").setFontSize(9);
  doc.text("Make sure to select up to 2 ALTERNATE COURSES should a first-choice course be closed or causes an", M, y);
  doc.text("unavoidable time conflict.", M, y + 11);
  y += 15;
  table(rows(form.alternates, 3), ["", "Department", "Course Title", "Course ID"], [inner * 0.05, inner * 0.2, inner * 0.5, inner * 0.25]);

  y += 12;
  const certify = doc.splitTextToSize(CERTIFY, inner - 8);
  doc.setFillColor(...GREY).rect(M, y, inner, certify.length * 11 + 8, "F");
  doc.setFont("helvetica", "bold").setFontSize(9).text(certify, M + 4, y + 12);
  y += certify.length * 11 + 14;

  table(
    [
      ["Student's Signature:", `Sent through Lumen by ${form.student.name}`, "Date:", day(form.sentAt)],
      ["Mentor's Name*:", form.mentor.name ?? "", "Approved:", day(form.mentor.approvedAt)],
      ["Advisor's Name:", form.advisor.name ?? "", "", ""],
      ["Advisor's Signature:", `Approved in Lumen by ${form.advisor.name ?? ""}`, "Date:", day(form.advisor.clearedAt)],
    ],
    null,
    [inner * 0.22, inner * 0.46, inner * 0.12, inner * 0.2],
  );
  y += 12;
  doc.setFont("helvetica", "bold").setFontSize(8).text(doc.splitTextToSize(MENTOR_NOTE, inner), M, y);

  // Verification: QR to the record, the code, and what checking proves.
  const url = verifyUrl(form.code);
  const qr = await QR.toDataURL(url, { margin: 0, width: 240, errorCorrectionLevel: "M" });
  const top = doc.internal.pageSize.getHeight() - 112;
  doc.addImage(qr, "PNG", M, top, 72, 72);
  doc.setFont("helvetica", "bold").setFontSize(10).text(`Verification code  ${form.code}`, M + 86, top + 14);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTE);
  doc.text(
    doc.splitTextToSize(
      `Scan the code or open ${url} to compare this form with the record Lumen keeps. The form's contents are signed by Lumen inside this file: an edited copy, or a form whose approval was withdrawn, fails the check.`,
      inner - 86,
    ),
    M + 86,
    top + 28,
  );

  doc.setDocumentProperties({
    title: `Pre-registration form ${form.code}`,
    subject: `AUI pre-registration form, ${cap(form.term)} ${form.year}, approved in Lumen`,
    author: "Lumen",
    creator: "Lumen",
    keywords: formKeywords(payload, signature),
  });
  doc.save(`pre-registration-${form.term}-${form.year}-${form.code}.pdf`);
}
