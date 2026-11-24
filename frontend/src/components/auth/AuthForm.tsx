"use client";

// Sign in or create an account. A pill switch (its highlight slides between the two), a password
// that can be shown, the account type as three cards, the invite code only when one is needed,
// and an error that arrives with a small shake (Motion).

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { playIntro } from "@/components/intro/Intro";
import { EASE } from "@/components/motion/Enter";
import { useAuth } from "@/lib/auth";
import { nextPath } from "@/lib/redirect";
import type { Role } from "@/lib/users";
import { Button } from "@/components/ui/Button";

export type Mode = "signin" | "create";

const MODES: { id: Mode; label: string }[] = [
  { id: "signin", label: "Sign in" },
  { id: "create", label: "Create account" },
];

const ROLES: { id: Role; label: string; text: string }[] = [
  { id: "student", label: "Student", text: "Plan my degree" },
  { id: "mentor", label: "Peer mentor", text: "Help students plan" },
  { id: "advisor", label: "AUI advisor", text: "Clear registrations" },
];

const EyeIcon = ({ open }: { open: boolean }) => (
  <svg aria-hidden viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.75 10S4.75 4.25 10 4.25 18.25 10 18.25 10 15.25 15.75 10 15.75 1.75 10 1.75 10Z" />
    <circle cx="10" cy="10" r="2.5" />
    {!open && <path d="M3 17 17 3" />}
  </svg>
);

// `home`: where a sign-in lands when no page sent the person here (the Ask Lumen app: /ask).
export default function AuthForm({ onMode, home = "/" }: { onMode?: (mode: Mode) => void; home?: string }) {
  const auth = useAuth();
  const router = useRouter();
  const id = useId();
  const [mode, setModeState] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>("student");
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ text: string; n: number } | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in (or just now): back to the page that asked for it, else Home (each role
  // has its own: an advisor's shows the students ready to clear).
  useEffect(() => {
    if (auth.status === "signed-in") router.replace(nextPath(window.location.search, home));
  }, [auth.status, router, home]);

  const setMode = (m: Mode) => {
    setModeState(m);
    setError(null);
    onMode?.(m);
  };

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
          role,
          invite_code: role === "student" ? undefined : code,
        });
      // The splash welcomes the person in while the page changes to where they were going.
      playIntro();
    } catch (err) {
      setError((prev) => ({ text: (err as Error).message, n: (prev?.n ?? 0) + 1 }));
      setBusy(false);
    }
  };

  const create = mode === "create";
  const label = "text-[13px] font-medium text-ink";
  const reveal = {
    initial: { height: 0, opacity: 0 },
    animate: { height: "auto", opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: { duration: 0.32, ease: EASE },
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="card p-6 md:p-8">
        <div role="tablist" aria-label="Account" className="relative flex rounded-full bg-tint p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={`relative flex-1 rounded-full px-3 py-2 text-[13px] font-semibold transition-colors ${mode === m.id ? "text-paper" : "text-mute hover:text-ink"}`}
              onClick={() => setMode(m.id)}
            >
              {mode === m.id && (
                <motion.span
                  layoutId={`${id}-mode`}
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-ink"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <span className="relative">{m.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
          <AnimatePresence initial={false}>
            {create && (
              <motion.div key="name" {...reveal} className="overflow-hidden">
                <label className="flex flex-col gap-1.5 pb-0.5">
                  <span className={label}>Name</span>
                  <input className="field" autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
              </motion.div>
            )}
          </AnimatePresence>
          <label className="flex flex-col gap-1.5">
            <span className={label}>Email</span>
            <input
              className="field"
              type="email"
              autoComplete="email"
              placeholder="you@aui.ma"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-password`} className={label}>
              Password
            </label>
            <span className="relative">
              <input
                id={`${id}-password`}
                className="field w-full pr-11"
                type={showPassword ? "text" : "password"}
                autoComplete={create ? "new-password" : "current-password"}
                required
                minLength={create ? 8 : undefined}
                aria-describedby={create ? `${id}-password-hint` : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-mute hover:text-ink"
                onClick={() => setShowPassword((v) => !v)}
              >
                <EyeIcon open={showPassword} />
              </button>
            </span>
            {create && (
              <span id={`${id}-password-hint`} className="text-xs text-mute">
                At least 8 characters.
              </span>
            )}
          </div>

          <AnimatePresence initial={false}>
            {create && (
              <motion.div key="role" {...reveal} className="overflow-hidden">
                <fieldset className="pt-1">
                  <legend className={`${label} mb-2`}>I’m a</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {ROLES.map((r) => (
                      <label
                        key={r.id}
                        className={`relative flex cursor-pointer flex-col gap-0.5 rounded-[var(--radius-ctl)] border px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
                          role === r.id ? "border-ink bg-card" : "border-line hover:border-ink/40"
                        }`}
                      >
                        <input type="radio" name="role" className="sr-only" checked={role === r.id} onChange={() => setRole(r.id)} />
                        <span className="text-[13px] font-semibold">{r.label}</span>
                        <span className="text-[12px] leading-snug text-mute">{r.text}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </motion.div>
            )}
            {create && role !== "student" && (
              <motion.div key="code" {...reveal} className="overflow-hidden">
                <div className="flex flex-col gap-1.5 pb-0.5">
                  <label htmlFor={`${id}-code`} className={label}>
                    {role === "mentor" ? "Mentor invite code" : "Advisor invite code"}
                  </label>
                  <input
                    id={`${id}-code`}
                    className="field"
                    required
                    autoComplete="off"
                    aria-describedby={`${id}-code-hint`}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                  <span id={`${id}-code-hint`} className="text-xs text-mute">
                    {role === "mentor" ? "The CLE gives this code to its mentors." : "The CLE gives this code to AUI advisors."}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <motion.p
              key={error.n}
              role="alert"
              initial={{ x: 0 }}
              animate={{ x: [0, -6, 6, -4, 4, 0] }}
              transition={{ duration: 0.4 }}
              className="rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {error.text}
            </motion.p>
          )}

          <Button
            type="submit"
            size="lg"
            className="mt-1 w-full"
            isLoading={busy}
            text={busy ? "One moment…" : create ? "Create account" : "Sign in"}
          />
        </form>
      </div>
    </MotionConfig>
  );
}
