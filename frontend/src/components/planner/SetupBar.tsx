import type { Plan, Term, TermRef } from "@/lib/audit";

// Placement keys used by data/catalog/bscsc.yaml prerequisites.
const PLACEMENTS = [
  { key: "FAS0210_WAIVED", label: "FAS 0210 waived" },
  { key: "FRN3210_ELIGIBLE", label: "Placed into FRN 3210" },
  { key: "FRN_EXEMPT", label: "French exempt" },
];

const TERMS: Term[] = ["spring", "summer", "fall"];

interface Props {
  plan: Plan;
  specializations: { code: string; title: string }[];
  start: TermRef;
  allowSummer: boolean;
  busy: boolean;
  onPlanChange: (plan: Plan) => void;
  onStartChange: (start: TermRef) => void;
  onAllowSummerChange: (allow: boolean) => void;
  onGenerate: () => void;
  onRepair: () => void;
  onAddTerm: () => void;
  onClear: () => void;
}

const field = "rounded-md border border-border bg-surface px-2 py-1 text-sm";
const button =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-background disabled:opacity-50";

export default function SetupBar(props: Props) {
  const { plan, start } = props;
  const placements = plan.placements ?? [];

  const togglePlacement = (key: string, on: boolean) =>
    props.onPlanChange({
      ...plan,
      placements: on ? [...placements, key] : placements.filter((p) => p !== key),
    });

  return (
    <div className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-end gap-x-6 gap-y-3 px-4 py-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Specialization
          <select
            className={field}
            value={plan.specialization ?? ""}
            onChange={(e) =>
              props.onPlanChange({ ...plan, specialization: e.target.value || null })
            }
          >
            <option value="">None yet</option>
            {props.specializations.map((s) => (
              <option key={s.code} value={s.code}>
                {s.title}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="flex flex-col gap-1 text-xs text-muted">
          <legend className="mb-1">Placements</legend>
          <div className="flex flex-wrap gap-3 text-sm text-foreground">
            {PLACEMENTS.map((p) => (
              <label key={p.key} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="accent-accent"
                  checked={placements.includes(p.key)}
                  onChange={(e) => togglePlacement(p.key, e.target.checked)}
                />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-1 text-xs text-muted">
          <legend className="mb-1">First term</legend>
          <div className="flex gap-2">
            <select
              aria-label="First term"
              className={field}
              value={start.term}
              onChange={(e) => props.onStartChange({ ...start, term: e.target.value as Term })}
            >
              {TERMS.map((t) => (
                <option key={t} value={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
            <input
              aria-label="First year"
              type="number"
              className={`${field} w-20`}
              value={start.year}
              min={2000}
              max={2100}
              onChange={(e) => props.onStartChange({ ...start, year: Number(e.target.value) })}
            />
          </div>
        </fieldset>

        <label className="flex items-center gap-1.5 pb-1 text-sm">
          <input
            type="checkbox"
            className="accent-accent"
            checked={props.allowSummer}
            onChange={(e) => props.onAllowSummerChange(e.target.checked)}
          />
          Summer terms
        </label>

        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-surface hover:opacity-90 disabled:opacity-50"
            disabled={props.busy}
            onClick={props.onGenerate}
          >
            {props.busy ? "Solving…" : "Generate plan"}
          </button>
          <button
            type="button"
            className={button}
            disabled={props.busy || plan.terms.length === 0}
            onClick={props.onRepair}
            title="Fix and complete the current plan, moving as little as possible"
          >
            Repair
          </button>
          <button type="button" className={button} onClick={props.onAddTerm}>
            Add term
          </button>
          <button
            type="button"
            className={button}
            disabled={plan.terms.length === 0}
            onClick={props.onClear}
          >
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
