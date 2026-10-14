import type { Metadata } from "next";
import AdvisorPage from "@/components/advisor/AdvisorPage";

export const metadata: Metadata = { title: "Advisor · Lumen" };

export default function Advisor() {
  return <AdvisorPage />;
}
