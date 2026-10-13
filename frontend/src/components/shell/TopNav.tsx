"use client";

// Site navigation: a slim bar plus a staggered slide-in menu. Adapted from React Bits'
// StaggeredMenu (https://reactbits.dev, MIT + Commons Clause, see
// components/reactbits/LICENSE.md): rebuilt in Lumen's monochrome style with Next links,
// hide-on-scroll, Lenis scroll lock, focus handling and reduced-motion support.

import { gsap } from "gsap";
import { useLenis } from "lenis/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";
import { prefersReducedMotion } from "@/lib/motion";
import ThemeToggle from "./ThemeToggle";

type Item = { href?: string; label: string; note?: string };

// Mentor Dashboard becomes a link once its page exists.
const BASE_ITEMS: Item[] = [
  { href: "/", label: "Home" },
  { href: "/planner", label: "Degree Planner" },
  { href: "/planner?tool=advisor", label: "AI Advisor" },
  { label: "Mentor Dashboard", note: "Soon" },
];

// Behind the black panel, two grey layers sweep in first.
const LAYERS = ["#d4d4d4", "#737373"];

// The last entry is the account: Profile when signed in, Sign in otherwise.
function useMenuItems(): Item[] {
  const { status } = useAuth();
  return [
    ...BASE_ITEMS,
    status === "signed-in" ? { href: "/profile", label: "Profile" } : { href: "/login", label: "Sign in" },
  ];
}

export default function TopNav() {
  const path = usePathname();
  const ITEMS = useMenuItems();
  const lenis = useLenis();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<HTMLDivElement[]>([]);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const current = ITEMS.find((i) => i.href && (i.href === "/" ? path === "/" : path.startsWith(i.href)));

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

  // Panel and layers start off-screen to the right.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    gsap.set([...layersRef.current, panel], { xPercent: 100 });
  }, []);

  const animate = useCallback((opening: boolean) => {
    const panel = panelRef.current;
    if (!panel) return;
    const layers = layersRef.current;
    const labels = panel.querySelectorAll<HTMLElement>("[data-label]");
    const extras = panel.querySelectorAll<HTMLElement>("[data-fade]");
    tlRef.current?.kill();

    if (prefersReducedMotion()) {
      gsap.set([...layers, panel], { xPercent: opening ? 0 : 100 });
      gsap.set(labels, { yPercent: 0, rotate: 0 });
      gsap.set(extras, { opacity: 1 });
      return;
    }

    const tl = gsap.timeline();
    if (opening) {
      gsap.set(labels, { yPercent: 140, rotate: 8 });
      gsap.set(extras, { opacity: 0 });
      layers.forEach((el, i) =>
        tl.fromTo(el, { xPercent: 100 }, { xPercent: 0, duration: 0.5, ease: "power4.out" }, i * 0.07),
      );
      const at = layers.length * 0.07 + 0.01;
      tl.fromTo(panel, { xPercent: 100 }, { xPercent: 0, duration: 0.65, ease: "power4.out" }, at);
      tl.to(labels, { yPercent: 0, rotate: 0, duration: 1, ease: "power4.out", stagger: 0.09 }, at + 0.1);
      tl.to(extras, { opacity: 1, duration: 0.5, ease: "power2.out", stagger: 0.06 }, at + 0.3);
    } else {
      tl.to([panel, ...layers], { xPercent: 100, duration: 0.32, ease: "power3.in" });
    }
    tlRef.current = tl;
  }, []);

  const setMenu = useCallback(
    (next: boolean) => {
      setOpen(next);
      animate(next);
      if (next) {
        lenis?.stop();
        // Focus the first link once the panel is on its way in.
        setTimeout(() => firstLinkRef.current?.focus({ preventScroll: true }), 120);
      } else {
        lenis?.start();
      }
    },
    [animate, lenis],
  );

  // Close on navigation and on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setMenu]);

  const pathRef = useRef(path);
  useEffect(() => {
    if (pathRef.current !== path && open) setMenu(false);
    pathRef.current = path;
  }, [path, open, setMenu]);

  return (
    <>
      <header
        className={`sticky top-0 z-[65] border-b transition-[transform,background-color,border-color] duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
          hidden && !open ? "-translate-y-full" : "translate-y-0"
        } ${open ? "border-transparent bg-transparent" : "border-line bg-paper/95 backdrop-blur-md"}`}
      >
        <div className="mx-auto flex max-w-[1500px] items-center gap-4 px-5 py-3.5 md:px-8">
          {/* On phones the open panel is full width, so the wordmark takes the panel's text colour. */}
          <Link
            href="/"
            className={`flex items-center gap-2.5 transition-colors ${open ? "max-sm:text-on-panel" : ""}`}
            aria-label="Lumen home"
          >
            <span
              aria-hidden
              className="grid size-[30px] place-items-center border-[1.5px] border-current font-display text-sm font-extrabold"
            >
              L
            </span>
            <span className="font-display text-lg font-extrabold uppercase tracking-tight">Lumen</span>
          </Link>
          <span className={`eyebrow mx-auto hidden transition-opacity md:block ${open ? "opacity-0" : ""}`}>
            {current?.label}
          </span>
          <ThemeToggle
            className={`ml-auto transition-opacity md:ml-0 ${open ? "pointer-events-none opacity-0" : ""}`}
          />
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setMenu(!open)}
            className={`flex items-center gap-2.5 text-[12px] font-bold uppercase tracking-[0.12em] transition-colors duration-300 ${
              open ? "text-on-panel" : "text-ink"
            }`}
          >
            {/* "Menu" rolls up to "Close". */}
            <span aria-hidden className="relative block h-[1em] overflow-hidden leading-none">
              <span
                className={`flex flex-col transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
                  open ? "-translate-y-1/2" : ""
                }`}
              >
                <span className="block h-[1em] leading-none">Menu</span>
                <span className="block h-[1em] leading-none">Close</span>
              </span>
            </span>
            {/* + turns into ×. */}
            <span aria-hidden className="relative block size-3.5">
              <span
                className={`absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 bg-current transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
                  open ? "rotate-45" : ""
                }`}
              />
              <span
                className={`absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 bg-current transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
                  open ? "-rotate-45" : "rotate-90"
                }`}
              />
            </span>
          </button>
        </div>
      </header>

      {/* Dimmed page behind the open menu; clicking it closes the menu. */}
      <div
        aria-hidden
        onClick={() => setMenu(false)}
        className={`fixed inset-0 z-[55] bg-black/45 transition-opacity duration-500 ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <div className="pointer-events-none fixed inset-y-0 right-0 z-[60] w-full sm:w-[clamp(340px,44vw,620px)]">
        {LAYERS.map((color, i) => (
          <div
            key={color}
            ref={(el) => {
              if (el) layersRef.current[i] = el;
            }}
            aria-hidden
            className="absolute inset-0"
            style={{ background: color }}
          />
        ))}
        <nav
          id="site-menu"
          ref={panelRef}
          aria-label="Site"
          aria-hidden={!open}
          inert={!open}
          data-lenis-prevent
          className="pointer-events-auto absolute inset-0 flex flex-col overflow-y-auto bg-panel px-8 pb-10 pt-28 text-on-panel md:px-12"
        >
          <ol className="flex flex-col gap-5">
            {ITEMS.map((item, i) => {
              const active = item === current;
              const label = (
                <span data-label className="inline-block origin-bottom-left will-change-transform">
                  {item.label}
                </span>
              );
              const number = (
                <span data-fade className="mr-4 align-top font-sans text-xs font-bold tracking-[0.14em] text-on-panel/45">
                  {String(i + 1).padStart(2, "0")}
                </span>
              );
              const big =
                "font-display text-[clamp(1.5rem,2.9vw,2.6rem)] font-extrabold uppercase leading-[0.95] tracking-[-0.03em]";
              return (
                <li key={item.label} className="overflow-hidden">
                  {item.href ? (
                    <Link
                      ref={i === 0 ? firstLinkRef : undefined}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMenu(false)}
                      className={`group inline-flex items-start ${big} transition-colors ${
                        active ? "text-on-panel" : "text-on-panel/70 hover:text-on-panel"
                      }`}
                    >
                      {number}
                      {label}
                      {active && <span data-fade className="ml-3 mt-2 size-2.5 shrink-0 rounded-full bg-on-panel" />}
                    </Link>
                  ) : (
                    <span className={`inline-flex items-start ${big} cursor-default text-on-panel/25`}>
                      {number}
                      <span className="flex flex-col">
                        {label}
                        <span data-fade className="mt-2 font-sans text-[11px] font-bold tracking-[0.14em] text-on-panel/45">
                          {item.note}
                        </span>
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <div data-fade className="mt-auto border-t border-on-panel/15 pt-6 text-sm text-on-panel/55">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-on-panel/40">AUI · SSE · Capstone 2026</p>
            <p className="mt-3 max-w-sm leading-relaxed">
              Lumen is advisory: confirm every plan with an official AUI advisor.
            </p>
          </div>
        </nav>
      </div>
    </>
  );
}
