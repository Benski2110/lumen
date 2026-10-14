"use client";

import dynamic from "next/dynamic";

import SemesterSample from "./SemesterSample";

// Reads the saved plan from localStorage, so it renders on the client only.
const Live = dynamic(() => import("./HomeStatusLive"), { ssr: false });

export default function HomeStatus() {
  return (
    <aside className="mx-3 mb-3 flex flex-col justify-between gap-6 rounded-[28px] bg-panel px-5 py-8 text-on-panel md:mx-5 md:mb-5 md:px-10 md:py-8 lg:mb-5 lg:ml-0 lg:mt-0">
      <div className="flex flex-1 justify-center">
        <SemesterSample />
      </div>
      <div className="border-t border-on-panel/15 pt-5">
        <Live />
      </div>
    </aside>
  );
}
