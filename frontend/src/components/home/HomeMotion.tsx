"use client";

// Home's entrances, with Motion (Framer Motion): the hero's pieces rise in turn once the intro
// splash has finished (it covers the page while it plays), the headline word by word out of a
// soft blur; the sections below rise as they scroll into view, once. Reduced motion keeps only
// the fades (MotionConfig "user").

import { motion, MotionConfig } from "motion/react";
import { useEffect, useState } from "react";

const EASE = [0.22, 1, 0.36, 1] as const;
const STEP = 0.09; // seconds between pieces

// True once <html data-intro="play"> is gone (the splash ended, or never played).
function useIntroDone() {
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

// One piece of the hero, rising into place after the pieces before it (`step`).
export function Rise({ step = 0, className, children }: { step?: number; className?: string; children: React.ReactNode }) {
  const ready = useIntroDone();
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ opacity: 0, y: 16 }}
        animate={ready ? { opacity: 1, y: 0 } : undefined}
        transition={{ duration: 0.7, ease: EASE, delay: 0.05 + step * STEP }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}

// The headline, word by word out of a soft blur, after `step` pieces.
export function RiseWords({ text, step = 0, className }: { text: string; step?: number; className?: string }) {
  const ready = useIntroDone();
  const words = text.split(" ");
  return (
    <MotionConfig reducedMotion="user">
      <p className={className}>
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
      </p>
    </MotionConfig>
  );
}

// The hero's green panel: settles in a little after the text.
export function Settle({ step = 0, className, children }: { step?: number; className?: string; children: React.ReactNode }) {
  const ready = useIntroDone();
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ opacity: 0, scale: 0.985 }}
        animate={ready ? { opacity: 1, scale: 1 } : undefined}
        transition={{ duration: 0.9, ease: EASE, delay: 0.05 + step * STEP }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}

// A section's piece, rising the first time it scrolls into view (`step` staggers neighbours).
export function InView({ step = 0, className, children }: { step?: number; className?: string; children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "0px 0px -12% 0px" }}
        transition={{ duration: 0.75, ease: EASE, delay: step * 0.1 }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
