"use client";

// Where a new account lands until it types the six-digit code mailed to it (A68). Verified (or
// never asked to): on to the setup page, or Home for an advisor.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Enter, Words } from "@/components/motion/Enter";
import { EclipseButton } from "@/components/ui/EclipseButton";
import { useAuth } from "@/lib/auth";
import { resendEmailCode, verifyEmail } from "@/lib/users";

export default function VerifyEmail() {
  const { token, user, setUser, logout } = useAuth();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAgain, setSentAgain] = useState(false);
  const [wait, setWait] = useState(0); // seconds before another code can be asked for

  useEffect(() => {
    if (user && user.email_verified !== false) router.replace(user.setup_done === false ? "/setup" : "/");
  }, [user, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!user || !token) return <p className="px-8 py-12 text-sm text-mute">Loading…</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      setUser(await verifyEmail(token, code));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const again = async () => {
    setError(null);
    setSentAgain(false);
    try {
      setWait((await resendEmailCode(token)).resend_after_seconds);
      setCode("");
      setSentAgain(true);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <main className="flex flex-1 flex-col items-center px-5 py-14 md:py-20">
      <div className="w-full max-w-[420px]">
        <Enter as="p" className="eyebrow text-center">
          Verify your email
        </Enter>
        <Words
          as="h1"
          step={1}
          text="Check your inbox."
          className="mt-3 text-center font-display text-[clamp(2rem,4vw,2.6rem)] font-semibold leading-[1.1] tracking-[-0.025em]"
        />
        <Enter as="p" step={3} className="mx-auto mt-3 max-w-sm text-center text-[15px] text-mute">
          We sent a 6-digit code to <strong className="font-semibold text-ink">{user.email}</strong>. It works for 15 minutes.
        </Enter>

        <Enter from="scale" step={4} className="card mt-8 p-6 md:p-8">
          <form onSubmit={submit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink">Verification code</span>
              <input
                className="field text-center font-display text-2xl tracking-[0.4em] tabular-nums"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                placeholder="000000"
                aria-invalid={!!error}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  setError(null);
                }}
              />
            </label>
            {error && (
              <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
                {error}
              </p>
            )}
            {sentAgain && !error && (
              <p role="status" className="text-sm text-mute">
                A new code is on its way. The earlier one no longer works.
              </p>
            )}
            <EclipseButton type="submit" size="lg" disabled={code.length !== 6 || busy}>
              {busy ? "Checking…" : "Verify"}
            </EclipseButton>
          </form>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
            <EclipseButton variant="outline" size="sm" disabled={wait > 0} onClick={() => void again()}>
              {wait > 0 ? `Send a new code in ${wait} s` : "Send a new code"}
            </EclipseButton>
            <button type="button" className="text-mute underline underline-offset-4 hover:text-ink" onClick={logout}>
              Wrong address? Sign out
            </button>
          </div>
        </Enter>
      </div>
    </main>
  );
}
