"use client";

// Home is the student landing page, except for a signed-in advisor, who gets their own (A61).

import dynamic from "next/dynamic";

import { useAuth } from "@/lib/auth";

const AdvisorHome = dynamic(() => import("@/components/advising/AdvisorHome"), { ssr: false });

export default function HomeForRole({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return user?.role === "advisor" ? <AdvisorHome /> : children;
}
