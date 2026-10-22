import type { Metadata } from "next";
import AuthForm from "@/components/auth/AuthForm";
import { Enter, Words } from "@/components/motion/Enter";

export const metadata: Metadata = { title: "Sign in · Lumen" };

export default function LoginPage() {
  return (
    <main className="mx-auto grid w-full max-w-[1100px] flex-1 items-center gap-12 px-5 py-16 md:grid-cols-[1.1fr_1fr] md:px-8 md:py-24">
      {/* The words arrive out of a blur while the form slides in from the right. */}
      <div>
        <Enter as="p" className="eyebrow">
          Account
        </Enter>
        <Words
          as="h1"
          step={1}
          text="Pick up where you left off."
          className="mt-3 font-display text-[clamp(2.6rem,6vw,5rem)] font-semibold leading-[1.05] tracking-[-0.025em]"
        />
        <Enter as="p" step={4} className="mt-6 max-w-md leading-relaxed text-mute">
          Sign in or create an account to use the planner and Ask Lumen. Your plan is kept with
          your account, so it follows you to any device.
        </Enter>
      </div>
      <Enter from="right" step={2} duration={0.8}>
        <AuthForm />
      </Enter>
    </main>
  );
}
