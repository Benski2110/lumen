import type { Metadata } from "next";
import VerifyPage from "@/components/verify/VerifyPage";

export const metadata: Metadata = { title: "Verify a form · Lumen" };

// Public: the registrar checks a pre-registration form without an account (A63). The QR code on a
// form opens /verify?code=<code>, read in the browser (a dynamic route would need the top bar's
// usePathname inside Suspense).
export default function Page() {
  return <VerifyPage />;
}
