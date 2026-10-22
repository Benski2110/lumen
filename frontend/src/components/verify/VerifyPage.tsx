"use client";

import dynamic from "next/dynamic";

// Reads ?code= from the address on the client only.
const VerifyForm = dynamic(() => import("./VerifyForm"), { ssr: false });

export default function VerifyPage() {
  return <VerifyForm code={new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("code") ?? undefined} />;
}
