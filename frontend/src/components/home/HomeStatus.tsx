"use client";

import dynamic from "next/dynamic";

import { PANEL } from "./HomeHero";
import SemesterSample from "./SemesterSample";

// Reads the saved plan from localStorage, so it renders on the client only.
const Live = dynamic(() => import("./HomeStatusLive"), { ssr: false });

export default function HomeStatus() {
  return (
    <aside className={PANEL}>
      <div className="flex flex-1 justify-center">
        <SemesterSample />
      </div>
      <div className="border-t border-on-panel/15 pt-5">
        <Live />
      </div>
    </aside>
  );
}
