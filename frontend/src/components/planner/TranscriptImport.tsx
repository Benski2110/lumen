"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { getCatalogs, getCourses, repairPlan, validatePlan, type Course, type Plan } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { languageInsteadOfFrench } from "@/lib/bac";
import { academicYearStart, describeEdition, editionForEntry } from "@/lib/catalog";
import { compareTerms, currentTerm, nextTerm, termLabel } from "@/lib/plan";
import {
  applyTranscript,
  defaultChoices,
  isLanguage,
  firstTerm,
  lastTerm,
  passed,
  review,
  slotsFor,
  suggestSpecialization,
  uncounted,
  type Slot,
} from "@/lib/transcript/apply";
import { parseTranscript, type ParsedTranscript, type TranscriptCourse } from "@/lib/transcript/parse";
import { readPdfPieces, ScannedPdfError, TranscriptFileError } from "@/lib/transcript/read";
import { readScan, type ScanResult } from "@/lib/transcript/scan";
import ScanReview from "./ScanReview";
import { Button } from "@/components/ui/Button";

interface Props {
  plan: Plan;
  catalog: Map<string, Course>;
  onImport: (plan: Plan, message: string) => void;
  allowSummer: boolean; // whether the plan that is built may use summer sessions
  /** "hero": just the button, for the planner's header; the Completed column shows the long form. */
  variant?: "inline" | "hero";
}

const gradeClass = (g: string) => (g ? `grade grade-${g[0].toLowerCase()}` : "grade");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Import completed courses from the AUI unofficial transcript (PDF). The file is read in
// the browser; only course codes and grades reach the plan.
export default function TranscriptImport({ plan, catalog, onImport, allowSummer, variant = "inline" }: Props) {
  const hero = variant === "hero";
  const bac = useAuth().user?.bac;
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [parsed, setParsed] = useState<ParsedTranscript | null>(null);
  const [choices, setChoices] = useState<Record<string, Slot>>({});
  // Exchange courses counted as an AUI course: which one, as typed.
  const [equivalents, setEquivalents] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editionPick, setEditionPick] = useState<string | null>(null);
  const [specPick, setSpecPick] = useState<string | null>(null);
  const [buildPlan, setBuildPlan] = useState(true);
  const [planning, setPlanning] = useState(false);

  // The catalog edition the student entered under, read from their first semester. The
  // mentor can change it; the course list used below is that edition's.
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const first = parsed ? firstTerm(parsed) : null;
  const entry = first && catalogs.data ? editionForEntry(catalogs.data, academicYearStart(first)) : null;
  const editionYear = editionPick ?? entry?.year ?? plan.catalog_year ?? undefined;
  // With an international bac, or a French bac from the 2025-2026 edition on, any language course
  // replaces French (A45); the profile says which bac.
  const international = languageInsteadOfFrench(bac, editionYear);
  // The program's specializations (thematic areas in engineering): the plan cannot be built
  // without one, so the one the courses already taken point to is suggested.
  const degree = catalogs.data?.find((c) => c.year === editionYear)?.degrees.find((d) => d.code === plan.program);
  const specs = degree?.specializations ?? [];
  const suggested = parsed && specs.length ? suggestSpecialization(parsed, specs) : null;
  const specChoice = specPick ?? plan.specialization ?? suggested ?? "";
  const specLabel = degree?.specialization_label ?? "Specialization";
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
    setEquivalents({});
    setEditionPick(null);
    setSpecPick(null);
  };

  const start = (result: ParsedTranscript) => {
    setChoices({});
    setEquivalents({});
    setEditionPick(null);
    setSpecPick(null);
    setParsed(result);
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
        start(result);
      }
    } catch (e) {
      if (e instanceof ScannedPdfError) await readScanned(file);
      else setError(e instanceof TranscriptFileError ? e.message : "That file could not be read.");
    } finally {
      setBusy(false);
      setProgress(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // A scan (the official copy): OCR in the browser, then every row is checked in ScanReview.
  const readScanned = async (file: File) => {
    setProgress("Reading the scan…");
    try {
      const { ocrPdf } = await import("@/lib/transcript/ocr");
      const pages = await ocrPdf(file, (done, total) => setProgress(`Reading the scan: page ${Math.min(done + 1, total)} of ${total}…`));
      const result = readScan(pages, codes);
      if (result.rows.length === 0) setError("No course rows could be read from this scan. Add the courses by hand.");
      else setScan(result);
    } catch {
      setError("This scan could not be read. Add the courses by hand, or import the portal's unofficial transcript.");
    }
  };

  const codes = new Set(editionCourses.data ? editionCourses.data.map((c) => c.code) : catalog.keys());
  const r = parsed ? review(parsed, codes, international) : null;
  const chosen = r ? { ...defaultChoices(r, international), ...choices } : choices;

  // The transcript's own earned total next to what counts toward the degree in Lumen: the
  // transcript alone, as it would be imported now, checked by the audit.
  const previewed =
    parsed && r && editionCourses.data
      ? applyTranscript({ ...plan, completed: [], terms: [], earlier_attempts: [] }, parsed, codes, choices, editionYear, international, equivalents)
      : null;
  const preview = previewed?.plan ?? null;
  const previewCheck = useQuery({
    queryKey: ["import-preview", preview],
    queryFn: () => validatePlan(preview!),
    enabled: !!preview && parsed?.careerEarned != null,
  });
  const nonDegree = new Set((editionCourses.data ?? []).filter((c) => !c.degree_credit).map((c) => c.code));
  const notCounted = r ? uncounted(r, choices, nonDegree, international) : [];

  // Slots still open for each kind, counting what the mentor has already assigned above.
  const used = new Set((plan.completed ?? []).map((c) => c.course));
  const open = (kind: "minor" | "free") =>
    slotsFor(kind, codes).filter((s) => !used.has(s)).length -
    Object.entries(chosen).filter(([code, k]) => k === kind && [...(r?.unknown ?? []), ...(r?.exchange ?? [])].some((c) => c.code === code && passed(c))).length;

  const apply = async () => {
    if (!parsed) return;
    const { plan: applied, slotted, noRoom, exchanged, unplaced } = applyTranscript(
      plan,
      parsed,
      codes,
      choices,
      editionYear,
      international,
      equivalents,
    );
    let next: Plan = { ...applied, specialization: specChoice || applied.specialization || null };
    const parts = [
      `Imported ${plural(r!.known.length, "course")} from the transcript`,
      r!.progressKnown.length ? `${r!.progressKnown.length} in progress planned` : "",
      slotted ? `${plural(slotted, "course")} counted as minor or free electives` : "",
      exchanged ? `${plural(exchanged, "exchange course")} added, pending your mentor's check` : "",
    ].filter(Boolean);
    let message = `${parts.join(", ")}.`;
    if (noRoom.length) message += ` No free slot was left for ${noRoom.join(", ")}.`;
    if (unplaced.length) message += ` Not added: ${unplaced.map((u) => `${u.code} (${u.reason})`).join("; ")}`;

    // Plan the semesters still ahead: the planner fills what the degree still needs, keeping
    // the courses in progress where they are.
    if (buildPlan && next.specialization) {
      setPlanning(true);
      try {
        // The plan starts at the first semester in progress; with none, at the semester after the
        // last one on the transcript, but never in the past.
        const latest = lastTerm(parsed);
        const after = latest ? nextTerm(latest, allowSummer) : currentTerm();
        const first = next.terms[0];
        const start = first
          ? { term: first.term, year: first.year }
          : compareTerms(after, currentTerm()) < 0
            ? currentTerm()
            : after;
        // The semesters under way keep what the transcript shows; the solver adds nothing to them.
        const underway = parsed.inProgress.map((c) => ({ term: c.term.term, year: c.term.year }));
        const freeze = underway.filter((t, i) => underway.findIndex((u) => u.term === t.term && u.year === t.year) === i);
        const result = await repairPlan(next, { allow_summer: allowSummer, start, freeze });
        if (result.plan) {
          const added = result.plan.terms.length - next.terms.length;
          next = result.plan;
          message += result.plan.terms.length
            ? ` Planned ${plural(Math.max(added, 0), "more semester")}, to ${termLabel(result.plan.terms.at(-1)!)}.`
            : " Nothing is left to plan.";
        } else {
          message += ` The remaining plan could not be built: ${result.message ?? "no plan found"}.`;
        }
      } catch (e) {
        message += ` The remaining plan could not be built: ${(e as Error).message}`;
      } finally {
        setPlanning(false);
      }
    }
    onImport(next, message);
    close();
  };

  return (
    <>
      {hero ? (
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            aria-label="Updated transcript PDF"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <Button
            variant="panel"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            title="Upload your latest AUI transcript (PDF, or a scan of the official copy) to bring the plan up to date. It is read in your browser."
          >
            {busy ? (progress ?? "Reading…") : "Update transcript"}
          </Button>
          {error && (
            <p role="alert" className="mt-2 max-w-xs text-xs text-on-panel">
              {error}
            </p>
          )}
        </div>
      ) : (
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
            <Button variant="outline" size="xs" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? (progress ?? "Reading…") : "Import transcript"}
            </Button>
            <span className="text-[11px] text-mute">AUI transcript (PDF, or a scan of the official copy), read in your browser</span>
          </div>
          {error && (
            <p role="alert" className="mt-1 text-xs text-danger">
              {error}
            </p>
          )}
        </>
      )}

      {scan && (
        <ScanReview
          scan={scan}
          onCancel={() => setScan(null)}
          onDone={(result) => {
            setScan(null);
            start(result);
          }}
        />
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
              <h2 id="transcript-title" className="mt-1 font-display text-2xl font-semibold tracking-[-0.01em]">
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

              {specs.length > 0 && (
                <section aria-label="Plan the rest" className="space-y-3 border border-line px-4 py-4">
                  <label className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                    <span className="eyebrow">{specLabel}</span>
                    <select
                      aria-label={`${specLabel} for the plan`}
                      className="field px-2 py-1 text-sm"
                      value={specChoice}
                      onChange={(e) => setSpecPick(e.target.value)}
                    >
                      <option value="">Not chosen yet</option>
                      {specs.map((sp) => (
                        <option key={sp.code} value={sp.code}>
                          {sp.title}
                        </option>
                      ))}
                    </select>
                    {suggested && !specPick && !plan.specialization && (
                      <span className="text-xs text-mute">Suggested from the courses already taken.</span>
                    )}
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-ink"
                      checked={buildPlan}
                      disabled={!specChoice}
                      onChange={(e) => setBuildPlan(e.target.checked)}
                    />
                    <span>
                      Also plan my remaining semesters
                      <span className="block text-xs text-mute">
                        {specChoice
                          ? "Fills what the degree still needs, semester by semester, after the ones you are in. You can change it afterwards."
                          : `Choose a ${specLabel.toLowerCase()} to plan the rest.`}
                      </span>
                    </span>
                  </label>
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
                {parsed.careerEarned != null && (
                  <p className="mt-2 text-xs text-mute" aria-label="Credits compared">
                    The transcript shows {parsed.careerEarned} credits earned
                    {previewCheck.data ? `; ${previewCheck.data.earned_credits} count toward the degree in Lumen` : ""}.
                    {previewCheck.data && previewCheck.data.earned_credits < parsed.careerEarned && notCounted.length > 0 && (
                      <>
                        {" "}
                        Not counted:{" "}
                        {notCounted.map((u) => `${u.code} (${u.credits} SCH, ${u.reason})`).join(", ")}.
                      </>
                    )}
                  </p>
                )}
                {parsed.superseded.length > 0 && (
                  <p className="mt-2 text-xs text-mute">
                    {plural(parsed.superseded.length, "earlier attempt")} replaced by a repeat{" "}
                    {parsed.superseded.length === 1 ? "is" : "are"} kept in your history (
                    {parsed.superseded.map((c) => `${c.code} ${c.grade || ""}`.trim()).join(", ")}).
                  </p>
                )}
                {parsed.renamed.length > 0 && (
                  <p className="mt-2 text-xs text-mute">
                    Older course numbers are recorded under today&apos;s:{" "}
                    {parsed.renamed.map((n) => `${n.from} → ${n.to}`).join(", ")}.
                  </p>
                )}
                {r.creditedFrench.length > 0 && (
                  <p className="mt-2 text-xs text-mute">
                    {r.creditedFrench.map((c) => c.code).join(", ")} (CR) is French credit the university
                    granted, not a class you took, so it is left out. With your bac, a language course fills the
                    French requirement instead.
                  </p>
                )}
                {parsed.serviceLearning.some(passed) && (
                  <p className="mt-2 text-xs text-mute">
                    Service-learning component found ({parsed.serviceLearning.find(passed)!.code} SL): it meets
                    civic engagement and counts its 1 credit.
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

              {r.exchange.length > 0 && (
                <section aria-label="Exchange courses">
                  <h3 className="text-sm font-bold">
                    Taken on exchange <span className="font-normal text-mute">· {plural(r.exchange.length, "course")}</span>
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-mute">
                    The transcript shows the partner school&apos;s codes only. Choose what each course counts as, as
                    on your approved course list. Your mentor then checks each one; you can see and change them on your
                    profile.
                  </p>
                  <datalist id="aui-courses">
                    {(editionCourses.data ?? []).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.title}
                      </option>
                    ))}
                  </datalist>
                  {[...new Set(r.exchange.map((c) => c.exchange ?? ""))].map((school) => (
                    <div key={school} className="mt-3">
                      <p className="eyebrow">{school || "Transfer credit"}</p>
                      <ul className="mt-1 border-t border-line">
                        {r.exchange
                          .filter((c) => (c.exchange ?? "") === school)
                          .map((c) => (
                            <ExchangeRow
                              key={c.code}
                              course={c}
                              value={chosen[c.code] ?? "skip"}
                              equivalent={equivalents[c.code] ?? ""}
                              problem={previewed?.unplaced.find((u) => u.code === c.code)?.reason}
                              onChange={(slot) => setChoices((s) => ({ ...s, [c.code]: slot }))}
                              onEquivalent={(code) => setEquivalents((e) => ({ ...e, [c.code]: code }))}
                            />
                          ))}
                      </ul>
                    </div>
                  ))}
                </section>
              )}

              {(r.unknown.length > 0 || r.progressUnknown.length > 0) && (
                <section aria-label="Not in the catalog">
                  <h3 className="text-sm font-bold">
                    Not in Lumen’s catalog <span className="font-normal text-mute">· {plural(r.unknown.length + r.progressUnknown.length, "course")}</span>
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-mute">
                    Lumen audits only the courses its programs name. Courses like these can fill minor and free
                    elective slots, which are checked by credits only. Choose what each passed course counts as;
                    anything left on Skip is not added.
                  </p>
                  {!bac && r.unknown.some((c) => isLanguage(c.code)) && (
                    <p className="mt-2 text-xs leading-relaxed text-mute">
                      International bac, or a French bac from Fall 2025 on? Set it on your{" "}
                      <a href="/profile" className="underline">
                        profile
                      </a>{" "}
                      and import again: a language course then counts toward the French requirement.
                    </p>
                  )}
                  <p className="mt-2 text-[11px] font-semibold tabular-nums text-mute">
                    Slots left: {open("minor")} minor, {open("free")} free elective
                  </p>
                  <ul className="mt-2 border-t border-line">
                    {r.unknown.map((c) => (
                      <UnknownRow
                        key={c.code}
                        course={c}
                        value={chosen[c.code] ?? "skip"}
                        international={international}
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
              <Button variant="outline" onClick={close} disabled={planning}>
                Cancel
              </Button>
              <Button onClick={() => void apply()} disabled={planning}>
                {planning ? "Planning…" : "Add to plan"}
              </Button>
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
  international,
  onChange,
}: {
  course: TranscriptCourse;
  value: Slot;
  international: boolean;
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
            {international && <option value="language">Language (instead of French)</option>}
          </select>
        ) : (
          <span className="w-28 text-xs text-mute">not passed</span>
        )}
      </span>
    </li>
  );
}

// An exchange course: free elective by default, or a minor course, an AUI course from the
// student's approved list, or nothing (A56).
function ExchangeRow({
  course: c,
  value,
  equivalent,
  problem,
  onChange,
  onEquivalent,
}: {
  course: TranscriptCourse;
  value: Slot;
  equivalent: string;
  problem?: string; // why it would not be added as chosen
  onChange: (slot: Slot) => void;
  onEquivalent: (code: string) => void;
}) {
  // Until a course is typed, there is nothing to complain about.
  const shown = value === "course" && !equivalent.trim() ? undefined : problem;
  return (
    <li className="border-b border-line py-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="text-xs text-mute">{c.code}</span> {c.title}
          <span className="ml-2 text-xs text-mute">{c.credits} SCH</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className={`${gradeClass(c.grade)} min-w-0 px-1.5 py-0 text-[11px]`}>{c.grade}</span>
          {passed(c) ? (
            <select
              aria-label={`What ${c.code} counts as`}
              className="field px-1.5 py-1 text-xs"
              value={value}
              onChange={(e) => onChange(e.target.value as Slot)}
            >
              <option value="free">Free elective</option>
              <option value="minor">Minor course</option>
              <option value="course">An AUI course…</option>
              <option value="skip">Don&apos;t count</option>
            </select>
          ) : (
            <span className="w-28 text-xs text-mute">not passed</span>
          )}
        </span>
      </div>
      {value === "course" && passed(c) && (
        <label className="mt-2 flex flex-wrap items-center justify-end gap-2 text-xs">
          <span className="text-mute">Counts as</span>
          <input
            list="aui-courses"
            aria-label={`AUI course ${c.code} counts as`}
            aria-invalid={!!shown}
            placeholder="e.g. CSC 3374"
            className="field w-36 px-2 py-1 text-xs"
            value={equivalent}
            onChange={(e) => onEquivalent(e.target.value)}
          />
        </label>
      )}
      {shown && <p className="mt-1 text-right text-xs text-danger">{shown}</p>}
    </li>
  );
}
