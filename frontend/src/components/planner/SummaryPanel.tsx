import type { ValidationResult } from "@/lib/audit";

interface Props {
  result?: ValidationResult;
  minCredits?: number;
  checking: boolean;
  error: Error | null;
}

export default function SummaryPanel({ result, minCredits, checking, error }: Props) {
  const errors = result?.issues.filter((i) => i.severity === "error") ?? [];
  const warnings = result?.issues.filter((i) => i.severity === "warning") ?? [];
  // Course issues are shown on their cards and unmet requirements in the Requirements
  // panel; list the rest here (load problems, missing specialization, ...).
  const progress = new Set(["REQUIREMENT_UNMET", "CREDITS_SHORT"]);
  const general = (result?.issues ?? []).filter(
    (i) => !i.course && i.severity !== "info" && !progress.has(i.code),
  );
  const unmet = result?.requirements.filter((g) => !g.satisfied).length ?? 0;

  return (
    <section className="rounded-lg border border-border bg-surface p-4" aria-live="polite">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Audit</h2>
        <span className="text-xs text-muted">{checking ? "Checking…" : ""}</span>
      </div>

      {error && <p className="mt-2 text-sm text-danger">{error.message}</p>}

      {result && (
        <>
          <p
            className={`mt-3 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
              result.valid ? "bg-accent-soft text-accent" : "bg-danger-soft text-danger"
            }`}
          >
            {result.valid ? "Plan is valid" : "Plan has problems"}
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Stat label="Credits" value={`${result.total_credits}${minCredits ? ` / ${minCredits}` : ""}`} />
            <Stat label="Errors" value={errors.length} tone={errors.length ? "text-danger" : ""} />
            <Stat label="Warnings" value={warnings.length} tone={warnings.length ? "text-warning" : ""} />
          </dl>
          {unmet > 0 && (
            <p className="mt-3 text-xs text-muted">
              {unmet} requirement{unmet > 1 ? "s" : ""} not covered yet; see Requirements below.
            </p>
          )}
          {general.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5 text-xs">
              {general.map((i, n) => (
                <li key={n} className={i.severity === "error" ? "text-danger" : "text-warning"}>
                  {i.term && <span className="font-medium">{i.term}: </span>}
                  {i.message}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-md bg-background px-2 py-1.5">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className={`text-sm font-semibold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}
