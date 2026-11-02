"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";

// A new account goes to the email page until the emailed code is entered (when verification is on),
// then, for a student or mentor, to the setup page until it is done. Each stage leaves open only its
// own page and the public form check.
export default function SetupGate() {
  const { user } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const on = (page: string) => path.startsWith(page) || path.startsWith("/verify");
  const goto =
    user?.email_verified === false ? (on("/confirm-email") ? null : "/confirm-email")
    : user?.setup_done === false ? (on("/setup") ? null : "/setup")
    : null;

  // On every page change, not only when `goto` changes: right after signing up the sign-in page
  // sends the person on to where they were going, after this has already sent them here.
  useEffect(() => {
    if (goto) router.replace(goto);
  }, [goto, path, router]);

  return null;
}
