"use client";

import { useState } from "react";

import { useAuth } from "@/lib/auth";
import { updateMe, type Bac } from "@/lib/users";

const BACS: { value: Bac; label: string; note: string }[] = [
  { value: "moroccan", label: "Moroccan bac", note: "The French requirement applies as in the catalog." },
  {
    value: "french",
    label: "French bac",
    note: "If you entered in Fall 2025 or later, you can replace the French requirement with another language course. Otherwise it applies as in the catalog.",
  },
  {
    value: "international",
    label: "International bac",
    note: "You can replace the French requirement with any language course (French, Spanish, Korean or German).",
  },
];

// The student's baccalaureate decides how the French requirement is met in the planner. Saved as
// soon as it is chosen (the transcript import reads it). On Profile it is a card of its own; the
// setup page puts it inside its "About you" card (`className`).
export default function BacPicker({ className = "card p-6 md:p-8 md:col-span-2" }: { className?: string }) {
  const { user, token, setUser } = useAuth();
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  if (!user || !token) return null;

  const choose = async (bac: Bac) => {
    setError(null);
    setState("saving");
    try {
      const saved = await updateMe(token, user.name, { bac });
      setUser(saved);
      // An out-of-date users service accepts the request but drops the field.
      if (saved.bac !== bac) throw new Error("Your choice was not saved. The users service may need updating.");
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  };

  const current = BACS.find((b) => b.value === user.bac);
  return (
    <section aria-labelledby="bac-h" className={className}>
      <h2 id="bac-h" className="eyebrow">Your baccalaureate</h2>
      <div role="radiogroup" aria-labelledby="bac-h" className="mt-5 flex flex-wrap gap-3">
        {BACS.map((b) => (
          <label
            key={b.value}
            className={`btn cursor-pointer ${user.bac === b.value ? "btn-primary" : ""}`}
          >
            <input
              type="radio"
              name="bac"
              className="sr-only"
              checked={user.bac === b.value}
              disabled={state === "saving"}
              onChange={() => choose(b.value)}
            />
            {b.label}
          </label>
        ))}
      </div>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute" role="status">
        {current ? current.note : "Choose one so the planner knows how you meet the French requirement."}
        {state === "saved" && " Saved."}
      </p>
      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
