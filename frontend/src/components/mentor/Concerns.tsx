"use client";

// Advisor conversations students shared with this mentor: open ones first, each with the
// student's note and the full conversation, and a way to mark it resolved.

import { useEffect, useState } from "react";

import { listMentorConcerns, setConcernResolved, type Concern } from "@/lib/users";

function ConcernCard({ concern, token, onChange }: { concern: Concern; token: string; onChange: (c: Concern) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = concern.messages.find((m) => m.role === "student")?.content ?? "";
  const resolved = concern.resolved_at !== null;

  const toggle = async () => {
    setBusy(true);
    try {
      onChange(await setConcernResolved(token, concern.id, !resolved));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`border border-line bg-card ${resolved ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
        <div className="min-w-0 max-w-2xl">
          <p className="text-base font-semibold">
            {concern.student_name}
            <span className="ml-3 text-[13px] font-normal text-mute">
              {new Date(concern.created_at).toLocaleString()}
              {resolved && " · resolved"}
            </span>
          </p>
          {concern.note && <p className="mt-2 text-[15px] leading-relaxed">“{concern.note}”</p>}
          <p className="mt-2 text-sm leading-relaxed text-mute">Started with: {first}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="btn"
            aria-expanded={open}
            aria-controls={`concern-${concern.id}`}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide conversation" : "Read conversation"}
          </button>
          <button type="button" className={resolved ? "btn" : "btn btn-primary"} disabled={busy} onClick={toggle}>
            {resolved ? "Reopen" : "Mark resolved"}
          </button>
        </div>
      </div>
      {open && (
        <ol id={`concern-${concern.id}`} className="flex flex-col gap-3 border-t border-line bg-paper px-5 py-4">
          {concern.messages.map((m, i) => (
            <li key={i} className="text-sm leading-relaxed">
              <span className="font-semibold">{m.role === "student" ? concern.student_name : "Advisor"}: </span>
              <span className="whitespace-pre-line">{m.content}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export default function Concerns({ token }: { token: string }) {
  const [concerns, setConcerns] = useState<Concern[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listMentorConcerns(token)
      .then((c) => live && setConcerns(c))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const update = (next: Concern) =>
    setConcerns((all) => (all ?? []).map((c) => (c.id === next.id ? next : c)));

  const open = (concerns ?? []).filter((c) => c.resolved_at === null);
  const done = (concerns ?? []).filter((c) => c.resolved_at !== null);

  return (
    <section aria-labelledby="concerns-h" className="mt-10">
      <h2 id="concerns-h" className="font-display text-xl font-semibold tracking-[-0.01em]">
        Shared concerns
      </h2>
      <p className="mt-1 text-sm text-mute">
        {concerns === null
          ? error ?? "Loading…"
          : open.length === 0
            ? "Nothing open. Students can share a conversation from the Advisor page."
            : `${open.length} open ${open.length === 1 ? "concern" : "concerns"}.`}
      </p>
      {open.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3" aria-label="Open concerns">
          {open.map((c) => (
            <ConcernCard key={c.id} concern={c} token={token} onChange={update} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-mute">Resolved ({done.length})</summary>
          <ul className="mt-3 flex flex-col gap-3" aria-label="Resolved concerns">
            {done.map((c) => (
              <ConcernCard key={c.id} concern={c} token={token} onChange={update} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
