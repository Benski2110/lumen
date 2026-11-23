"use client";

import dynamic from "next/dynamic";

// The conversation reads this browser's plan when signed out, so it renders client-only.
const AdvisorChat = dynamic(() => import("./AdvisorChat"), {
  ssr: false,
  loading: () => <p className="px-8 py-12 text-sm text-mute">Loading the advisor…</p>,
});

// `app`: the stand-alone Ask Lumen app (/ask) has its own slim header and no links into the planner.
export default function AdvisorPage({ app = false }: { app?: boolean }) {
  return <AdvisorChat app={app} />;
}
