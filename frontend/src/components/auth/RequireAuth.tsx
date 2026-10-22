"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";
import { loginHref } from "@/lib/redirect";

// The tools (planner, Advisor, mentor dashboard) need an account; Home stays public.
// A signed-out visitor goes to the sign-in page, which sends them back here afterwards.
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, signedOut } = useAuth();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (status === "anonymous") router.replace(signedOut ? "/login" : loginHref(path + window.location.search));
  }, [status, signedOut, router, path]);

  if (status !== "signed-in") return <p className="px-8 py-12 text-sm text-mute">Loading…</p>;
  return children;
}
