import type { Metadata } from "next";
import MentorDashboard from "@/components/mentor/MentorDashboard";

export const metadata: Metadata = { title: "Mentor dashboard · Lumen" };

export default function MentorPage() {
  return <MentorDashboard />;
}
