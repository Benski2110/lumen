// Lumen's button: a formal rectangle (8 px corners) whose colour slides in from the left on hover, then
// settles; it presses to scale(0.97). `Button` is the <button>, `ButtonLink` the same as a Next.js <Link>.
// CSS only. The label is drawn once. Reduced motion keeps the colour change but drops the slide
// and the press (see the `motion-reduce` classes).

import Link from "next/link";
import * as React from "react";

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

// `base` is the resting look; `slide` is the colour that fills in on hover; `hover` is the label colour then.
const VARIANTS: Record<Variant, { base: string; slide: string; hover: string; ring: string }> = {
  primary: { base: "bg-ink text-paper border-ink", slide: "bg-panel", hover: "group-hover/btn:text-paper", ring: "focus-visible:ring-ink" },
  outline: { base: "bg-card text-ink border-line", slide: "bg-ink", hover: "group-hover/btn:text-paper", ring: "focus-visible:ring-ink" },
  ghost: { base: "bg-transparent text-mute border-transparent", slide: "bg-tint", hover: "group-hover/btn:text-ink", ring: "focus-visible:ring-ink" },
  soft: { base: "bg-tint text-ink border-transparent", slide: "bg-ink", hover: "group-hover/btn:text-paper", ring: "focus-visible:ring-ink" },
  destructive: { base: "bg-danger text-paper border-danger", slide: "bg-ink", hover: "group-hover/btn:text-paper", ring: "focus-visible:ring-danger" },
  gold: { base: "bg-gold text-on-gold border-gold", slide: "bg-on-gold", hover: "group-hover/btn:text-gold", ring: "focus-visible:ring-gold" },
  panel: { base: "bg-transparent text-on-panel border-on-panel/30", slide: "bg-on-panel", hover: "group-hover/btn:text-panel", ring: "focus-visible:ring-on-panel" },
};

const SIZES: Record<Size, string> = {
  default: "h-10 px-5 text-sm font-semibold",
  sm: "h-8 px-3.5 text-xs font-semibold",
  xs: "h-7 px-3 text-xs font-semibold", // dense rows and lists
  lg: "h-12 px-7 text-base font-semibold",
  icon: "h-10 w-10 p-0 text-sm font-semibold",
  nav: "h-8 px-3.5 text-[13px] font-medium", // the top bar's links
};

function Spinner() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4 animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

function classes(variant: Variant, size: Size, inactive: boolean, extra?: string) {
  const v = VARIANTS[variant];
  return [
    "group/btn relative isolate inline-flex items-center justify-center overflow-hidden rounded-lg border",
    "transition-[color,transform] duration-300 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    v.base,
    !inactive && v.hover,
    v.ring,
    SIZES[size],
    inactive ? "cursor-not-allowed opacity-45 active:scale-100" : "cursor-pointer",
    extra,
  ]
    .filter(Boolean)
    .join(" ");
}

// The colour that slides in from the left; hidden when the button is inactive.
function Slide({ variant, inactive }: { variant: Variant; inactive: boolean }) {
  if (inactive) return null;
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 -z-10 origin-left scale-x-0 transition-transform duration-300 ease-out group-hover/btn:scale-x-100 motion-reduce:origin-center motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity group-hover/btn:motion-reduce:opacity-100 ${VARIANTS[variant].slide}`}
    />
  );
}

function Label({ look, label }: { look: Look; label: React.ReactNode }) {
  const { isLoading = false, leftIcon, rightIcon } = look;
  const hasLabel = label !== undefined && label !== null && label !== false && label !== "";
  return (
    <span className={`flex items-center justify-center ${hasLabel && (leftIcon || rightIcon || isLoading) ? "gap-2" : ""}`}>
      {isLoading && <Spinner />}
      {!isLoading && leftIcon && <span className="flex items-center justify-center">{leftIcon}</span>}
      {hasLabel && <span>{label}</span>}
      {!isLoading && rightIcon && <span className="flex items-center justify-center">{rightIcon}</span>}
    </span>
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, Look {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { text, children, variant = "primary", size = "default", isLoading = false, leftIcon, rightIcon, className, disabled, type = "button", ...props },
  ref,
) {
  const inactive = Boolean(disabled || isLoading || props["aria-disabled"] === true || props["aria-disabled"] === "true");
  return (
    <button ref={ref} type={type} disabled={disabled || isLoading} aria-busy={isLoading || undefined} className={classes(variant, size, inactive, className)} {...props}>
      <Slide variant={variant} inactive={inactive} />
      <Label look={{ isLoading, leftIcon, rightIcon }} label={text ?? children} />
    </button>
  );
});

export interface ButtonLinkProps extends Omit<React.ComponentProps<typeof Link>, "children">, Look {
  children?: React.ReactNode;
}

export const ButtonLink = React.forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  { text, children, variant = "primary", size = "default", leftIcon, rightIcon, className, ...props },
  ref,
) {
  return (
    <Link ref={ref} className={classes(variant, size, false, className)} {...props}>
      <Slide variant={variant} inactive={false} />
      <Label look={{ leftIcon, rightIcon }} label={text ?? children} />
    </Link>
  );
});
