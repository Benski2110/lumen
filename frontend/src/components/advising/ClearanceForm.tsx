"use client";

// The pre-registration form as the advisor reviews it: the registrar's paper form, section by
// section (student, selected courses, alternates, the student's certification, mentor and
// advisor), with the decision at the bottom: approve, or deny with the reason and a meeting the
// student is called to (A63, A65).

import { useState } from "react";

import MeetingFields, { MeetingLine } from "@/components/meetings/MeetingFields";
import { EMPTY_MEETING, meetingReady, meetingWhen } from "@/lib/meetings";
import { formCredits, type FormRow, type PreregForm } from "@/lib/prereg";
import type { Meeting, MeetingIn } from "@/lib/users";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export type FormState = "none" | "cleared" | "denied" | "changed";

interface Props {
  form: PreregForm;
  state: FormState;
  comment: string; // the reason, when denied
  meeting: Meeting | null; // the meeting called with the denial
  blocker: string | null; // why it cannot be approved yet
  busy: boolean;
  onApprove: () => void;
  onDeny: (reason: string, meeting: MeetingIn) => void;
  onUndo: () => void;
  onDownload: (() => void) | null; // once approved
}

function Courses({ label, rows, empty }: { label: string; rows: FormRow[]; empty: string }) {
  return (
    <div className="mt-6">
      <h4 className="text-sm font-semibold">{label}</h4>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-mute">{empty}</p>
      ) : (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-[12px] text-mute">
            <tr className="border-b border-line">
              <th className="py-1.5 pr-3 font-medium">Department</th>
              <th className="py-1.5 pr-3 font-medium">Course title</th>
              <th className="py-1.5 pr-3 font-medium">Course ID</th>
              <th className="py-1.5 text-right font-medium">SCH</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className="border-b border-line last:border-b-0">
                <td className="py-1.5 pr-3">{r.department}</td>
                <td className="py-1.5 pr-3">{r.title}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.code}</td>
                <td className="py-1.5 text-right tabular-nums">{r.credits ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function ClearanceForm({ form, state, comment, meeting, blocker, busy, onApprove, onDeny, onUndo, onDownload }: Props) {
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState("");
  const [call, setCall] = useState<MeetingIn>(EMPTY_MEETING);
  const ready = reason.trim().length > 0 && meetingReady(call);
  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-[12px] text-mute">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value || "—"}</dd>
    </div>
  );

  return (
    <section className="card p-5 md:p-6" aria-label={`Pre-registration form, ${cap(form.term)} ${form.year}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <h3 className="font-display text-lg font-semibold tracking-[-0.01em]">Pre-registration form</h3>
        <p className="text-sm text-mute">
          {cap(form.term)} semester {form.year}
          {form.code ? ` · ${form.code}` : ""}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
        {field("Student name", form.student.name)}
        {field("Student ID", form.student.studentId)}
        {field("School", form.school)}
        {field("Degree", [form.program, form.degree].filter(Boolean).join(" · "))}
      </dl>

      <Courses label={`Selected courses · ${form.courses.length} courses, ${formCredits(form)} SCH`} rows={form.courses} empty="No courses planned." />
      <Courses label="Alternate courses" rows={form.alternates} empty="None given." />

      <p className="mt-6 rounded-[var(--radius-ctl)] bg-tint px-3 py-2.5 text-[13px] leading-relaxed">
        <span className="font-semibold">The student certifies:</span> I commit to the courses selected with the advising unit. I
        understand that it is my responsibility to meet the graduation requirements, and that registering for a course that
        does not meet my degree requirements will delay my graduation.
        {form.sentAt && <span className="text-mute"> Sent through Lumen on {day(form.sentAt)}.</span>}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
        {field("Mentor", form.mentor.name ? `${form.mentor.name} · approved ${day(form.mentor.approvedAt)}` : "")}
        {field("Advisor", form.advisor.name ? `${form.advisor.name} · approved ${day(form.advisor.clearedAt)}` : "")}
      </dl>

      <div className="mt-5 border-t border-line pt-4">
        {state === "cleared" ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-[12px] font-medium text-ok">Approved</span>
            {onDownload && (
              <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" onClick={onDownload}>
                Download form
              </button>
            )}
            <button type="button" className="btn px-3 py-1.5 text-xs" disabled={busy} onClick={onUndo}>
              Withdraw approval
            </button>
          </div>
        ) : state === "denied" ? (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-[12px] font-medium text-mute">Denied</span>
              <span className="text-sm text-mute">“{comment}” · waiting for the student to change the semester</span>
              <button type="button" className="btn px-3 py-1.5 text-xs" disabled={busy} onClick={onUndo}>
                Undo
              </button>
            </div>
            {meeting?.about === "form" && (
              <MeetingLine starts={meetingWhen(meeting.starts_at)} place={meeting.place} confirmed={meeting.status === "confirmed"} />
            )}
          </div>
        ) : denying ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) onDeny(reason, call);
            }}
          >
            <label className="flex flex-col gap-1.5 text-sm" htmlFor="deny-reason">
              Why is the form denied? The student sees this.
              <textarea id="deny-reason" className="field min-h-20" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <MeetingFields value={call} onChange={setCall} />
            <span className="flex gap-2">
              <button type="submit" className="btn btn-primary px-3 py-1.5 text-xs" disabled={busy || !ready}>
                Deny and call a meeting
              </button>
              <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => setDenying(false)}>
                Cancel
              </button>
            </span>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {state === "changed" && <span className="text-sm text-warn">The semester has changed since you last answered.</span>}
            <button
              type="button"
              className="btn btn-primary px-3 py-1.5 text-xs aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
              aria-disabled={!!blocker || busy}
              title={blocker ?? "Approve the form and clear the student to register"}
              onClick={() => !blocker && !busy && onApprove()}
            >
              Approve form
            </button>
            <button type="button" className="btn px-3 py-1.5 text-xs" disabled={busy} onClick={() => setDenying(true)}>
              Deny…
            </button>
            {blocker && <span className="text-sm text-mute">{blocker}</span>}
          </div>
        )}
      </div>
    </section>
  );
}
