"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { playIntro } from "@/components/intro/Intro";
import { useAuth } from "@/lib/auth";
import { nextPath } from "@/lib/redirect";

type Mode = "signin" | "create";

const MODES: { id: Mode; label: string }[] = [
  { id: "signin", label: "Sign in" },
  { id: "create", label: "Create account" },
];

export default function AuthForm() {
  const auth = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mentor, setMentor] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in (or just now): back to the page that asked for it, else the planner.
  useEffect(() => {
    if (auth.status === "signed-in") router.replace(nextPath(window.location.search));
  }, [auth.status, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signin") await auth.login(email, password);
      else
        await auth.register({
          email,
          password,
          name,
          role: mentor ? "mentor" : "student",
          invite_code: mentor ? code : undefined,
        });
      // The splash welcomes the person in while the page changes to where they were going.
      playIntro();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const create = mode === "create";

  return (
    <div className="card">
      <div role="tablist" aria-label="Account" className="flex border-b border-line">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            className={`flex-1 px-3 py-3.5 text-[13px] font-medium transition-colors ${
              mode === m.id ? "bg-ink text-paper" : "text-mute hover:text-ink"
            }`}
            onClick={() => {
              setMode(m.id);
              setError(null);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-5 p-6 md:p-8">
        {create && (
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Name</span>
            <input
              className="field"
              autoComplete="name"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Email</span>
          <input
            className="field"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Password</span>
          <input
            className="field"
            type="password"
            autoComplete={create ? "new-password" : "current-password"}
            required
            minLength={create ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {create && <span className="text-xs text-mute">At least 8 characters.</span>}
        </label>

        {create && (
          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-ink"
                checked={mentor}
                onChange={(e) => setMentor(e.target.checked)}
              />
              I’m a peer mentor
            </label>
            {mentor && (
              <label className="flex flex-col gap-1.5">
                <span className="eyebrow">Mentor invite code</span>
                <input
                  className="field"
                  required
                  autoComplete="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <span className="text-xs text-mute">The CLE gives this code to its mentors.</span>
              </label>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn-primary self-start" disabled={busy}>
          {busy ? "One moment…" : create ? "Create account" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
