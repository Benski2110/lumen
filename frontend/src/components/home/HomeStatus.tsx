"use client";

import dynamic from "next/dynamic";

// Reads the saved plan from localStorage, so it renders on the client only.
const Live = dynamic(() => import("./HomeStatusLive"), { ssr: false });

export default function HomeStatus() {
  return (
    <aside className="relative flex flex-col justify-between overflow-hidden bg-panel px-5 py-12 text-on-panel md:px-10 md:py-16">
      <Live />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--on-panel) 1px, transparent 1px), linear-gradient(to bottom, var(--on-panel) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
    </aside>
  );
}
