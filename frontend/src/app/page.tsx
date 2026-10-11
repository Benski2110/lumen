import Link from "next/link";
import HomeStatus from "@/components/home/HomeStatus";
import PathScroll from "@/components/home/PathScroll";
import AnimatedContent from "@/components/reactbits/AnimatedContent";
import ScrollReveal from "@/components/reactbits/ScrollReveal";
import SplitText from "@/components/reactbits/SplitText";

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
        <div className="flex flex-col justify-end border-b border-line px-5 py-14 md:px-10 md:py-20 lg:border-r lg:border-b-0">
          <p className="mb-8 text-xs font-bold uppercase tracking-[0.16em]">AUI · SSE · Capstone 2026</p>
          <SplitText
            tag="h1"
            text="Lumen"
            splitType="chars"
            delay={70}
            duration={1.1}
            from={{ opacity: 0, yPercent: 110 }}
            to={{ opacity: 1, yPercent: 0 }}
            threshold={0}
            rootMargin="0px"
            className="font-display text-[clamp(3.5rem,11vw,7.5rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]"
          />
          <SplitText
            tag="p"
            text="the playground for degree clarity"
            splitType="words"
            delay={60}
            duration={0.9}
            from={{ opacity: 0, y: 24 }}
            to={{ opacity: 1, y: 0 }}
            threshold={0}
            rootMargin="0px"
            className="mt-5 block max-w-[18ch] font-display text-[clamp(1.35rem,3vw,2.15rem)] font-semibold leading-tight tracking-tight"
          />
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

      <PathScroll />

      <section className="mx-auto grid max-w-[1500px] gap-10 border-b border-line px-5 py-16 md:grid-cols-12 md:px-10 md:py-28">
        <p className="eyebrow md:col-span-3">Why Lumen</p>
        <div className="md:col-span-9">
          <ScrollReveal className="max-w-[22ch] font-display text-[clamp(1.8rem,4vw,3.4rem)] font-bold leading-[1.1] tracking-tight">
            Stop checking PDFs by hand. Build a path that already knows AUI.
          </ScrollReveal>
          <div className="mt-10 grid gap-8 md:grid-cols-2">
            <p className="text-base leading-relaxed text-mute md:text-lg">
              Every BSCSC prerequisite, grade minimum and specialization track from the
              2024-2025 catalog is checked as you plan, for all five specializations.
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
          <div>
            <p className="eyebrow">Inside Lumen</p>
            <h2 className="mt-3 max-w-[16ch] font-display text-[clamp(1.8rem,3.5vw,3rem)] font-bold leading-[1.05] tracking-tight">
              Three rooms. One degree path.
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-mute">
            All advice is a starting point for a conversation with an official AUI advisor.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {MODULES.map((m, i) => {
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
            return (
              <AnimatedContent key={m.id} distance={60} duration={0.9} delay={i * 0.12} threshold={0.15}>
                {m.href ? (
                  <Link
                    href={m.href}
                    className={`${box} h-full transition-colors hover:border-ink hover:bg-ink hover:text-white`}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={`${box} h-full opacity-70`}>{body}</div>
                )}
              </AnimatedContent>
            );
          })}
        </div>
      </section>
    </main>
  );
}
