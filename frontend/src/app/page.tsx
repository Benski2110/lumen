import Link from "next/link";
import HomeStatus from "@/components/home/HomeStatus";

const MARQUEE = [
  "CSC 1401", "CSC 2302", "CSC 2306", "CSC 3323", "CSC 3351", "CSC 3371",
  "MTH 1303", "MTH 1304", "PHY 1401", "EGR 4402", "CSC 3326", "CSC 3373",
];

const MODULES = [
  {
    id: "01",
    title: "Degree Planner",
    href: "/planner",
    blurb: "Build a semester-by-semester path with live prerequisite checks and suggestions.",
    detail: "Catalog rules · What-If · all five specializations",
  },
  {
    id: "02",
    title: "AI Advisor",
    blurb: "Ask about retakes, specializations and what still blocks graduation.",
    detail: "Answers cite the catalog · coming soon",
  },
  {
    id: "03",
    title: "Mentor Dashboard",
    blurb: "Peer mentors follow their students' plans and see who needs attention.",
    detail: "Student and mentor roles · coming soon",
  },
];

export default function Home() {
  return (
    <main className="bg-paper">
      <section className="mx-auto grid min-h-[calc(100vh-58px)] max-w-[1500px] lg:grid-cols-[1.15fr_0.85fr]">
        <div className="animate-rise flex flex-col justify-end border-b border-line px-5 py-14 md:px-10 md:py-20 lg:border-r lg:border-b-0">
          <p className="mb-8 text-xs font-bold uppercase tracking-[0.16em]">AUI · SSE · Capstone 2026</p>
          <h1 className="font-display text-[clamp(3.5rem,11vw,7.5rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
            Lumen
          </h1>
          <p className="mt-5 max-w-[18ch] font-display text-[clamp(1.35rem,3vw,2.15rem)] font-semibold leading-tight tracking-tight">
            the playground for degree clarity
          </p>
          <p className="mt-6 max-w-md text-base leading-relaxed text-mute md:text-lg">
            A degree planner built for Al Akhawayn: every BSCSC rule from the catalog, live
            prerequisite checks, and suggestions that always lead to graduation.
          </p>
          <div className="mt-10 flex flex-wrap gap-x-8 gap-y-4">
            <Link href="/planner" className="group link-arrow text-sm">
              Open Degree Planner
              <span className="ml-2 inline-block transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        </div>
        <HomeStatus />
      </section>

      <div className="overflow-hidden border-y border-line bg-white py-3" aria-hidden>
        <div className="animate-marquee flex w-max gap-10 whitespace-nowrap px-4 font-display text-sm font-bold uppercase tracking-[0.18em] text-mute">
          {[...MARQUEE, ...MARQUEE].map((code, i) => (
            <span key={i} className="inline-flex items-center gap-10">
              {code}
              <span className="size-1 rounded-full bg-ink/30" />
            </span>
          ))}
        </div>
      </div>

      <section className="mx-auto max-w-[1500px] px-5 py-14 md:px-10 md:py-20">
        <div className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Inside Lumen</p>
            <h2 className="mt-3 max-w-[16ch] font-display text-[clamp(1.8rem,3.5vw,3rem)] font-bold tracking-tight">
              Three rooms. One degree path.
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-mute">
            All advice is a starting point for a conversation with an official AUI advisor.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {MODULES.map((m) => {
            const body = (
              <>
                <span className="font-display text-sm font-bold text-mute transition-colors group-hover:text-white/45">
                  {m.id}
                </span>
                <h3 className="mt-8 font-display text-2xl font-bold tracking-tight md:text-3xl">{m.title}</h3>
                <p className="mt-4 flex-1 text-sm leading-relaxed text-mute transition-colors group-hover:text-white/65 md:text-base">
                  {m.blurb}
                </p>
                <p className="eyebrow mt-6 transition-colors group-hover:text-white/45">{m.detail}</p>
                {m.href && (
                  <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold">
                    Enter <span className="transition-transform group-hover:translate-x-1">→</span>
                  </span>
                )}
              </>
            );
            const box = "group flex min-h-[280px] flex-col border border-line bg-white p-6 text-left md:p-8";
            return m.href ? (
              <Link
                key={m.id}
                href={m.href}
                className={`${box} transition-colors hover:border-ink hover:bg-ink hover:text-white`}
              >
                {body}
              </Link>
            ) : (
              <div key={m.id} className={`${box} opacity-70`}>
                {body}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
