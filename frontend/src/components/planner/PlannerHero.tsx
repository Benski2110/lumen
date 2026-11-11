import CountUp from "@/components/motion/CountUp";
import { Enter, Stagger, Words } from "@/components/motion/Enter";
import type { Plan, ValidationResult } from "@/lib/audit";
import { areaTag, byAreaOrder } from "@/lib/areas";
import { termLabel } from "@/lib/plan";
import { Button } from "@/components/ui/Button";

interface Props {
  plan: Plan;
  result?: ValidationResult;
  minCredits?: number;
  specialization?: string;
  checking: boolean;
  error: Error | null;
  busy: boolean;
  fixing: boolean;
  importButton?: React.ReactNode; // "Update transcript", next to the other header buttons
  exportReason: string | null; // why the degree plan cannot be downloaded yet; null when it can
  onExport: () => void;
  onFix: () => void;
  onClear: () => void; // "Clear plan": starts over after a confirmation (for the time being, user's request 2026-11-06)
  review?: React.ReactNode; // the mentor-approval line, for freshmen and sophomores
  nonDegree?: number; // earned credits the degree does not count (FAS 0210): the transcript's earned is Lumen's plus this
  gpa?: number | null; // cumulative GPA so far, already rounded to two decimals; null with no grades
}

// The planner's headline: plan title, big live numbers, progress by requirement area,
// and the main actions, on an inverse panel like the Home page.
export default function PlannerHero(props: Props) {
  const { plan, result, minCredits = 134 } = props;
  const errors = result?.issues.filter((i) => i.severity === "error").length ?? 0;
  const met = result?.requirements.filter((g) => g.satisfied).length ?? 0;
  const first = plan.terms[0];
  const last = plan.terms.findLast((t) => t.courses.length > 0);

  // Earned vs required credits per area of this program, in a fixed order.
  const names = [...new Set((result?.requirements ?? []).map((g) => g.area))].sort(byAreaOrder);
  const areas = names.map((area) => {
    const groups = result?.requirements.filter((g) => g.area === area) ?? [];
    const required = groups.reduce((n, g) => n + g.required_credits, 0);
    const earned = groups.reduce((n, g) => n + Math.min(g.earned_credits, g.required_credits), 0);
    return { area, tag: areaTag(area), required, earned };
  }).filter((a) => a.required > 0);
  const totalRequired = areas.reduce((n, a) => n + a.required, 0) || 1;

  const stats: [string, number | undefined, string, string?, number?][] = [
    [
      "Credits",
      result?.earned_credits,
      // Earned is the big number; what is attempted (taken, under way and planned) is said apart.
      result
        ? [
            `/ ${minCredits}`,
            result.earned_credits !== result.total_credits ? `${result.total_credits} attempted` : "",
            props.nonDegree ? `${result.earned_credits + props.nonDegree} on transcript` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : `/ ${minCredits}`,
    ],
    ["Requirements", result ? met : undefined, `/ ${result?.requirements.length ?? "—"}`],
    ["Problems", result ? errors : undefined, errors ? "to fix" : "none", errors ? "text-danger-line" : ""],
    ["GPA", props.gpa ?? undefined, props.gpa === null || props.gpa === undefined ? "no grades yet" : "cumulative", "", 2],
    ["Semesters", plan.terms.length, last ? `to ${termLabel(last)}` : "planned"],
  ];

  return (
    <section
      className="relative overflow-hidden bg-panel text-on-panel"
      data-status={result ? (errors ? "problems" : "ok") : undefined}
      aria-label="Plan summary"
    >
      <div className="relative mx-auto max-w-[1500px] px-5 pb-8 pt-10 md:px-8 md:pt-12">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <Enter as="p" from="fade" className="text-[13px] font-medium text-on-panel/55">
              Degree planner
            </Enter>
            <Words
              as="h1"
              step={1}
              text={props.specialization ? `${props.specialization} plan` : "Your degree plan"}
              className="mt-2 font-display text-[clamp(2rem,4.2vw,3.25rem)] font-semibold leading-[1.05] tracking-[-0.025em]"
            />
            <Enter as="p" from="fade" step={3} className="mt-4 text-sm text-on-panel/55">
              {first ? `Starts ${termLabel(first)}` : "No semesters yet"}
              {last ? ` · finishes ${termLabel(last)}` : ""}
              {props.checking ? " · checking…" : ""}
            </Enter>
            {props.review}
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2">
            {props.importButton}
            <Button variant="panel" text="Clear plan" onClick={props.onClear} title="Start over: clears the semesters, completed courses and specialization" />
            <Button
              variant="panel"
              text={props.fixing ? "Fixing…" : "Fix problems"}
              disabled={props.busy || plan.terms.length === 0}
              onClick={props.onFix}
              title="Fix prerequisite and load problems, moving as little as possible"
            />
            <Button
              variant="panel"
              text="Download plan"
              // aria-disabled rather than disabled, so the reason in the title still shows on hover.
              aria-disabled={!!props.exportReason}
              onClick={() => !props.exportReason && props.onExport()}
              title={props.exportReason ? `Available once the plan reaches graduation: ${props.exportReason}.` : "Download the degree plan (PDF)"}
            />
          </div>
        </div>

        {/* The numbers rise one after another, each counting up as it arrives. */}
        <Stagger as="dl" from="up" step={4} className="mt-10 grid grid-cols-2 gap-6 border-t border-on-panel/15 pt-6 md:grid-cols-5">
          {stats.map(([label, value, suffix, tone, decimals]) => (
            <div key={label}>
              <dt className="text-[13px] font-medium text-on-panel/55">{label}</dt>
              <dd className="mt-1 flex items-baseline gap-2">
                <span className={`font-display text-[clamp(2rem,3.4vw,2.75rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums ${tone ?? ""}`}>
                  {value === undefined ? "—" : <CountUp to={value} duration={0.8} decimals={decimals} />}
                </span>
                <span className="text-sm text-on-panel/50">{suffix}</span>
              </dd>
            </div>
          ))}
        </Stagger>

        {areas.length > 0 && (
          <div className="mt-8" aria-label="Progress by requirement area">
            <div className="flex h-1.5 gap-1">
              {areas.map((a) => (
                <div
                  key={a.area}
                  className="relative overflow-hidden bg-on-panel/12"
                  style={{ width: `${(a.required / totalRequired) * 100}%` }}
                  title={`${a.area}: ${a.earned}/${a.required} SCH`}
                >
                  <div
                    className="h-full bg-gold transition-[width] duration-700 ease-out"
                    style={{ width: `${(a.earned / a.required) * 100}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-1">
              {areas.map((a) => (
                <p
                  key={a.area}
                  className="truncate text-[11px] font-medium text-on-panel/55"
                  style={{ width: `${(a.required / totalRequired) * 100}%` }}
                >
                  {a.tag} <span className="text-on-panel/40">{a.earned}/{a.required}</span>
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
