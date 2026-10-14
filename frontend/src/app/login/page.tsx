import type { Metadata } from "next";
import AuthForm from "@/components/auth/AuthForm";

export const metadata: Metadata = { title: "Sign in · Lumen" };

export default function LoginPage() {
  return (
    <main className="mx-auto grid w-full max-w-[1100px] flex-1 items-center gap-12 px-5 py-16 md:grid-cols-[1.1fr_1fr] md:px-8 md:py-24">
      <div>
        <p className="eyebrow">Account</p>
        <h1 className="mt-3 font-display text-[clamp(2.6rem,6vw,5rem)] font-semibold leading-[1.05] tracking-[-0.025em]">
          Pick up where you left off.
        </h1>
        <p className="mt-6 max-w-md leading-relaxed text-mute">
          Sign in or create an account to use the planner and the Advisor. Your plan is kept with
          your account, so it follows you to any device.
        </p>
      </div>
      <AuthForm />
    </main>
  );
}
