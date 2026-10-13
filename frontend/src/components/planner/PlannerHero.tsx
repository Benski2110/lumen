import CountUp from "@/components/motion/CountUp";
import type { Plan, ValidationResult } from "@/lib/audit";
import { termLabel } from "@/lib/plan";

// Short tags for requirement areas, shown on course rows and under the progress bar.
export const AREA_TAGS: Record<string, string> = {
  "Computer Science Core": "CS",
  "Mathematics, Sciences and Engineering": "MSE",
  "General Education": "GE",
  Specialization: "SPEC",
  Minor: "MIN",
  "Free Electives": "FREE",
};
const AREA_ORDER = Object.keys(AREA_TAGS);

interface Props {
  plan: Plan;
  result?: ValidationResult;
  minCredits?: number;
  specialization?: string;
  checking: boolean;
  error: Error | null;
  busy: boolean;
  fixing: boolean;
  onAddSemester: () => void;
  onFix: () => void;
  onClear: () => void;
}

// The planner's headline: plan title, big live numbers, progress by requirement area,
// and the main actions, on an inverse panel like the Home page.
export default function PlannerHero(props: Props) {
  const { plan, result, minCredits = 134 } = props;
  const errors = result?.issues.filter((i) => i.severity === "error").length ?? 0;
  const met = result?.requirements.filter((g) => g.satisfied).length ?? 0;
  const first = plan.terms[0];
  const last = plan.terms.findLast((t) => t.courses.length > 0);

  // Earned vs required credits per area, in a fixed order.
  const areas = AREA_ORDER.map((area) => {
    const groups = result?.requirements.filter((g) => g.area === area) ?? [];
    const required = groups.reduce((n, g) => n + g.required_credits, 0);
    const earned = groups.reduce((n, g) => n + Math.min(g.earned_credits, g.required_credits), 0);
    return { area, tag: AREA_TAGS[area], required, earned };
  }).filter((a) => a.required > 0);
  const totalRequired = areas.reduce((n, a) => n + a.required, 0) || 1;

  const stats: [string, number | undefined, string, string?][] = [
    ["Credits", result?.total_credits, `/ ${minCredits}`],
    ["Requirements", result ? met : undefined, `/ ${result?.requirements.length ?? "—"}`],
    ["Problems", result ? errors : undefined, errors ? "to fix" : "none", errors ? "text-danger-line" : ""],
    ["Semesters", plan.terms.length, last ? `to ${termLabel(last)}` : "planned"],
  ];

  return (
    <section
      className="relative overflow-hidden bg-panel text-on-panel"
      data-status={result ? (errors ? "problems" : "ok") : undefined}
      aria-label="Plan summary"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--on-panel) 1px, transparent 1px), linear-gradient(to bottom, var(--on-panel) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div className="relative mx-auto max-w-[1500px] px-5 pb-8 pt-10 md:px-8 md:pt-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-on-panel/50">
              Degree Planner · BSCSC
            </p>
            <h1 className="mt-3 font-display text-[clamp(2.2rem,5vw,4rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.03em]">
              {props.specialization ?? "Your degree"}
              <span className="block text-on-panel/35">plan</span>
            </h1>
            <p className="mt-4 text-sm text-on-panel/55">
              {first ? `Starts ${termLabel(first)}` : "No semesters yet"}
              {last ? ` · finishes ${termLabel(last)}` : ""}
              {props.checking ? " · checking…" : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              className="btn border-on-panel bg-on-panel text-panel hover:opacity-85"
              onClick={props.onAddSemester}
            >
              Add semester
            </button>
            <button
              type="button"
              className="btn border-on-panel/30 bg-transparent text-on-panel hover:border-on-panel"
              disabled={props.busy || plan.terms.length === 0}
              onClick={props.onFix}
              title="Fix prerequisite and load problems, moving as little as possible"
            >
              {props.fixing ? "Fixing…" : "Fix problems"}
            </button>
            <button
              type="button"
              className="btn border-on-panel/30 bg-transparent text-on-panel hover:border-on-panel"
              disabled={
                plan.terms.length === 0 &&
                !plan.completed?.length &&
                !plan.specialization &&
                !plan.placements?.length
              }
              onClick={props.onClear}
            >
              Clear
            </button>
          </div>
        </div>

        <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-on-panel/15 pt-6 md:grid-cols-4">
          {stats.map(([label, value, suffix, tone]) => (
            <div key={label}>
              <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-on-panel/45">{label}</dt>
              <dd className="mt-1 flex items-baseline gap-2">
                <span className={`font-display text-[clamp(2.2rem,4vw,3.4rem)] font-bold leading-none tracking-tight ${tone ?? ""}`}>
                  {value === undefined ? "—" : <CountUp to={value} duration={0.8} />}
                </span>
                <span className="text-sm font-semibold text-on-panel/40">{suffix}</span>
              </dd>
            </div>
          ))}
        </dl>

        {areas.length > 0 && (
          <div className="mt-8" aria-label="Progress by requirement area">
            <div className="flex h-2.5 gap-1">
              {areas.map((a) => (
                <div
                  key={a.area}
                  className="relative overflow-hidden bg-on-panel/12"
                  style={{ width: `${(a.required / totalRequired) * 100}%` }}
                  title={`${a.area}: ${a.earned}/${a.required} SCH`}
                >
                  <div
                    className="h-full bg-on-panel transition-[width] duration-700 ease-out"
                    style={{ width: `${(a.earned / a.required) * 100}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-1">
              {areas.map((a) => (
                <p
                  key={a.area}
                  className="truncate text-[10px] font-bold uppercase tracking-[0.12em] text-on-panel/45"
                  style={{ width: `${(a.required / totalRequired) * 100}%` }}
                >
                  {a.tag} <span className="font-semibold text-on-panel/30">{a.earned}/{a.required}</span>
                </p>
              ))}
            </div>
          </div>
        )}
        {props.error && <p className="mt-4 text-sm text-danger-line">{props.error.message}</p>}
      </div>
    </section>
  );
}
