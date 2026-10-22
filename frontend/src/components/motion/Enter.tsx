"use client";

// Page entrances with Motion (Framer Motion), shared by every page so they feel like one family:
// the same ease and pace, a different move per page (up, from a side, a small scale, a plain
// fade). They play once: after the intro splash has ended (it covers the page while it plays),
// or the first time a piece scrolls into view (`inView`). Reduced motion keeps only the fades.
// `as` animates the element itself, so grids and sticky panels keep their own classes.

import { motion, MotionConfig, useAnimate, useReducedMotion, type DOMKeyframesDefinition, type Target } from "motion/react";
import { useEffect, useLayoutEffect, useState } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;
const STEP = 0.09; // seconds between neighbouring pieces

export type From = "up" | "down" | "left" | "right" | "scale" | "fade";

const START: Record<From, Target> = {
  up: { opacity: 0, y: 16 },
  down: { opacity: 0, y: -12 },
  left: { opacity: 0, x: -20 },
  right: { opacity: 0, x: 24 },
  scale: { opacity: 0, scale: 0.97, y: 8 },
  fade: { opacity: 0 },
};
const END: Record<From, Target> = {
  up: { opacity: 1, y: 0 },
  down: { opacity: 1, y: 0 },
  left: { opacity: 1, x: 0 },
  right: { opacity: 1, x: 0 },
  scale: { opacity: 1, scale: 1, y: 0 },
  fade: { opacity: 1 },
};

const TAGS = {
  div: motion.div,
  section: motion.section,
  aside: motion.aside,
  header: motion.header,
  li: motion.li,
  ul: motion.ul,
  p: motion.p,
  h1: motion.h1,
  h2: motion.h2,
  dl: motion.dl,
};

// True once <html data-intro="play"> is gone (the splash ended, or never played).
export function useIntroDone() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const check = () => setDone(!html.hasAttribute("data-intro"));
    check();
    const observer = new MutationObserver(check);
    observer.observe(html, { attributes: true, attributeFilter: ["data-intro"] });
    return () => observer.disconnect();
  }, []);
  return done;
}

type EnterProps = {
  from?: From;
  step?: number; // position in the sequence: waits step x STEP seconds
  inView?: boolean; // play when scrolled into view instead of on load
  duration?: number;
  as?: keyof typeof TAGS;
  className?: string;
  children?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "children" | "className" | "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd">;

// One piece of a page, moving in `from` a direction after the pieces before it.
export function Enter({ from = "up", step = 0, inView = false, duration = 0.7, as = "div", className, children, ...rest }: EnterProps) {
  const ready = useIntroDone();
  const Tag = TAGS[as];
  const transition = { duration, ease: EASE, delay: (inView ? 0 : 0.05) + step * STEP };
  const play = inView
    ? { whileInView: END[from], viewport: { once: true, margin: "0px 0px -10% 0px" } }
    : { animate: ready ? END[from] : undefined };
  return (
    <MotionConfig reducedMotion="user">
      <Tag className={className} initial={START[from]} transition={transition} {...play} {...(rest as object)}>
        {children}
      </Tag>
    </MotionConfig>
  );
}

// A heading or line, word by word out of a soft blur, after `step` pieces.
export function Words({ text, step = 0, as = "p", className }: { text: string; step?: number; as?: "p" | "h1" | "h2"; className?: string }) {
  const ready = useIntroDone();
  const Tag = as;
  const words = text.split(" ");
  return (
    <MotionConfig reducedMotion="user">
      <Tag className={className}>
        <span className="sr-only">{text}</span>
        {words.map((w, i) => (
          <motion.span
            key={i}
            aria-hidden
            className="inline-block"
            initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
            animate={ready ? { opacity: 1, y: 0, filter: "blur(0px)" } : undefined}
            transition={{ duration: 0.6, ease: EASE, delay: 0.05 + step * STEP + i * 0.035 }}
          >
            {w}
            {i < words.length - 1 ? " " : ""}
          </motion.span>
        ))}
      </Tag>
    </MotionConfig>
  );
}

// The keyframes that bring an element in `from` a direction (Stagger animates DOM nodes).
function keyframes(from: From, reduce: boolean | null): DOMKeyframesDefinition {
  const start = START[from] as Record<string, number>;
  const end = END[from] as Record<string, number>;
  const out: Record<string, number[]> = {};
  for (const k of Object.keys(start)) if (!reduce || k === "opacity") out[k] = [start[k], end[k]];
  return out as DOMKeyframesDefinition;
}

// A container whose children come in one after another (cards, rows), whatever component draws
// them. Children that appear later (after their data loads, or a new row) come in on their own.
export function Stagger({
  from = "up",
  step = 0,
  gap = 0.07,
  max = 8,
  as = "div",
  className,
  children,
  ...rest
}: {
  from?: From;
  step?: number;
  gap?: number; // seconds between children
  max?: number; // children past this many come in together with the last one
  as?: "div" | "ul" | "ol" | "dl";
} & React.HTMLAttributes<HTMLElement>) {
  const [scope, animate] = useAnimate<HTMLElement>();
  const ready = useIntroDone();
  const reduce = useReducedMotion();

  // Hidden before the first paint (children only: the container's own border and background
  // stay), then brought in once the intro is out of the way.
  useLayoutEffect(() => {
    const kids = Array.from(scope.current?.children ?? []) as HTMLElement[];
    for (const k of kids) k.style.opacity = "0";
  }, [scope]);

  useEffect(() => {
    const root = scope.current;
    if (!ready || !root) return;
    const kids = Array.from(root.children) as HTMLElement[];
    const delay = (i: number) => 0.05 + step * STEP + Math.min(i, max) * gap;
    if (kids.length) animate(kids, keyframes(from, reduce), { duration: 0.6, ease: EASE, delay });
    // Later children: in on their own as they are added.
    const observer = new MutationObserver((records) => {
      for (const r of records)
        for (const n of Array.from(r.addedNodes))
          if (n instanceof HTMLElement) animate(n, keyframes(from, reduce), { duration: 0.5, ease: EASE });
    });
    observer.observe(root, { childList: true });
    return () => observer.disconnect();
  }, [ready, scope, animate, from, reduce, step, gap, max]);

  const Tag = as;
  return (
    <Tag ref={scope as unknown as React.Ref<never>} className={className} {...rest}>
      {children}
    </Tag>
  );
}
