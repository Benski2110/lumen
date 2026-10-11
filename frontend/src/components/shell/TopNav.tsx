"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Advisor and Profile join the nav once the recommendations and users services exist.
const TABS = [
  { href: "/", label: "Home" },
  { href: "/planner", label: "Degree Planner" },
];

export default function TopNav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-5 py-3 md:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Lumen home">
          <span
            aria-hidden
            className="grid size-[30px] place-items-center border-[1.5px] border-ink font-display text-sm font-extrabold"
          >
            L
          </span>
          <span className="font-display text-lg font-extrabold uppercase tracking-tight">Lumen</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1 md:ml-0 md:flex-1 md:justify-center" aria-label="Primary">
          {TABS.map((t) => {
            const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap px-3 py-2 text-[11px] font-bold uppercase tracking-[0.08em] transition-colors ${
                  active ? "text-ink underline decoration-2 underline-offset-8" : "text-mute hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
        <span className="hidden text-[11px] font-bold uppercase tracking-[0.1em] text-mute sm:inline">
          Advisory only
        </span>
      </div>
    </header>
  );
}
