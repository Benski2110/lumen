import type { Metadata } from "next";
import RequireAuth from "@/components/auth/RequireAuth";
import Setup from "@/components/setup/Setup";

export const metadata: Metadata = { title: "Set up · Lumen" };

export default function SetupPage() {
  return (
    <RequireAuth>
      <Setup />
    </RequireAuth>
  );
}
