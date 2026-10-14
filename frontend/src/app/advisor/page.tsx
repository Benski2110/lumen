import type { Metadata } from "next";
import AdvisorPage from "@/components/advisor/AdvisorPage";
import RequireAuth from "@/components/auth/RequireAuth";

export const metadata: Metadata = { title: "Ask Lumen · Lumen" };

export default function Advisor() {
  return (
    <RequireAuth>
      <AdvisorPage />
    </RequireAuth>
  );
}
