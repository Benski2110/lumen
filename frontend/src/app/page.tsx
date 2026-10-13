import Link from "next/link";
import HomeStatus from "@/components/home/HomeStatus";
import PathScroll from "@/components/home/PathScroll";

const MODULES = [
  {
    title: "Degree planner",
    href: "/planner",
    blurb: "Build a semester-by-semester plan with live prerequisite checks and suggestions.",
    detail: "Computer science and engineering programs, What-If, transcript import",
  },
  {
    title: "Advisor",
    href: "/planner?tool=advisor",
    blurb: "Ask what to take next and get courses that fit the plan, with the catalog text behind each one.",
    detail: "Suggestions cite the catalog page",
  },
  {
    title: "Mentor dashboard",
    blurb: "Peer mentors follow their students' plans and see who needs attention.",
    detail: "Coming soon",
  },
];

export default function Home() {
  return (
    <main>
      <section className="mx-auto grid min-h-[calc(100vh-58px)] max-w-[1500px] lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col justify-end border-b border-line px-5 py-14 md:px-10 md:py-20 lg:border-r lg:border-b-0">
          <p className="eyebrow mb-6">Al Akhawayn University · Capstone project, Fall 2026</p>
          <h1 className="font-wordmark text-[clamp(3.5rem,11vw,7.5rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
            Lumen
          </h1>
          <p className="mt-6 max-w-[22ch] font-display text-[clamp(1.5rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.02em]">
            Degree planning for students and their peer mentors.
          </p>
          <p className="mt-5 max-w-md text-base leading-relaxed text-mute md:text-lg">
            Every rule from the AUI Academic Catalog, checked as you plan, with suggestions that
            always lead to graduation.
          </p>
          <div className="mt-10">
            <Link href="/planner" className="btn btn-primary">
              Open the planner
            </Link>
          </div>
        </div>
        <HomeStatus />
      </section>

      <PathScroll />

      <section className="mx-auto grid max-w-[1500px] gap-10 border-b border-line px-5 py-16 md:grid-cols-12 md:px-10 md:py-28">
        <p className="eyebrow md:col-span-3">Why Lumen</p>
        <div className="md:col-span-9">
          <h2 className="max-w-[24ch] font-display text-[clamp(1.8rem,4vw,3rem)] font-semibold leading-[1.1] tracking-[-0.02em]">
            Stop checking PDFs by hand. Build a plan that already knows the catalog.
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-2">
            <p className="text-base leading-relaxed text-mute md:text-lg">
              Prerequisites, grade minimums, specializations and credit limits are checked as you
              plan, for each catalog edition a student may follow.
            </p>
            <p className="text-base leading-relaxed text-mute md:text-lg">
              Peer mentors stay in charge: Lumen suggests and explains, the mentor and student
              decide, and an official AUI advisor confirms.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1500px] px-5 py-14 md:px-10 md:py-20">
        <div className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h2 className="font-display text-[clamp(1.8rem,3.5vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.02em]">
            What is inside
          </h2>
          <p className="max-w-sm text-sm leading-relaxed text-mute">
            All advice is a starting point for a conversation with an official AUI advisor.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {MODULES.map((m) => {
            const body = (
              <>
                <h3 className="font-display text-2xl font-semibold tracking-[-0.01em]">{m.title}</h3>
                <p className="mt-3 flex-1 text-base leading-relaxed text-mute">{m.blurb}</p>
                <p className="eyebrow mt-6">{m.detail}</p>
              </>
            );
            const box = "flex min-h-[220px] flex-col border border-line bg-card p-6 text-left md:p-8";
            return m.href ? (
              <Link key={m.title} href={m.href} className={`${box} transition-colors hover:border-ink`}>
                {body}
              </Link>
            ) : (
              <div key={m.title} className={`${box} opacity-60`}>
                {body}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
