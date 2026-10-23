"use client";

// The meeting a mentor or advisor calls when sending a plan back or denying a form (A65): when,
// where, and an optional note. The student sees it in Lumen and by email, and confirms it.

import { useId } from "react";

import { nowLocal } from "@/lib/meetings";
import type { MeetingIn } from "@/lib/users";

export default function MeetingFields({ value, onChange }: { value: MeetingIn; onChange: (m: MeetingIn) => void }) {
  const id = useId();
  const set = (patch: Partial<MeetingIn>) => onChange({ ...value, ...patch });
  return (
    <fieldset className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line bg-paper p-3.5">
      <legend className="px-1 text-[13px] font-semibold">Meet the student</legend>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
        <label className="flex flex-col gap-1.5 text-[13px]" htmlFor={`${id}-when`}>
          When
          <input
            id={`${id}-when`}
            type="datetime-local"
            className="field"
            required
            min={nowLocal()}
            value={value.starts_at}
            onChange={(e) => set({ starts_at: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px]" htmlFor={`${id}-where`}>
          Where
          <input
            id={`${id}-where`}
            className="field"
            required
            maxLength={200}
            placeholder="e.g. Building 8, office 204, or a Teams link"
            value={value.place}
            onChange={(e) => set({ place: e.target.value })}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-[13px]" htmlFor={`${id}-note`}>
        Note for the student (optional)
        <input id={`${id}-note`} className="field" maxLength={1000} placeholder="e.g. Bring your transcript." value={value.note ?? ""} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <p className="text-[12px] text-mute">The student gets an email with this and confirms in Lumen; you are told when they do.</p>
    </fieldset>
  );
}

// A meeting already called, one line: when, where, and whether the student confirmed.
export function MeetingLine({ starts, place, confirmed }: { starts: string; place: string; confirmed: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
      <span className="font-medium">Meeting {starts}</span>
      <span className="text-mute">· {place}</span>
      <span
        className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
          confirmed ? "border-ok-line bg-ok-soft text-ok" : "border-line bg-card text-mute"
        }`}
      >
        {confirmed ? "Confirmed" : "Waiting for the student"}
      </span>
    </span>
  );
}
