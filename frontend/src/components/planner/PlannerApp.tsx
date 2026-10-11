"use client";

import dynamic from "next/dynamic";

// The planner reads the saved plan from localStorage on first render, so it is client-only.
const Planner = dynamic(() => import("./Planner"), {
  ssr: false,
  loading: () => <p className="p-8 text-sm text-muted">Loading planner…</p>,
});

export default function PlannerApp() {
  return <Planner />;
}
