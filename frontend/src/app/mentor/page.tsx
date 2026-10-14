import type { Metadata } from "next";
import RequireAuth from "@/components/auth/RequireAuth";
import MentorDashboard from "@/components/mentor/MentorDashboard";

export const metadata: Metadata = { title: "Mentor dashboard · Lumen" };

export default function MentorPage() {
  return (
    <RequireAuth>
      <MentorDashboard />
    </RequireAuth>
  );
}
