import type { Metadata } from "next";
import RequireAuth from "@/components/auth/RequireAuth";
import VerifyEmail from "@/components/auth/VerifyEmail";

export const metadata: Metadata = { title: "Verify your email · Lumen" };

export default function ConfirmEmailPage() {
  return (
    <RequireAuth>
      <VerifyEmail />
    </RequireAuth>
  );
}
