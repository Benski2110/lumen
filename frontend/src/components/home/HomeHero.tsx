// Home's first screen: the wordmark, a headline, a line of text and the main actions on the
// left, a rounded green panel on the right. Students and advisors each fill it with their own.
// The pieces rise in turn once the intro has played, the panel settling last.

import { Enter, Words } from "@/components/motion/Enter";

export const PANEL =
  "mx-3 mb-3 flex flex-col justify-between gap-6 rounded-[28px] bg-panel px-5 py-8 text-on-panel md:mx-5 md:mb-5 md:px-10 md:py-8 lg:mb-5 lg:ml-0 lg:mt-0";

const HEADLINE =
  "mt-8 max-w-[21ch] text-balance font-display text-[clamp(1.6rem,3vw,2.4rem)] font-semibold leading-[1.12] tracking-[-0.02em]";

export default function HomeHero({
  headline,
  text,
  actions,
  aside,
}: {
  headline: React.ReactNode;
  text: React.ReactNode;
  actions: React.ReactNode;
  aside: React.ReactNode;
}) {
  return (
    <section className="mx-auto grid min-h-[calc(100vh-74px)] max-w-[1500px] grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <div className="flex flex-col justify-center px-5 py-14 md:px-10 md:py-20">
        <Enter step={0}>
          <p className="eyebrow mb-6">A capstone project at Al Akhawayn University, Fall 2026</p>
        </Enter>
        <Enter step={1}>
          <h1 className="font-wordmark text-[clamp(2.5rem,13vw,7rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
            Lumen
          </h1>
        </Enter>
        {typeof headline === "string" ? (
          <Words step={2} text={headline} className={HEADLINE} />
        ) : (
          <Enter step={2}>
            <p className={HEADLINE}>{headline}</p>
          </Enter>
        )}
        <Enter step={5}>
          <p className="mt-5 max-w-md text-base leading-relaxed text-mute md:text-lg">{text}</p>
        </Enter>
        <Enter step={6} className="mt-10 flex flex-wrap items-center gap-3">
          {actions}
        </Enter>
      </div>
      <Enter from="scale" step={3} duration={0.9} className="grid">
        {aside}
      </Enter>
    </section>
  );
}
