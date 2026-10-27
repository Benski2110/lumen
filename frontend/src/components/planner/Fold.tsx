"use client";

// A section folded into one summary line, opened by a button beside it (the planner's settings).
// Completed courses and semesters already taken are always shown (user's request, 2026-10-27).

import { useState } from "react";

interface Props {
  label: string; // what the section is, e.g. "Plan settings"
  summary: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}

export default function Fold({ label, summary, defaultOpen = false, children, className = "" }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 text-sm text-mute">
          <span className="font-semibold text-ink">{label}</span>
          <span> · {summary}</span>
        </p>
        <button type="button" className="btn px-3 py-1.5 text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : label === "Plan settings" ? "Edit" : "Show"}
        </button>
      </div>
      {open && <div className="mt-4">{children}</div>}
    </div>
  );
}
