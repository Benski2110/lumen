"use client";

// "A degree, assembled": a pinned, scroll-scrubbed section where a real Computer Systems
// plan builds itself semester by semester. Courses drop into place, prerequisite lines
// draw from each course to the ones it unlocks, credits count up to 134, and a
// graduation stamp lands at the end. Scrolling back takes it apart again.
//
// Desktop: pinned GSAP timeline (ScrollTrigger + DrawSVG, smoothed by Lenis). The scrub
// lags the scroll by 1.6 s and semesters overlap, so it glides rather than steps.
// Phones: no pinning; each semester reveals as it scrolls into view.
// Reduced motion: the finished plan, static (the markup's default state).

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState } from "react";

import { isPlaceholder } from "@/lib/plan";
import { PATH_EDGES, PATH_SEMESTERS } from "./pathData";

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, useGSAP);

const PHONE_CHIPS = 3;
const TOTAL = PATH_SEMESTERS.flatMap((s) => s.courses).reduce((n, c) => n + c[2], 0);

const CHAPTERS = [
  {
    at: 0,
    title: "Foundations",
    text: "Programming, calculus and discrete maths: the first semester opens every door that follows.",
  },
  {
    at: 2,
    title: "Prerequisites unlock",
    text: "Each course passed opens the next. Programming leads to Data Structures, then to Algorithms and Operating Systems.",
  },
  {
    at: 4,
    title: "Specialize",
    text: "Computer Systems joins the core: networks, cloud, embedded systems, distributed programming.",
  },
  {
    at: 7,
    title: "Capstone",
    text: "An internship and Capstone Design complete the degree, every rule checked along the way.",
  },
];

// Line from the right edge of one course to the left edge of the course it unlocks.
function curve(a: DOMRect, b: DOMRect, origin: DOMRect): string {
  const x1 = a.right - origin.left;
  const y1 = a.top + a.height / 2 - origin.top;
  const x2 = b.left - origin.left;
  const y2 = b.top + b.height / 2 - origin.top;
  const dx = Math.max(24, (x2 - x1) * 0.5);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

export default function PathScroll() {
  const root = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);

  // Rebuild the timeline after a resize, since the lines depend on layout.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => setWidth(window.innerWidth), 200);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const q = gsap.utils.selector(el);
      const mm = gsap.matchMedia();

      const grid = q("[data-grid]")[0] as HTMLElement;
      const chip = (code: string) => q(`[data-code="${code}"]`)[0] as HTMLElement;
      // Lay the prerequisite lines over the grid; measured before anything is moved.
      const drawLines = () => {
        const svg = el.querySelector<SVGSVGElement>("[data-lines]")!;
        const origin = grid.getBoundingClientRect();
        svg.setAttribute("viewBox", `0 0 ${origin.width} ${origin.height}`);
        q<SVGPathElement>("[data-edge]").forEach((p) => {
          const [from, to] = p.dataset.edge!.split(">");
          p.setAttribute("d", curve(chip(from).getBoundingClientRect(), chip(to).getBoundingClientRect(), origin));
        });
      };

      // Reduced motion on desktop: the finished plan with its lines, no animation.
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: reduce)", drawLines);

      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        drawLines();

        const counter = q("[data-counter]")[0] as HTMLElement;
        const bar = q("[data-bar]")[0];
        const chapters = q("[data-chapter]");
        const stamp = q("[data-stamp]")[0];

        gsap.set(q("[data-chip]"), { opacity: 0, y: 22 });
        gsap.set(q("[data-sem-head]"), { opacity: 0.3 });
        gsap.set(q("[data-edge]"), { drawSVG: "0%" });
        gsap.set(chapters, { opacity: 0, y: 24 });
        gsap.set(chapters[0], { opacity: 1, y: 0 });
        gsap.set(bar, { scaleX: 0, transformOrigin: "0% 50%" });
        gsap.set(stamp, { opacity: 0, scale: 1.8, rotate: -10 });
        counter.textContent = "0";

        const credits = { v: 0 };
        const tl = gsap.timeline({
          defaults: { ease: "power2.out" },
          scrollTrigger: {
            trigger: el,
            start: "top 20px", // pinned as a panel, with page showing above it
            end: () => `+=${window.innerHeight * 6}`,
            scrub: 1.6,
            pin: true,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });

        let earned = 0;
        PATH_SEMESTERS.forEach((sem, i) => {
          const at = `s${i}`;
          // Each semester starts before the previous one has fully settled, so it flows.
          tl.addLabel(at, i === 0 ? 0 : ">-0.35");
          tl.to(q(`[data-sem-head="${i}"]`), { opacity: 1, duration: 0.3 }, at);
          tl.to(q(`[data-sem="${i}"] [data-chip]`), { opacity: 1, y: 0, duration: 0.7, stagger: 0.08 }, at);

          // Lines into this semester draw once its courses have landed.
          const codes = new Set(sem.courses.map((c) => c[0]));
          const incoming = q<SVGPathElement>("[data-edge]").filter((p) => codes.has(p.dataset.edge!.split(">")[1]));
          if (incoming.length) {
            tl.to(incoming, { drawSVG: "100%", duration: 0.8, stagger: 0.06, ease: "power1.inOut" }, `${at}+=0.3`);
            const unlocked = [...new Set(incoming.map((p) => p.dataset.edge!.split(">")[1]))];
            tl.to(unlocked.map((c) => chip(c).querySelector("[data-lit]")), { opacity: 1, duration: 0.4, ease: "none" }, `${at}+=0.7`);
          }

          earned += sem.courses.reduce((n, c) => n + c[2], 0);
          tl.to(
            credits,
            {
              v: earned,
              duration: 0.6,
              ease: "none",
              onUpdate: () => {
                counter.textContent = String(Math.round(credits.v));
              },
            },
            at,
          );
          tl.to(bar, { scaleX: earned / TOTAL, duration: 0.6, ease: "none" }, at);

          const chapter = CHAPTERS.findIndex((c) => c.at === i);
          if (chapter > 0) {
            // The old chapter is fully gone before the new one appears, so they never overlap.
            tl.to(chapters[chapter - 1], { opacity: 0, y: -24, duration: 0.2, ease: "power1.in" }, at);
            tl.to(chapters[chapter], { opacity: 1, y: 0, duration: 0.35 }, `${at}+=0.25`);
          }
        });

        tl.to(grid, { opacity: 0.4, duration: 0.4 }, ">+0.1");
        tl.to(stamp, { opacity: 1, scale: 1, rotate: 0, duration: 0.6, ease: "back.out(2.2)" }, "<+0.1");
        tl.to({}, { duration: 0.5 }); // hold the finished degree before unpinning
      });

      mm.add("(max-width: 1023px) and (prefers-reduced-motion: no-preference)", () => {
        q<HTMLElement>("[data-sem]").forEach((sem) => {
          const chips = sem.querySelectorAll("[data-chip]");
          gsap.set(chips, { opacity: 0, y: 20 });
          gsap.to(chips, {
            opacity: 1,
            y: 0,
            duration: 0.6,
            stagger: 0.06,
            ease: "power3.out",
            scrollTrigger: { trigger: sem, start: "top 85%", once: true },
          });
        });
      });

      return () => mm.revert();
    },
    { scope: root, dependencies: [width], revertOnUpdate: true },
  );

  return (
    <section
      ref={root}
      aria-label="How a degree comes together"
      className="relative overflow-hidden rounded-[28px] bg-panel text-on-panel lg:h-[calc(100vh-40px)]"
    >
      <div className="relative mx-auto flex h-full max-w-[1500px] flex-col px-5 py-14 md:px-10 lg:pb-10 lg:pt-14">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="lg:max-w-xl">
            <p className="text-[13px] font-medium text-on-panel/70">
              A degree, assembled: Computer Systems, 2023-2025 catalog
            </p>
            {/* Chapters swap as the plan grows; on phones they read as one list. */}
            <div className="relative mt-4 grid lg:min-h-[8.5rem]">
              {CHAPTERS.map((c, i) => (
                <div key={c.title} data-chapter className="lg:col-start-1 lg:row-start-1 max-lg:mb-6">
                  <h2 className="font-display text-[clamp(1.8rem,3.4vw,3rem)] font-bold leading-[1.02] tracking-tight">
                    <span className="mr-3 align-top font-sans text-xs font-bold tracking-[0.14em] text-on-panel/70">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {c.title}
                  </h2>
                  <p className="mt-3 max-w-md text-sm leading-relaxed text-on-panel/75 md:text-base">{c.text}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:w-80">
            <p className="text-[13px] font-medium text-on-panel/70">Credits</p>
            <p className="font-display text-6xl font-bold tracking-tight">
              <span data-counter className="tabular-nums">
                {TOTAL}
              </span>
              <span className="ml-2 text-xl font-semibold text-on-panel/65">/ {TOTAL}</span>
            </p>
            <div className="mt-3 h-[3px] bg-on-panel/15">
              <div data-bar className="h-full bg-on-panel" />
            </div>
          </div>
        </div>

        <div className="relative mt-8 lg:mt-12">
          <div data-grid className="relative grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-4 lg:grid-cols-8 lg:gap-x-4">
            <svg data-lines aria-hidden className="pointer-events-none absolute inset-0 hidden h-full w-full text-on-panel/45 lg:block">
              {PATH_EDGES.map(([from, to]) => (
                <path
                  key={`${from}>${to}`}
                  data-edge={`${from}>${to}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.25}
                />
              ))}
            </svg>
            {PATH_SEMESTERS.map((sem, i) => (
              <div key={sem.label} data-sem={i} className="relative flex flex-col gap-2 lg:gap-2.5">
                <p data-sem-head={i} className="mb-1 text-[13px] font-medium text-on-panel/70">
                  {sem.label}
                  <span className="ml-2 text-on-panel/70">Y{Math.floor(i / 2) + 1}</span>
                </p>
                {sem.courses.map(([code, title, cr], n) => (
                  <div
                    key={code}
                    data-chip
                    data-code={code}
                    // Phones show three courses a semester; the full grid is for the desktop showpiece.
                    className={`relative z-10 border bg-panel px-2.5 py-1.5 lg:py-2.5 ${n >= PHONE_CHIPS ? "max-lg:hidden" : ""} ${
                      isPlaceholder(code) ? "border-dashed border-on-panel/25" : "border-on-panel/20"
                    }`}
                  >
                    <span data-lit aria-hidden className="pointer-events-none absolute -inset-px border border-on-panel/90 opacity-0" />
                    <div className="flex items-baseline justify-between gap-2 text-[11px] tracking-wide text-on-panel/70">
                      <span className="text-on-panel/90">{code}</span>
                      <span>{cr}</span>
                    </div>
                    <p className="truncate text-[12px] leading-snug text-on-panel/80">{title}</p>
                  </div>
                ))}
                {sem.courses.length > PHONE_CHIPS && (
                  <p className="text-[13px] text-on-panel/70 lg:hidden">+{sem.courses.length - PHONE_CHIPS} more</p>
                )}
              </div>
            ))}
          </div>

          <div
            data-stamp
            aria-hidden
            className="pointer-events-none absolute inset-0 z-20 hidden place-items-center opacity-0 lg:grid"
          >
            <div className="-rotate-6 rounded-[var(--radius-card)] border-4 border-gold bg-panel px-10 py-5 text-center shadow-[0_24px_60px_-20px_rgb(0_0_0/0.5)]">
              <p className="font-display text-[clamp(3rem,7vw,6.5rem)] font-semibold leading-none tracking-[-0.03em]">
                Graduated
              </p>
              <p className="mt-2 text-[13px] font-medium text-on-panel/80">
                {TOTAL} credits by Spring 2030, every rule checked
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
