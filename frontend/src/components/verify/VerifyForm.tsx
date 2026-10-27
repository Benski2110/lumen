"use client";

// Checking a pre-registration form (A63): the record Lumen keeps for a verification code, and,
// for a PDF dropped here, whether its signed contents are Lumen's and unedited. Public, so the
// registrar needs no account; it shows only what is printed on the form itself.

import { useEffect, useState } from "react";

import { Enter, Words } from "@/components/motion/Enter";
import { readFormKeywords } from "@/lib/prereg";
import { getForm, verifyForm, type FormPayload, type FormRecord, UsersError } from "@/lib/users";
import { EclipseButton } from "@/components/ui/EclipseButton";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "—");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

type FileCheck =
  | { kind: "ok"; payload: FormPayload }
  | { kind: "edited"; record: FormPayload | null }
  | { kind: "withdrawn" }
  | { kind: "not-lumen" }
  | { kind: "error"; message: string };

// The payload and signature a form's PDF carries in its Keywords.
async function readPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const { info } = await doc.getMetadata();
    return readFormKeywords((info as { Keywords?: string }).Keywords);
  } finally {
    await task.destroy();
  }
}

function Record({ p }: { p: FormPayload }) {
  const item = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-[12px] text-mute">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value || "—"}</dd>
    </div>
  );
  return (
    <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3">
      {item("Student", `${p.student.name}${p.student.student_id ? ` · ${p.student.student_id}` : ""}`)}
      {item("Semester", `${cap(p.term)} ${p.year}`)}
      {item("Degree", [p.school, p.program, p.degree].filter(Boolean).join(" · "))}
      {item("Courses", p.courses.join(", "))}
      {item("Alternates", p.alternates.join(", "))}
      {item("Mentor", p.mentor.name ? `${p.mentor.name} · approved ${day(p.mentor.approved_at)}` : "")}
      {item("Advisor", `${p.advisor.name} · approved ${day(p.advisor.cleared_at)}`)}
    </dl>
  );
}

export default function VerifyForm({ code: initial }: { code?: string }) {
  const [code, setCode] = useState(initial ?? "");
  const [record, setRecord] = useState<FormRecord | null>(null);
  const [lookup, setLookup] = useState<"idle" | "loading" | "missing" | "error">(initial ? "loading" : "idle");
  const [file, setFile] = useState<FileCheck | null>(null);
  const [checking, setChecking] = useState(false);

  const find = async (c: string) => {
    setLookup("loading");
    setRecord(null);
    try {
      setRecord(await getForm(c));
      setLookup("idle");
    } catch (e) {
      setLookup(e instanceof UsersError && e.status === 404 ? "missing" : "error");
    }
  };

  useEffect(() => {
    if (!initial) return;
    let live = true;
    getForm(initial)
      .then((r) => live && (setRecord(r), setLookup("idle")))
      .catch((e) => live && setLookup(e instanceof UsersError && e.status === 404 ? "missing" : "error"));
    return () => {
      live = false;
    };
  }, [initial]);

  const checkFile = async (f: File) => {
    setChecking(true);
    setFile(null);
    try {
      const read = await readPdf(f);
      if (!read) return setFile({ kind: "not-lumen" });
      const result = await verifyForm(read.payload, read.signature);
      if (!result.authentic) setFile({ kind: "edited", record: result.record });
      else if (!result.matches_record) setFile({ kind: "withdrawn" });
      else setFile({ kind: "ok", payload: read.payload });
    } catch (e) {
      setFile({ kind: "error", message: (e as Error).message });
    } finally {
      setChecking(false);
    }
  };

  // A result arrives with a small scale, so a new answer is noticed.
  const banner = (tone: "ok" | "danger" | "warn", title: string, text?: string) => (
    <Enter
      from="scale"
      duration={0.45}
      role="status"
      className={`mt-5 rounded-[var(--radius-ctl)] border px-4 py-3 text-sm ${
        tone === "ok" ? "border-ok-line bg-ok-soft text-ok" : tone === "warn" ? "border-warn-line bg-warn-soft text-warn" : "border-danger-line bg-danger-soft text-danger"
      }`}
    >
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1">{text}</p>}
    </Enter>
  );

  return (
    <main className="mx-auto w-full max-w-[900px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <Enter as="p" className="eyebrow">
        Verify a form
      </Enter>
      <Words
        as="h1"
        step={1}
        text="Pre-registration form"
        className="mt-3 font-display text-[clamp(2.2rem,5vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.025em]"
      />
      <Enter as="p" step={3} className="mt-4 max-w-2xl text-base leading-relaxed text-mute">
        Every form approved in Lumen carries a verification code and a QR code. Enter the code to see the form Lumen
        recorded, or check the PDF file itself.
      </Enter>

      <Enter as="section" step={4} className="card mt-10 p-6 md:p-8" aria-label="Look up a code">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) void find(code);
          }}
        >
          <label className="flex min-w-64 flex-1 flex-col gap-1.5 sm:max-w-sm">
            <span className="eyebrow">Verification code</span>
            <input className="field uppercase" placeholder="e.g. 7KQ2M-9XD4R" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <EclipseButton type="submit" disabled={!code.trim() || lookup === "loading"}>
            {lookup === "loading" ? "Checking…" : "Check code"}
          </EclipseButton>
        </form>
        {lookup === "missing" &&
          banner("danger", "No approved form has this code.", "The code is wrong, or the approval was withdrawn or replaced by a newer form.")}
        {lookup === "error" && banner("danger", "Lumen could not be reached. Try again in a moment.")}
        {record &&
          (record.signature_valid
            ? banner("ok", `Approved in Lumen · ${record.code}`, "This is the form Lumen recorded. A printed copy should match it exactly.")
            : banner("danger", "Lumen's record for this code fails its own signature check.", "Report this to the CLE."))}
        {record && <Record p={record.payload} />}
      </Enter>

      <Enter as="section" step={5} className="card mt-6 p-6 md:p-8" aria-label="Check a PDF">
        <h2 className="text-base font-semibold">Check a PDF</h2>
        <p className="mt-1 text-sm text-mute">
          The form’s contents are signed inside the PDF. Choose the file to see whether it is Lumen’s and unedited. It is
          read in this browser; only the signed contents are sent to Lumen to check.
        </p>
        <input
          type="file"
          accept="application/pdf"
          aria-label="Form PDF to check"
          className="mt-4 block text-sm file:mr-3 file:rounded-[var(--radius-ctl)] file:border file:border-line file:bg-card file:px-3 file:py-1.5 file:text-sm"
          onChange={(e) => e.target.files?.[0] && void checkFile(e.target.files[0])}
        />
        {checking && <p className="mt-4 text-sm text-mute">Checking…</p>}
        {file?.kind === "ok" && banner("ok", "Authentic: signed by Lumen, unedited, and still approved.")}
        {file?.kind === "ok" && <Record p={file.payload} />}
        {file?.kind === "edited" &&
          banner("danger", "This PDF has been edited.", "Its contents no longer match Lumen's signature. Below is what Lumen actually approved for its code, if the approval still stands.")}
        {file?.kind === "edited" && file.record && <Record p={file.record} />}
        {file?.kind === "withdrawn" &&
          banner("warn", "Signed by Lumen, but no longer valid.", "The approval was withdrawn, or replaced by a newer form for the same semester.")}
        {file?.kind === "not-lumen" && banner("danger", "This PDF is not a form from Lumen.", "It carries no Lumen signature.")}
        {file?.kind === "error" && banner("danger", "The file could not be checked.", file.message)}
      </Enter>
    </main>
  );
}
