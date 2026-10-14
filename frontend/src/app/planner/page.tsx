import type { Metadata } from "next";
import RequireAuth from "@/components/auth/RequireAuth";
import PlannerApp from "@/components/planner/PlannerApp";

export const metadata: Metadata = { title: "Degree Planner · Lumen" };

export default function PlannerPage() {
  return (
    <RequireAuth>
      <PlannerApp />
    </RequireAuth>
  );
}
