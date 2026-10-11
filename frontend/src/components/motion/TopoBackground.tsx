"use client";

import { useEffect, useState } from "react";

import Topography from "@/components/reactbits/Topography";
import { prefersReducedMotion } from "@/lib/motion";

// The site background: slowly drifting contour lines (React Bits Topography) behind all
// content, drawn in the theme's ink colour at low opacity. Cards and panels are opaque,
// so the lines show only in the open space around them.

function inkColor(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : "#0a0a0a";
}

export default function TopoBackground() {
  const [color, setColor] = useState<string | null>(null);
  const [still] = useState(prefersReducedMotion);

  // Follow theme changes: the toggle sets data-theme, the system setting can change too.
  useEffect(() => {
    const update = () => setColor(inkColor());
    const id = requestAnimationFrame(update);
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(id);
      mo.disconnect();
      mq.removeEventListener("change", update);
    };
  }, []);

  if (!color) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
      <Topography
        colorMode="uniform"
        lowColor={color}
        midColor={color}
        highColor={color}
        bands={7}
        thickness={0.012}
        glow={0}
        contrast={1}
        scale={1.15}
        speed={0.12}
        morphSpeed={0.03}
        morphAmount={3}
        opacity={0.16}
        grain={false}
        mouseInteraction
        mouseRadius={0.22}
        mouseStrength={0.18}
        paused={still}
        maxDpr={1.5}
      />
    </div>
  );
}
