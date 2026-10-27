"use client";

// Eclipse Button: a pill that leans a little toward the pointer and, where the pointer is, shows itself
// in inverted colours through a soft circle that follows it (an "eclipse"). `EclipseButton` is the
// <button>, `EclipseLink` the same thing as a Next.js <Link> (a real link: it opens in a new tab, and so on).
//
// Adapted from "Eclipse Button" by @iamsatish4564 (https://21st.dev/@iamsatish4564/components/eclipse-button,
// listed there as from satisui.xyz; the licence is listed as "unknown": ask the author before the
// repository goes public, see docs/THIRD_PARTY.md). Changes for Lumen (2026-10-27):
// - Lumen's colour tokens instead of fixed neutrals, plus variants for the planner's green panel (`gold`,
//   `panel`) and the top bar (`soft`); sentence case and a lighter weight instead of bold capitals; the
//   press scales to 0.97 like every other button.
// - No lucide-react (the spinner is drawn here), no `cn` helper, no noise texture (it defined the same
//   SVG filter id in every button), and no letter-spacing animation (it made the label jump).
// - The forwarded ref is honoured; `children` can stand in for `text`; `aria-disabled` buttons (which keep
//   their tooltip) look and behave inactive; only a real mouse starts the effect (not a touch);
//   reduced motion keeps the colour change but drops the lean and the following circle.
// - A link version, and the effect is one hook shared by both.

import Link from "next/link";
import * as React from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";

type Variant = "primary" | "outline" | "ghost" | "soft" | "destructive" | "gold" | "panel";
type Size = "default" | "sm" | "xs" | "lg" | "icon" | "nav";

interface Look {
  /** The label. `children` works too. */
  text?: string;
  /** Colours: `gold` and `panel` are for the planner's green panel, `ghost` and `soft` for the top bar. */
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and disables the button. */
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

// What a motion element takes over from the plain HTML props.
type Taken = "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "style";

// `base` is the resting look; `overlay` is what shows inside the circle (the colours swap).
const VARIANTS: Record<Variant, { base: string; overlay: string; ring: string }> = {
  primary: { base: "bg-ink text-paper border-ink", overlay: "bg-paper text-ink", ring: "focus-visible:ring-ink" },
  outline: { base: "bg-card text-ink border-line", overlay: "bg-ink text-paper", ring: "focus-visible:ring-ink" },
  ghost: { base: "bg-transparent text-mute border-transparent", overlay: "bg-tint text-ink", ring: "focus-visible:ring-ink" },
  soft: { base: "bg-tint text-ink border-transparent", overlay: "bg-ink text-paper", ring: "focus-visible:ring-ink" },
  destructive: { base: "bg-danger text-paper border-danger", overlay: "bg-card text-danger", ring: "focus-visible:ring-danger" },
  gold: { base: "bg-gold text-on-gold border-gold", overlay: "bg-on-gold text-gold", ring: "focus-visible:ring-gold" },
  panel: { base: "bg-transparent text-on-panel border-on-panel/30", overlay: "bg-on-panel text-panel", ring: "focus-visible:ring-on-panel" },
};

const SIZES: Record<Size, string> = {
  default: "h-10 px-5 text-sm font-semibold",
  sm: "h-8 px-3.5 text-xs font-semibold",
  xs: "h-7 px-3 text-xs font-semibold", // dense rows and lists
  lg: "h-12 px-7 text-base font-semibold",
  icon: "h-10 w-10 p-0 text-sm font-semibold",
  nav: "h-8 px-3.5 text-[13px] font-medium", // the top bar's links
};

const PULL = 0.12; // how far the button leans toward the pointer (a fraction of the distance to its centre)

function Spinner() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

// The shared behaviour: the circle that trails the pointer, the lean, the press, and the handlers.
function useEclipse<T extends HTMLElement>(
  inactive: boolean,
  forwarded: React.ForwardedRef<T>,
  on: { enter?: React.PointerEventHandler<T>; move?: React.PointerEventHandler<T>; leave?: React.PointerEventHandler<T> },
) {
  const inner = React.useRef<T | null>(null);
  React.useImperativeHandle(forwarded, () => inner.current as T, []); // the caller's ref points at the same element
  const reduced = useReducedMotion();

  // Where the circle is (springs, so it trails the pointer a little), how big it is, and the lean.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const circleX = useSpring(x, { stiffness: 260, damping: 26 });
  const circleY = useSpring(y, { stiffness: 260, damping: 26 });
  const radius = useSpring(0, { stiffness: 200, damping: 26 });
  const pullX = useSpring(0, { stiffness: 250, damping: 25 });
  const pullY = useSpring(0, { stiffness: 250, damping: 25 });
  const clipPath = useTransform([circleX, circleY, radius], ([cx, cy, r]) => `circle(${r}px at ${cx}px ${cy}px)`);

  const enter = (e: React.PointerEvent<T>) => {
    on.enter?.(e);
    const el = inner.current;
    if (!el || inactive || e.pointerType !== "mouse") return;
    const box = el.getBoundingClientRect();
    x.set(e.clientX - box.left);
    y.set(e.clientY - box.top);
    circleX.jump(e.clientX - box.left); // start where the pointer came in, not where it last left
    circleY.jump(e.clientY - box.top);
    if (reduced) radius.jump(box.width + box.height);
    else radius.set(Math.max(72, box.height * 2.2));
  };
  const move = (e: React.PointerEvent<T>) => {
    on.move?.(e);
    const el = inner.current;
    if (!el || inactive || e.pointerType !== "mouse" || reduced) return;
    const box = el.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    x.set(px);
    y.set(py);
    pullX.set((px - box.width / 2) * PULL);
    pullY.set((py - box.height / 2) * PULL);
  };
  const leave = (e: React.PointerEvent<T>) => {
    on.leave?.(e);
    if (reduced) radius.jump(0);
    else radius.set(0);
    pullX.set(0);
    pullY.set(0);
  };

  return {
    inner,
    clipPath,
    motionProps: {
      style: { x: pullX, y: pullY },
      whileTap: inactive ? undefined : { scale: 0.97 },
      onPointerEnter: enter,
      onPointerMove: move,
      onPointerLeave: leave,
    },
  };
}

function classes(variant: Variant, size: Size, inactive: boolean, extra?: string) {
  const v = VARIANTS[variant];
  return [
    "relative isolate inline-flex items-center justify-center overflow-hidden rounded-full border",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    v.base,
    v.ring,
    SIZES[size],
    inactive ? "cursor-not-allowed opacity-45" : "cursor-pointer",
    extra,
  ]
    .filter(Boolean)
    .join(" ");
}

// The label (and icons) twice: as it normally looks, and in the swapped colours inside the circle.
function Layers({ look, clipPath, label }: { look: Look; clipPath: MotionValue<string>; label: React.ReactNode }) {
  const { variant = "primary", isLoading = false, leftIcon, rightIcon } = look;
  const hasLabel = label !== undefined && label !== null && label !== false && label !== "";
  const content = (
    <span className={`flex items-center justify-center ${hasLabel && (leftIcon || rightIcon || isLoading) ? "gap-2" : ""}`}>
      {isLoading && <Spinner />}
      {!isLoading && leftIcon && <span className="flex items-center justify-center">{leftIcon}</span>}
      {hasLabel && <span>{label}</span>}
      {!isLoading && rightIcon && <span className="flex items-center justify-center">{rightIcon}</span>}
    </span>
  );
  return (
    <>
      <span className="pointer-events-none relative z-10">{content}</span>
      {/* aria-hidden: assistive technology reads the label once. */}
      <motion.span
        aria-hidden
        className={`pointer-events-none absolute inset-0 z-20 flex select-none items-center justify-center ${VARIANTS[variant].overlay}`}
        style={{ clipPath, WebkitClipPath: clipPath }}
      >
        {content}
      </motion.span>
    </>
  );
}

export interface EclipseButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, Taken>, Look {}

export const EclipseButton = React.forwardRef<HTMLButtonElement, EclipseButtonProps>(function EclipseButton(
  { text, children, variant = "primary", size = "default", isLoading = false, leftIcon, rightIcon, className, disabled, type = "button", onPointerEnter, onPointerMove, onPointerLeave, ...props },
  forwarded,
) {
  const inactive = Boolean(disabled || isLoading || props["aria-disabled"] === true || props["aria-disabled"] === "true");
  const { inner, clipPath, motionProps } = useEclipse<HTMLButtonElement>(inactive, forwarded, { enter: onPointerEnter, move: onPointerMove, leave: onPointerLeave });
  return (
    <motion.button
      ref={inner}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={classes(variant, size, inactive, className)}
      {...motionProps}
      {...props}
    >
      <Layers look={{ variant, isLoading, leftIcon, rightIcon }} clipPath={clipPath} label={text ?? children} />
    </motion.button>
  );
});

const MotionLink = motion.create(Link);

export interface EclipseLinkProps extends Omit<React.ComponentProps<typeof Link>, Taken | "children">, Look {
  children?: React.ReactNode;
}

export const EclipseLink = React.forwardRef<HTMLAnchorElement, EclipseLinkProps>(function EclipseLink(
  { text, children, variant = "primary", size = "default", leftIcon, rightIcon, className, onPointerEnter, onPointerMove, onPointerLeave, ...props },
  forwarded,
) {
  const { inner, clipPath, motionProps } = useEclipse<HTMLAnchorElement>(false, forwarded, { enter: onPointerEnter, move: onPointerMove, leave: onPointerLeave });
  return (
    <MotionLink ref={inner} className={classes(variant, size, false, className)} {...motionProps} {...props}>
      <Layers look={{ variant, leftIcon, rightIcon }} clipPath={clipPath} label={text ?? children} />
    </MotionLink>
  );
});
