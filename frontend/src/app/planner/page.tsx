import type { Metadata } from "next";
import PlannerApp from "@/components/planner/PlannerApp";

export const metadata: Metadata = { title: "Degree Planner · Lumen" };

export default function PlannerPage() {
  return <PlannerApp />;
}
