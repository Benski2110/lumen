import Link from "next/link";

import { Enter } from "@/components/motion/Enter";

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
    text: "Clears freshmen and sophomores to register once their mentor has approved the plan. Lumen's suggestions are a starting point for that conversation, not an official degree audit.",
    links: [],
  },
];

const LINK = "text-sm font-semibold underline decoration-ink/30 underline-offset-[5px] hover:decoration-ink";

// "One plan, three people": who does what, with links to each person's screens. An advisor sees
// only the link to their own dashboard (the student tools are not theirs, A61).
export default function Roles({ advisor = false }: { advisor?: boolean }) {
  const roles = ROLES.map((r) =>
    !advisor ? r : { ...r, links: r.who === "AUI advisor" ? [{ label: "Advisor dashboard", href: "/advising" }] : [] },
  );
  return (
    <section className="mx-auto max-w-[1500px] px-5 py-16 md:px-10 md:py-24">
      <Enter inView>
        <h2 className="max-w-[22ch] font-display text-[clamp(1.8rem,3.5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.02em]">
          One plan, three people
        </h2>
      </Enter>
      {/* The card rises with the heading; the three people follow in turn. */}
      <Enter inView step={1} className="card mt-10 grid md:grid-cols-3">
        {roles.map((r, i) => (
          <Enter inView key={r.who} step={i + 2} className="flex flex-col border-line p-6 max-md:border-b max-md:last:border-b-0 md:border-r md:p-8 md:last:border-r-0">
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
          </Enter>
        ))}
      </Enter>
      <Enter inView step={5}>
        <p className="mt-8 max-w-2xl text-sm leading-relaxed text-mute">
        Covers Computer Science, Engineering and Management Science, General Engineering, Renewable
        Energy Systems Engineering, Business Administration, Communication Studies, International
        Studies, Environmental Studies and Sustainability, Human Resources Development, Psychology,
        and Territorial Planning and Management, in the 2023-2025 and 2025-2026 catalogs.
        </p>
      </Enter>
    </section>
  );
}
