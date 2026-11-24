import type { Metadata } from "next";

import SignInPage from "@/components/auth/SignInPage";

export const metadata: Metadata = { title: "Sign in · Ask Lumen" };

// The sign-in page of the Ask Lumen app: the same form, under /ask so the site's top bar (Planner,
// Ask Lumen) stays hidden, and signing in lands on /ask.
export default function AskLogin() {
  return <SignInPage app />;
}
