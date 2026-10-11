"use client";

import dynamic from "next/dynamic";

// The planner reads the saved plan from localStorage on first render, so it is client-only.
const Planner = dynamic(() => import("./Planner"), {
  ssr: false,
  loading: () => <p className="px-8 py-12 text-sm text-mute">Loading planner…</p>,
});

export default function PlannerApp() {
  return <Planner />;
}
