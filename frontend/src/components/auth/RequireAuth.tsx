"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";
import { loginHref } from "@/lib/redirect";

// The tools (planner, Advisor, mentor dashboard) need an account; Home stays public.
// A signed-out visitor goes to the sign-in page, which sends them back here afterwards.
// A new student or mentor sees none of them until the setup page is done (SetupGate sends them
// there); the planner would otherwise open first and save a plan of its own.
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, signedOut, user } = useAuth();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (status === "anonymous") router.replace(signedOut ? "/login" : loginHref(path + window.location.search));
  }, [status, signedOut, router, path]);

  if (status !== "signed-in" || (user?.setup_done === false && path !== "/setup")) return <p className="px-8 py-12 text-sm text-mute">Loading…</p>;
  return children;
}
