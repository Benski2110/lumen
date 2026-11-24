"use client";

// The signed-in person's initials in the top bar; it opens a small card with their name,
// Profile and Sign out.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";

export const ROLE_LABEL = { student: "Student", mentor: "Peer mentor", advisor: "AUI advisor" } as const;

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase() || "?";
}

export default function AccountMenu() {
  const { status, user, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Close on a click outside and on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (status !== "signed-in" || !user) return null;
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={`Account: ${user.name}`}
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen(!open)}
        className="account-button grid size-9 place-items-center rounded-full border border-panel bg-panel text-[12px] font-semibold text-on-panel hover:border-ink hover:bg-ink"
      >
        {initials(user.name)}
      </button>
      {/* Always mounted, so it can animate out; `inert` keeps the closed card out of reach. */}
      <div
        id="account-menu"
        data-open={open || undefined}
        inert={!open}
        className="account-card card absolute right-0 top-[calc(100%+10px)] w-64 overflow-hidden p-0 shadow-[var(--shadow-card)]"
      >
        <div className="border-b border-line px-4 py-3" style={{ "--row": 0 } as React.CSSProperties}>
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-[13px] text-mute">{user.email}</p>
          <p className="mt-1 text-[12px] text-mute">{ROLE_LABEL[user.role]}</p>
        </div>
        <Link
          href="/profile"
          className="block px-4 py-2.5 text-sm hover:bg-tint"
          style={{ "--row": 1 } as React.CSSProperties}
          onClick={() => setOpen(false)}
        >
          Profile
        </Link>
        <button
          type="button"
          className="block w-full border-t border-line px-4 py-2.5 text-left text-sm font-medium hover:bg-tint"
          style={{ "--row": 2 } as React.CSSProperties}
          onClick={() => {
            setOpen(false);
            logout();
            router.replace(path.startsWith("/ask") ? "/ask/login" : "/login"); // the Ask Lumen app has its own
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
