import type { Metadata } from "next";
import AdvisorDashboard from "@/components/advising/AdvisorDashboard";
import RequireAuth from "@/components/auth/RequireAuth";

export const metadata: Metadata = { title: "Advisor dashboard · Lumen" };

// Not /advisor, which is Ask Lumen (the route name predates it).
export default function AdvisingPage() {
  return (
    <RequireAuth>
      <AdvisorDashboard />
    </RequireAuth>
  );
}
