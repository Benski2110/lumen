"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";

// Pages a signed-in person may open before finishing the setup page: the page itself, and the
// public form check.
const OPEN = ["/setup", "/verify"];

// A new student or mentor goes to the setup page from anywhere else until it is done.
export default function SetupGate() {
  const { user } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const blocked = user?.setup_done === false && !OPEN.some((p) => path.startsWith(p));

  // On every page change, not only when `blocked` changes: right after signing up the sign-in page
  // sends the person on to where they were going, after this has already sent them here.
  useEffect(() => {
    if (blocked) router.replace("/setup");
  }, [blocked, path, router]);

  return null;
}
