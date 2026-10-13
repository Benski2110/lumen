"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { getCatalogs, getCourses, type Course, type Plan } from "@/lib/audit";
import { academicYearStart, describeEdition, editionForEntry } from "@/lib/catalog";
import { termLabel } from "@/lib/plan";
import { applyTranscript, firstTerm, passed, review, SLOT_CODES, type Slot } from "@/lib/transcript/apply";
import { parseTranscript, type ParsedTranscript, type TranscriptCourse } from "@/lib/transcript/parse";
import { readPdfPieces, TranscriptFileError } from "@/lib/transcript/read";

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
  onImport: (plan: Plan, message: string) => void;
}

const gradeClass = (g: string) => (g ? `grade grade-${g[0].toLowerCase()}` : "grade");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Import completed courses from the AUI unofficial transcript (PDF). The file is read in
// the browser; only course codes and grades reach the plan.
export default function TranscriptImport({ plan, catalog, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [parsed, setParsed] = useState<ParsedTranscript | null>(null);
  const [choices, setChoices] = useState<Record<string, Slot>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editionPick, setEditionPick] = useState<string | null>(null);

  // The catalog edition the student entered under, read from their first semester. The
  // mentor can change it; the course list used below is that edition's.
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const first = parsed ? firstTerm(parsed) : null;
  const entry = first && catalogs.data ? editionForEntry(catalogs.data, academicYearStart(first)) : null;
  const editionYear = editionPick ?? entry?.year ?? plan.catalog_year ?? undefined;
  const editionCourses = useQuery({
    queryKey: ["courses", editionYear],
    queryFn: () => getCourses(editionYear),
    enabled: !!parsed && !!editionYear,
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (parsed && dialog && !dialog.open) dialog.showModal();
  }, [parsed]);

  const close = () => {
    dialogRef.current?.close();
    setParsed(null);
    setChoices({});
    setEditionPick(null);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const result = parseTranscript(await readPdfPieces(file));
      if (result.completed.length === 0 && result.inProgress.length === 0) {
        setError(result.warnings[0] ?? "No courses were found in that file.");
      } else {
        setChoices({});
        setEditionPick(null);
        setParsed(result);
      }
    } catch (e) {
      setError(e instanceof TranscriptFileError ? e.message : "That file could not be read.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const codes = new Set(editionCourses.data ? editionCourses.data.map((c) => c.code) : catalog.keys());
  const r = parsed ? review(parsed, codes) : null;

  // Slots still open for each kind, counting what the mentor has already assigned above.
  const used = new Set((plan.completed ?? []).map((c) => c.course));
  const open = (kind: "minor" | "free") =>
    SLOT_CODES[kind].filter((s) => !used.has(s)).length -
    Object.entries(choices).filter(([code, k]) => k === kind && r?.unknown.some((c) => c.code === code && passed(c))).length;

  const apply = () => {
    if (!parsed) return;
    const { plan: next, slotted, noRoom } = applyTranscript(plan, parsed, codes, choices, editionYear);
    const done = r!.known.length;
    const parts = [
      `Imported ${plural(done, "course")} from the transcript`,
      r!.progressKnown.length ? `${r!.progressKnown.length} in progress planned` : "",
      slotted ? `${plural(slotted, "course")} counted as minor or free electives` : "",
    ].filter(Boolean);
    const note = noRoom.length ? ` No free slot was left for ${noRoom.join(", ")}.` : "";
    onImport(next, `${parts.join(", ")}.${note}`);
    close();
  };

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          id="transcript-file"
          aria-label="Transcript PDF"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <button type="button" className="btn px-2.5 py-1" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? "Reading…" : "Import transcript"}
        </button>
        <span className="text-[11px] text-mute">AUI unofficial transcript (PDF), read in your browser</span>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="transcript-title"
        onClose={() => setParsed(null)}
        className="m-auto max-h-[90vh] w-[min(760px,94vw)] overflow-hidden border border-ink bg-card p-0 text-ink backdrop:bg-black/50"
      >
        {parsed && r && (
          <div className="flex max-h-[90vh] flex-col">
            <header className="border-b border-line px-6 py-5">
              <p className="eyebrow">Import transcript</p>
              <h2 id="transcript-title" className="mt-1 font-display text-2xl font-extrabold uppercase tracking-tight">
                Check what was found
              </h2>
              <p className="mt-2 text-xs text-mute">
                Read in your browser. The file is not uploaded, and your name and ID are not kept: only course
                codes and grades enter the plan.
              </p>
            </header>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5" data-lenis-prevent>
              {catalogs.data && editionYear && (
                <section aria-label="Catalog" className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label className="flex items-center gap-2 text-sm">
                    <span className="eyebrow">
                      {first ? `Started ${termLabel(first)} · catalog` : "Catalog"}
                    </span>
                    <select
                      aria-label="Catalog of the transcript"
                      className="field px-2 py-1 text-sm"
                      value={editionYear}
                      onChange={(e) => setEditionPick(e.target.value)}
                    >
                      {catalogs.data.map((c) => (
                        <option key={c.year} value={c.year}>
                          {describeEdition(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {entry && !entry.exact && !editionPick && (
                    <span className="text-xs text-warn">
                      No catalog covers that start, so the nearest edition is used; its rules may differ for this
                      student.
                    </span>
                  )}
                </section>
              )}

              {parsed.warnings.length > 0 && (
                <ul className="space-y-1 border border-warn-line bg-warn-soft px-4 py-3 text-xs text-warn">
                  {parsed.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}

              <section aria-label="Completed courses">
                <h3 className="text-sm font-bold">
                  Completed <span className="font-normal text-mute">· {plural(r.known.length, "course")} added</span>
                </h3>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {r.known.map((c) => (
                    <li key={c.code} className="flex items-center gap-1.5 border border-line px-2 py-1 text-xs">
                      {c.code}
                      <span className={`${gradeClass(c.grade)} min-w-0 px-1.5 py-0 text-[11px]`}>{c.grade}</span>
                    </li>
                  ))}
                </ul>
                {parsed.superseded.length > 0 && (
                  <p className="mt-2 text-xs text-mute">
                    {plural(parsed.superseded.length, "earlier attempt")} replaced by a repeat{" "}
                    {parsed.superseded.length === 1 ? "was" : "were"} ignored (
                    {parsed.superseded.map((c) => `${c.code} ${c.grade || ""}`.trim()).join(", ")}).
                  </p>
                )}
                {parsed.serviceLearning && (
                  <p className="mt-2 text-xs text-mute">
                    A service-learning course was found, so the civic engagement requirement is marked as met.
                  </p>
                )}
              </section>

              {r.progressKnown.length > 0 && (
                <section aria-label="In progress">
                  <h3 className="text-sm font-bold">
                    In progress <span className="font-normal text-mute">· planned in their semester</span>
                  </h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {r.progressKnown.map((c) => (
                      <li key={c.code} className="border border-line px-2 py-1 text-xs">
                        {c.code} <span className="text-mute">· {termLabel(c.term)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {(r.unknown.length > 0 || r.progressUnknown.length > 0) && (
                <section aria-label="Not in the catalog">
                  <h3 className="text-sm font-bold">
                    Not in Lumen’s catalog <span className="font-normal text-mute">· {plural(r.unknown.length + r.progressUnknown.length, "course")}</span>
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-mute">
                    Lumen audits only the courses the B.Sc. in Computer Science names. Courses like these can fill
                    the minor (15 SCH) and free elective (6 SCH) slots, which are checked by credits only. Choose what
                    each passed course counts as; anything left on Skip is not added.
                  </p>
                  <p className="mt-2 text-[11px] font-semibold tabular-nums text-mute">
                    Slots left: {open("minor")} minor, {open("free")} free elective
                  </p>
                  <ul className="mt-2 border-t border-line">
                    {r.unknown.map((c) => (
                      <UnknownRow
                        key={c.code}
                        course={c}
                        value={choices[c.code] ?? "skip"}
                        onChange={(slot) => setChoices((s) => ({ ...s, [c.code]: slot }))}
                      />
                    ))}
                    {r.progressUnknown.map((c) => (
                      <li key={c.code} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm">
                        <span>
                          <span className="text-xs text-mute">{c.code}</span> {c.title}
                        </span>
                        <span className="text-xs text-mute">in progress, not added</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <footer className="flex items-center justify-end gap-3 border-t border-line px-6 py-4">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={apply}>
                Add to plan
              </button>
            </footer>
          </div>
        )}
      </dialog>
    </>
  );
}

function UnknownRow({
  course: c,
  value,
  onChange,
}: {
  course: TranscriptCourse;
  value: Slot;
  onChange: (slot: Slot) => void;
}) {
  const counts = passed(c);
  return (
    <li className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm">
      <span className="min-w-0">
        <span className="text-xs text-mute">{c.code}</span> {c.title}
        <span className="ml-2 text-xs text-mute">{c.credits} SCH</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className={`${gradeClass(c.grade)} min-w-0 px-1.5 py-0 text-[11px]`}>{c.grade}</span>
        {counts ? (
          <select
            aria-label={`What ${c.code} counts as`}
            className="field px-1.5 py-1 text-xs"
            value={value}
            onChange={(e) => onChange(e.target.value as Slot)}
          >
            <option value="skip">Skip</option>
            <option value="minor">Minor slot</option>
            <option value="free">Free elective</option>
          </select>
        ) : (
          <span className="w-28 text-xs text-mute">not passed</span>
        )}
      </span>
    </li>
  );
}
