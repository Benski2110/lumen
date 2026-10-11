import CountUp from "@/components/motion/CountUp";
import type { ValidationResult } from "@/lib/audit";

interface Props {
  result?: ValidationResult;
  minCredits?: number;
  specialization?: string;
  checking: boolean;
  error: Error | null;
}

// The audit at a glance, as a strip of label/value pairs under the page title.
export default function SummaryPanel({ result, minCredits, specialization, checking, error }: Props) {
  const errors = result?.issues.filter((i) => i.severity === "error").length ?? 0;
  const met = result?.requirements.filter((g) => g.satisfied).length ?? 0;
  // Course issues show on their cards and unmet requirements in the Requirements tab;
  // list the rest here (load problems, missing specialization, ...).
  const progress = new Set(["REQUIREMENT_UNMET", "CREDITS_SHORT"]);
  const general = (result?.issues ?? []).filter(
    (i) => !i.course && i.severity !== "info" && !progress.has(i.code),
  );

  const stats: [string, React.ReactNode, string?][] = [
    ["Program", "BSCSC"],
    ["Specialization", specialization ?? "—"],
    [
      "Credits",
      result ? (
        <>
          <CountUp to={result.total_credits} duration={0.6} /> / {minCredits ?? 134} SCH
        </>
      ) : (
        "—"
      ),
    ],
    ["Requirements", result ? `${met} of ${result.requirements.length} met` : "—"],
    [
      "Status",
      result ? (errors ? `${errors} problem${errors > 1 ? "s" : ""}` : "No problems") : "—",
      errors ? "text-danger" : result ? "text-ok" : "",
    ],
  ];

  return (
    <section aria-live="polite">
      <div className="grid grid-cols-2 gap-4 border-y border-line py-5 md:grid-cols-5">
        {stats.map(([label, value, tone]) => (
          <div key={label}>
            <p className="eyebrow">{label}</p>
            <p className={`mt-1 text-sm font-semibold ${tone ?? ""}`}>{value}</p>
          </div>
        ))}
      </div>
      {(error || checking || general.length > 0) && (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-xs">
          {error && <span className="text-danger">{error.message}</span>}
          {general.map((i, n) => (
            <span key={n} className={i.severity === "error" ? "text-danger" : "text-warn"}>
              {i.term && <strong>{i.term}: </strong>}
              {i.message}
            </span>
          ))}
          <span className="ml-auto text-mute">{checking ? "Checking…" : ""}</span>
        </div>
      )}
    </section>
  );
}
