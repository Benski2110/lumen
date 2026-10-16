import type { Catalog, Degree, Plan, Term, TermRef } from "@/lib/audit";
import { describeEdition } from "@/lib/catalog";

// Placement keys used by the prerequisites in data/catalog/<edition>/courses.yaml.
const PLACEMENTS = [
  { key: "FAS0210_WAIVED", label: "FAS 0210 waived" },
  { key: "FRN3210_ELIGIBLE", label: "Placed into FRN 3210" },
  { key: "FRN_EXEMPT", label: "French exempt" },
];

const TERMS: Term[] = ["spring", "summer", "fall"];

interface Props {
  plan: Plan;
  catalogs: Catalog[];
  catalogYear: string | undefined;
  programs: Degree[]; // the degrees of the chosen catalog edition
  specializationLabel: string;
  entryNote: string | null; // why this edition was picked, when the entry year had none of its own
  onCatalogChange: (year: string) => void;
  onProgramChange: (code: string) => void;
  specializations: { code: string; title: string }[];
  degree: Degree | undefined; // the chosen program, for its internship and capstone
  start: TermRef;
  allowSummer: boolean;
  onPlanChange: (plan: Plan) => void;
  onStartChange: (start: TermRef) => void;
  onAllowSummerChange: (allow: boolean) => void;
}

// The student's setup: specialization, placements, where the plan starts.
export default function SetupBar(props: Props) {
  const { plan, start } = props;
  const placements = plan.placements ?? [];

  const togglePlacement = (key: string, on: boolean) =>
    props.onPlanChange({
      ...plan,
      placements: on ? [...placements, key] : placements.filter((p) => p !== key),
    });

  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">Catalog (year entered)</span>
        <select
          aria-label="Catalog"
          className="field min-w-56"
          value={props.catalogYear ?? ""}
          onChange={(e) => props.onCatalogChange(e.target.value)}
        >
          {props.catalogs.map((c) => (
            <option key={c.year} value={c.year}>
              {describeEdition(c)}
            </option>
          ))}
        </select>
        {props.entryNote && <span className="max-w-64 text-[11px] text-warn">{props.entryNote}</span>}
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">Program</span>
        <select
          aria-label="Program"
          className="field min-w-56"
          value={plan.program}
          onChange={(e) => props.onProgramChange(e.target.value)}
        >
          {props.programs.map((d) => (
            <option key={d.code} value={d.code}>
              {d.title}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">{props.specializationLabel}</span>
        <select
          aria-label={props.specializationLabel}
          className="field min-w-56"
          value={plan.specialization ?? ""}
          onChange={(e) => props.onPlanChange({ ...plan, specialization: e.target.value || null })}
        >
          <option value="">Not chosen yet</option>
          {props.specializations.map((s) => (
            <option key={s.code} value={s.code}>
              {s.title}
            </option>
          ))}
        </select>
      </label>

      {(props.degree?.minors.length ?? 0) > 0 && (
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Minor</span>
          <select
            aria-label="Minor"
            className="field min-w-56"
            value={plan.minor ?? ""}
            onChange={(e) => props.onPlanChange({ ...plan, minor: e.target.value || null })}
          >
            <option value="">Not chosen yet</option>
            {props.degree!.minors.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      )}

      {props.degree?.internship && props.degree.capstone && (
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Internship &amp; capstone</span>
          <select
            aria-label="Internship and capstone"
            className="field min-w-56"
            value={plan.internship ?? "separate"}
            onChange={(e) =>
              props.onPlanChange({ ...plan, internship: e.target.value as "separate" | "combined" })
            }
          >
            <option value="separate">Separate (internship in summer)</option>
            <option value="combined">Combined, 7 SCH (needs approval)</option>
          </select>
        </label>
      )}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="eyebrow mb-1.5">Placements</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2 py-1.5 text-sm">
          {PLACEMENTS.map((p) => (
            <label key={p.key} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-ink"
                checked={placements.includes(p.key)}
                onChange={(e) => togglePlacement(p.key, e.target.checked)}
              />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="eyebrow mb-1.5">First semester</legend>
        <div className="flex gap-2">
          <select
            aria-label="First semester"
            className="field"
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
            className="field w-24"
            value={start.year}
            min={2000}
            max={2100}
            onChange={(e) => props.onStartChange({ ...start, year: Number(e.target.value) })}
          />
        </div>
      </fieldset>

      <label className="flex items-center gap-2 py-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={props.allowSummer}
          onChange={(e) => props.onAllowSummerChange(e.target.checked)}
        />
        Summer semesters
      </label>
    </div>
  );
}
