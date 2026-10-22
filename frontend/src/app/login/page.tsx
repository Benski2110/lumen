import type { Metadata } from "next";

import SignInPage from "@/components/auth/SignInPage";

export const metadata: Metadata = { title: "Sign in · Lumen" };

export default function LoginPage() {
  return <SignInPage />;
}
