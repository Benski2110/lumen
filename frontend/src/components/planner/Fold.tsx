"use client";

// A section folded into one summary line, opened by a button beside it (the planner's settings).
// Completed courses and semesters already taken are always shown (user's request, 2026-10-27).

import { useState } from "react";
import { EclipseButton } from "@/components/ui/EclipseButton";

interface Props {
  label: string; // what the section is, e.g. "Plan settings"
  summary: React.ReactNode;
  note?: React.ReactNode; // small text beside the button (the planner puts "Saved to your account" here)
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}

export default function Fold({ label, summary, note, defaultOpen = false, children, className = "" }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 basis-full text-sm text-mute sm:basis-0 sm:flex-1">
          <span className="font-semibold text-ink">{label}</span>
          <span> · {summary}</span>
        </p>
        {note && <div className="min-w-0 max-w-sm text-right sm:ml-0">{note}</div>}
        <EclipseButton variant="outline" size="sm" className="ml-auto sm:ml-0" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : label === "Plan settings" ? "Edit" : "Show"}
        </EclipseButton>
      </div>
      {open && <div className="mt-4">{children}</div>}
    </div>
  );
}
