import Link from "next/link";
import HomeForRole from "@/components/home/HomeForRole";
import HomeStatus from "@/components/home/HomeStatus";
import PathScroll from "@/components/home/PathScroll";

// Who does what in a planning session. Links go to the screens each person uses.
const ROLES: { who: string; text: string; links: { label: string; href: string }[] }[] = [
  {
    who: "Student",
    text: "Imports their unofficial transcript, which is read in the browser and never uploaded. Asks Lumen what to take next, or what failing a course would change.",
    links: [
      { label: "Open the planner", href: "/planner" },
      { label: "Ask Lumen", href: "/advisor" },
    ],
  },
  {
    who: "Peer mentor",
    text: "Builds the plan with the student from the list of courses still needed. Lumen checks prerequisites, credit limits and specialization rules as each course is placed.",
    links: [{ label: "Mentor dashboard", href: "/mentor" }],
  },
  {
    who: "AUI advisor",
    text: "Confirms the plan. Lumen's suggestions are a starting point for that conversation, not an official degree audit.",
    links: [],
  },
];

const LINK = "text-sm font-semibold underline decoration-ink/30 underline-offset-[5px] hover:decoration-ink";

export default function Home() {
  return (
    <HomeForRole>
      <main>
        <section className="mx-auto grid min-h-[calc(100vh-74px)] max-w-[1500px] grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="flex flex-col justify-center px-5 py-14 md:px-10 md:py-20">
            <p className="eyebrow mb-6">A capstone project at Al Akhawayn University, Fall 2026</p>
            <h1 className="font-wordmark text-[clamp(2.5rem,13vw,7rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
              Lumen
            </h1>
            <p className="mt-8 max-w-[21ch] text-balance font-display text-[clamp(1.6rem,3vw,2.4rem)] font-semibold leading-[1.12] tracking-[-0.02em]">
              Plan an AUI degree semester by semester, with every catalog rule checked as you go.
            </p>
            <p className="mt-5 max-w-md text-base leading-relaxed text-mute md:text-lg">
              Built for students and their peer mentors. Lumen suggests and explains; you and your
              mentor decide.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link href="/planner" className="btn btn-primary">
                Open the planner
              </Link>
              <Link href="/advisor" className="btn">
                Ask Lumen
              </Link>
            </div>
          </div>
          <HomeStatus />
        </section>

        {/* The showpiece is its own rounded panel, set apart from the hero's by a band of page. */}
        <div className="mx-auto max-w-[1500px] px-3 md:px-5">
          <PathScroll />
        </div>

        <section className="mx-auto max-w-[1500px] px-5 py-16 md:px-10 md:py-24">
          <h2 className="max-w-[22ch] font-display text-[clamp(1.8rem,3.5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.02em]">
            One plan, three people
          </h2>
          <div className="card mt-10 grid md:grid-cols-3">
            {ROLES.map((r) => (
              <div key={r.who} className="flex flex-col border-line p-6 max-md:border-b max-md:last:border-b-0 md:border-r md:p-8 md:last:border-r-0">
                <h3 className="font-display text-xl font-semibold tracking-[-0.01em]">{r.who}</h3>
                <p className="mt-3 flex-1 text-base leading-relaxed text-mute">{r.text}</p>
                {r.links.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2">
                    {r.links.map((l) => (
                      <Link key={l.href} href={l.href} className={LINK}>
                        {l.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-8 max-w-2xl text-sm leading-relaxed text-mute">
            Covers Computer Science, Engineering and Management Science, General Engineering, Renewable
            Energy Systems Engineering, Business Administration, Communication Studies, International
            Studies, Environmental Studies and Sustainability, Human Resources Development, Psychology,
            and Territorial Planning and Management, in the 2023-2025 and 2025-2026 catalogs.
          </p>
        </section>
      </main>
    </HomeForRole>
  );
}
