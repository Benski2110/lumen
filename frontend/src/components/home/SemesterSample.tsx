// A semester card as the planner draws it, frozen on a real check: Object Oriented Programming
// planned in the same semester as its prerequisite, Data Structures. The message is the audit
// service's own wording for this plan (2023-2025 catalog), so Home shows what Lumen actually says.

const COURSES: { code: string; title: string; area: string; credits: number; error?: string }[] = [
  { code: "CSC2302", title: "Data Structures", area: "CS", credits: 3 },
  {
    code: "CSC2306",
    title: "Object Oriented Programming",
    area: "CS",
    credits: 3,
    error: "CSC2306 requires CSC2302.",
  },
  { code: "MTH2301", title: "Calculus II: Multivariable Calculus", area: "MSE", credits: 3 },
  { code: "PHY1401", title: "Physics I", area: "MSE", credits: 4 },
  { code: "COM1301", title: "Public Speaking", area: "GE", credits: 3 },
];

const CREDITS = COURSES.reduce((n, c) => n + c.credits, 0);

export default function SemesterSample() {
  return (
    <figure className="w-full max-w-md text-ink">
      <div className="card" aria-hidden>
        <header className="border-b border-line bg-paper px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-base font-bold tracking-tight">Spring 2027</p>
            <span className="text-xs tabular-nums text-mute">{CREDITS} SCH</span>
          </div>
          <div className="relative mt-2.5 h-1 bg-line">
            <div className="h-full bg-ink" style={{ width: `${(CREDITS / 19) * 100}%` }} />
            <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(12 / 19) * 100}%` }} />
            <span className="absolute -top-0.5 h-2 w-px bg-mute" style={{ left: `${(17 / 19) * 100}%` }} />
          </div>
        </header>
        <ul>
          {COURSES.map((c) => (
            <li
              key={c.code}
              className={`flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0 ${
                c.error ? "bg-danger-soft/60" : ""
              }`}
            >
              <span className="mt-0.5 w-10 shrink-0 rounded-[5px] border border-ink/25 px-1 py-0.5 text-center text-[9px] font-bold tracking-[0.08em]">
                {c.area}
              </span>
              <div className="min-w-0 flex-1">
                <div className={`text-[11px] tracking-wide ${c.error ? "font-semibold text-danger" : "text-mute"}`}>
                  {c.code}
                </div>
                <div className="text-sm">{c.title}</div>
                {c.error && <p className="mt-1 text-[11px] font-semibold text-danger">{c.error}</p>}
              </div>
              <span className="shrink-0 text-xs tabular-nums text-mute">{c.credits} SCH</span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-4 max-w-sm text-sm leading-relaxed text-on-panel/70">
        Object Oriented Programming needs Data Structures passed first, so Lumen flags it in the
        same semester. A real check from the 2023-2025 catalog.
      </figcaption>
    </figure>
  );
}
