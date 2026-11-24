"use client";

// The sign-in page, centered (user's pick of three, 2026-10-22): Lumen's mark, a heading that
// follows the switch ("Welcome back." or "Create your account."), the form in one card.

import { useState } from "react";

import AuthForm, { type Mode } from "@/components/auth/AuthForm";
import { Enter, Words } from "@/components/motion/Enter";

const HEADING = "font-display text-[clamp(2rem,4vw,2.6rem)] font-semibold leading-[1.1] tracking-[-0.025em]";

// `app`: the Ask Lumen app's own sign-in (/ask/login).
export default function SignInPage({ app = false }: { app?: boolean }) {
  const [mode, setMode] = useState<Mode>("signin");

  return (
    <main className="flex flex-1 flex-col items-center px-5 py-14 md:py-20">
      <div className="w-full max-w-[420px]">
        <Enter from="scale" className="flex justify-center">
          <span aria-hidden className="grid size-14 place-items-center rounded-[16px] bg-panel font-wordmark text-2xl font-extrabold text-on-panel">
            L
          </span>
        </Enter>
        <div className="mt-6 text-center">
          {mode === "create" ? (
            <Words key="create" as="h1" text="Create your account." className={HEADING} />
          ) : (
            <Words key="signin" as="h1" step={1} text="Welcome back." className={HEADING} />
          )}
          <Enter as="p" step={3} className="mx-auto mt-2 max-w-xs text-[15px] text-mute">
            {app ? "Ask about your plan, AUI’s rules and deadlines." : "Your plan, your mentor and Ask Lumen, wherever you sign in."}
          </Enter>
        </div>
        <Enter from="up" step={4} className="mt-8">
          <AuthForm onMode={setMode} home={app ? "/ask" : "/"} />
        </Enter>
        <Enter as="p" from="fade" step={7} className="mt-6 text-center text-[12px] leading-relaxed text-mute">
          Transcripts are read in your browser and never uploaded.
        </Enter>
      </div>
    </main>
  );
}
