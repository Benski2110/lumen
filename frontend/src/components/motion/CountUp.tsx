"use client";

import { gsap } from "gsap";
import { useEffect, useRef } from "react";

import { prefersReducedMotion } from "@/lib/motion";

// Counts from the previous value to `to` whenever it changes (0 on first render).
export default function CountUp({ to, duration = 1.2, className }: { to: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      shown.current = to;
      el.textContent = String(to);
      return;
    }
    const state = { v: shown.current };
    const tween = gsap.to(state, {
      v: to,
      duration,
      ease: "power3.out",
      onUpdate: () => {
        shown.current = state.v;
        el.textContent = String(Math.round(state.v));
      },
    });
    return () => {
      tween.kill();
    };
  }, [to, duration]);

  return (
    <span ref={ref} className={`tabular-nums ${className ?? ""}`}>
      {0}
    </span>
  );
}
