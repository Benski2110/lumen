"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";
import { loginHref } from "@/lib/redirect";

// The tools (planner, Advisor, mentor dashboard) need an account; Home stays public.
// A signed-out visitor goes to the sign-in page, which sends them back here afterwards.
// A new account sees none of them until its email is verified and, for a student or mentor, the
// setup page is done (SetupGate sends them there); the planner would otherwise open first and save a
// plan of its own.
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, signedOut, user } = useAuth();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    // The Ask Lumen app has its own sign-in page (no site top bar), which leads back to /ask.
    if (status === "anonymous")
      router.replace(path.startsWith("/ask") ? "/ask/login" : signedOut ? "/login" : loginHref(path + window.location.search));
  }, [status, signedOut, router, path]);

  const pending =
    user?.email_verified === false ? path !== "/confirm-email" : user?.setup_done === false && path !== "/setup";
  if (status !== "signed-in" || pending) return <p className="px-8 py-12 text-sm text-mute">Loading…</p>;
  return children;
}
