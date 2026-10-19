"use client";

import { useEffect, useRef, useState } from "react";

import { termLabel } from "@/lib/plan";
import { GRADES } from "@/lib/transcript/parse";
import { scanToParsed, termProblems, type ScanField, type ScanResult, type ScanRow } from "@/lib/transcript/scan";
import type { ParsedTranscript } from "@/lib/transcript/parse";

interface Props {
  scan: ScanResult;
  onDone: (parsed: ParsedTranscript) => void;
  onCancel: () => void;
}

const GRADE_OPTIONS = [...GRADES, "NG", "CR"];
const sameTerm = (a: ScanRow["term"], b: ScanRow["term"]) => a.term === b.term && a.year === b.year;

// Rows read from a scanned transcript, for the mentor to check against the paper before they go
// any further. OCR misreads codes, grades and whole rows, so every cell can be corrected, doubtful
// cells are highlighted, and each semester is compared with its printed Term Totals.
export default function ScanReview({ scan, onDone, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<ScanRow[]>(scan.rows);
  const [checked, setChecked] = useState(false);
  const [next, setNext] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const edit = (id: string, field: ScanField, patch: Partial<ScanRow>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch, doubtful: r.doubtful.filter((f) => f !== field) } : r)));
  const remove = (id: string) => setRows((rs) => rs.filter((r) => r.id !== id));
  const add = (term: ScanRow["term"]) => {
    const row: ScanRow = { id: `new${next}`, term, code: "", title: "", grade: "", credits: 3, repeat: "", doubtful: ["code", "grade"] };
    setNext((n) => n + 1);
    setRows((rs) => {
      const last = rs.findLastIndex((r) => sameTerm(r.term, term));
      return [...rs.slice(0, last + 1), row, ...rs.slice(last + 1)];
    });
  };

  const problems = termProblems(scan, rows);
  const flagged = rows.reduce((n, r) => n + r.doubtful.length, 0);
  const cell = (r: ScanRow, field: ScanField) =>
    r.doubtful.includes(field) ? "border-warn-line bg-warn-soft" : "";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="scan-title"
      onClose={onCancel}
      className="m-auto max-h-[90vh] w-[min(860px,94vw)] overflow-hidden border border-ink bg-card p-0 text-ink backdrop:bg-black/50"
    >
      <div className="flex max-h-[90vh] flex-col">
        <header className="border-b border-line px-6 py-5">
          <p className="eyebrow">Import a scanned transcript</p>
          <h2 id="scan-title" className="mt-1 font-display text-2xl font-semibold tracking-[-0.01em]">
            Check every row against the transcript
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-mute">
            This PDF is a scan, so its text was read from the picture (in your browser; nothing was uploaded). Reading
            a picture makes mistakes: codes and grades can be wrong and a row can be missing. Highlighted cells are the
            ones Lumen is unsure about{flagged ? ` (${flagged})` : ""}, but check all of them.
          </p>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5" data-lenis-prevent>
          {scan.terms.map((t) => {
            const termRows = rows.filter((r) => sameTerm(r.term, t.term));
            const problem = problems.find((p) => sameTerm(p.term, t.term));
            const sum = termRows.reduce((s, r) => s + r.credits, 0);
            return (
              <section key={`${t.term.term}-${t.term.year}`} aria-label={termLabel(t.term)}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold">{termLabel(t.term)}</h3>
                  {problem ? (
                    <p className="text-xs text-warn">
                      {problem.printed === null
                        ? `Rows add up to ${sum} credits; the transcript's total could not be read. Compare by hand.`
                        : `Rows add up to ${sum} credits but the transcript says ${problem.printed}: a row is missing or misread.`}
                    </p>
                  ) : (
                    <p className="text-xs text-mute">Matches the transcript&apos;s {sum} credits.</p>
                  )}
                </div>
                <table className="mt-2 w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] text-mute">
                      <th className="w-32 py-1 font-normal">Course</th>
                      <th className="py-1 font-normal">Title (as read)</th>
                      <th className="w-24 py-1 font-normal">Grade</th>
                      <th className="w-20 py-1 font-normal">Credits</th>
                      <th className="w-16" />
                    </tr>
                  </thead>
                  <tbody>
                    {termRows.map((r) => (
                      <tr key={r.id} className="border-t border-line">
                        <td className="py-1 pr-2">
                          <input
                            aria-label={`Course code, ${termLabel(t.term)}`}
                            className={`field w-full px-2 py-1 font-mono text-xs ${cell(r, "code")}`}
                            value={r.code}
                            onChange={(e) => edit(r.id, "code", { code: e.target.value.toUpperCase() })}
                          />
                        </td>
                        <td className="truncate py-1 pr-2 text-xs text-mute">{r.title}</td>
                        <td className="py-1 pr-2">
                          <select
                            aria-label={`Grade of ${r.code || "new row"}`}
                            className={`field w-full px-1 py-1 text-xs ${cell(r, "grade")}`}
                            value={r.grade}
                            onChange={(e) => edit(r.id, "grade", { grade: e.target.value })}
                          >
                            <option value="">?</option>
                            {GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1 pr-2">
                          <input
                            aria-label={`Credits of ${r.code || "new row"}`}
                            type="number"
                            min={0}
                            max={6}
                            className={`field w-full px-2 py-1 text-xs tabular-nums ${cell(r, "credits")}`}
                            value={r.credits}
                            onChange={(e) => edit(r.id, "credits", { credits: Number(e.target.value) || 0 })}
                          />
                        </td>
                        <td className="py-1 text-right">
                          <button type="button" className="text-xs text-mute underline" onClick={() => remove(r.id)}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="mt-1 text-xs underline" onClick={() => add(t.term)}>
                  Add a row
                </button>
              </section>
            );
          })}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I checked every row
            against the transcript
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!checked}
              onClick={() => {
                dialogRef.current?.close();
                onDone(scanToParsed(rows, scan.careerEarned));
              }}
            >
              Continue
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
