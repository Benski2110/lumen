"use client";

// Site navigation: a slim floating bar (user's pick, 2026-10-14) with the wordmark (home), the links for
// the signed-in role, and the account avatar (Profile, Sign out) or a Sign in button. The slide-in menu
// was removed on 2026-11-06: every page it listed is one click away in the bar.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/Button";
import AccountMenu from "./AccountMenu";

type QuickLink = { href: string; label: string };

const STUDENT_LINKS: QuickLink[] = [
  { href: "/planner", label: "Planner" },
  { href: "/advisor", label: "Ask Lumen" },
];
const MENTOR_LINKS: QuickLink[] = [...STUDENT_LINKS, { href: "/mentor", label: "Mentor dashboard" }];
// Advisors do not plan a degree: their dashboard replaces the student tools (A61).
const ADVISOR_LINKS: QuickLink[] = [{ href: "/advising", label: "Advisor dashboard" }];

export default function TopNav() {
  const path = usePathname();
  const { status, user } = useAuth();
  const [hidden, setHidden] = useState(false);

  const links = user?.role === "advisor" ? ADVISOR_LINKS : user?.role === "mentor" ? MENTOR_LINKS : STUDENT_LINKS;

  // Hide the bar while scrolling down, bring it back on any scroll up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      setHidden(y > last && y > 80);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The stand-alone Ask Lumen app (/ask) has its own slim header.
  if (path.startsWith("/ask")) return null;

  return (
    <header
      className={`pointer-events-none sticky top-0 z-[65] pb-3 transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
        hidden ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="pointer-events-auto mx-3 mt-3 grid max-w-[1500px] grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-full border border-line/80 bg-card/85 px-2.5 py-2 shadow-[var(--shadow-card)] backdrop-blur-md md:mx-5 min-[1540px]:mx-auto">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 justify-self-start" aria-label="Lumen home">
          <span aria-hidden className="grid size-[30px] place-items-center rounded-[9px] bg-panel font-wordmark text-sm font-extrabold text-on-panel">
            L
          </span>
          <span className="hidden font-wordmark text-lg font-extrabold uppercase tracking-tight sm:inline">Lumen</span>
        </Link>
        <nav aria-label="Quick links" className="flex min-w-0 items-center justify-self-center gap-1 overflow-x-auto">
          {links.map((q) => {
            const here = path.startsWith(q.href);
            return (
              <ButtonLink
                key={q.href}
                href={q.href}
                aria-current={here ? "page" : undefined}
                variant={here ? "soft" : "ghost"}
                size="nav"
                text={q.label}
                className="shrink-0"
              />
            );
          })}
        </nav>
        <div className="flex shrink-0 items-center gap-3 justify-self-end">
          <AccountMenu />
          {status === "anonymous" && <ButtonLink href="/login" size="nav" text="Sign in" />}
        </div>
      </div>
    </header>
  );
}
