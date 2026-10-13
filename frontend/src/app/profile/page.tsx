import type { Metadata } from "next";
import Profile from "@/components/auth/Profile";

export const metadata: Metadata = { title: "Profile · Lumen" };

export default function ProfilePage() {
  return <Profile />;
}
