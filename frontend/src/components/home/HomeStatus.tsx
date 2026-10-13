"use client";

import dynamic from "next/dynamic";

// Reads the saved plan from localStorage, so it renders on the client only.
const Live = dynamic(() => import("./HomeStatusLive"), { ssr: false });

export default function HomeStatus() {
  return (
    <aside className="relative flex flex-col justify-between overflow-hidden bg-panel px-5 py-12 text-on-panel md:px-10 md:py-16">
      <Live />
    </aside>
  );
}
