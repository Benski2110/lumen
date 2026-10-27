"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ReactLenis, useLenis } from "lenis/react";
import { useState } from "react";

import { prefersReducedMotion } from "@/lib/motion";

gsap.registerPlugin(ScrollTrigger);

// Keeps GSAP ScrollTrigger in step with Lenis' smoothed scroll position.
function SyncScrollTrigger() {
  useLenis(ScrollTrigger.update);
  return null;
}

// Lenis smooth scrolling for the whole site. Off when the system asks for reduced
// motion. Nested scroll areas (e.g. the Still needed list) opt out with
// `data-lenis-prevent`.
export default function SmoothScroll({ children }: { children: React.ReactNode }) {
  const [enabled] = useState(() => !prefersReducedMotion());
  if (!enabled) return <>{children}</>;
  return (
    // A dropdown menu is a scrollable popup of its own: the wheel scrolls its list, not the page.
    <ReactLenis root options={{ lerp: 0.09, anchors: true, prevent: (node) => !!node.closest?.("select") }}>
      <SyncScrollTrigger />
      {children}
    </ReactLenis>
  );
}
