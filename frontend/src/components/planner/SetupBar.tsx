import { useEffect, useState } from "react";

import type { Catalog, Degree, Plan, Term, TermRef } from "@/lib/audit";
import { describeEdition } from "@/lib/catalog";
import { allFilled, degreeFilled, placementsFilled, scheduleFilled } from "@/lib/setup";
import { Button } from "@/components/ui/Button";

// Placement keys used by the prerequisites in data/catalog/<edition>/courses.yaml.
const PLACEMENTS = [
  { key: "FAS0210_WAIVED", label: "FAS 0210 waived" },
];

// What the French placement test (TEF) asked the student to take, as the number of French courses
// that lead to FRN 3210. At most one applies; none ticked means no placement yet (all four courses).
const FRENCH = [
  { key: "FRN1308_ELIGIBLE", label: "3 courses: FRN 1308, FRN 2310, FRN 3210" },
  { key: "FRN2310_ELIGIBLE", label: "2 courses: FRN 2310, FRN 3210" },
  { key: "FRN3210_ELIGIBLE", label: "1 course: FRN 3210" },
  { key: "FRN_EXEMPT", label: "None: French exempt" },
];
const FRENCH_KEYS = FRENCH.map((f) => f.key);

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
  onClear?: () => void; // without it (the setup page) there is no footer
  onFilled?: (done: boolean) => void; // whether all three cards are filled in, whenever that changes
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="eyebrow">{text}</span>
      {children}
    </label>
  );
}

// A small mark on each card: a tick once its section is filled in.
function Filled({ on }: { on: boolean }) {
  return (
    <span
      role="img"
      aria-label={on ? "Filled in" : "Not filled in yet"}
      className={`grid size-5 shrink-0 place-items-center rounded-full border text-[11px] leading-none transition-colors duration-300 ${
        on ? "border-ok-line bg-ok-soft text-ok" : "border-line text-transparent"
      }`}
    >
      ✓
    </span>
  );
}

function Card({ title, hint, filled, children }: { title: string; hint?: string; filled: boolean; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col overflow-hidden">
      <header className="flex items-start justify-between gap-3 border-b border-line bg-tint px-4 py-3">
        <div>
          <h4 className="text-sm font-bold">{title}</h4>
          {hint && <p className="mt-0.5 text-xs text-mute">{hint}</p>}
        </div>
        <Filled on={filled} />
      </header>
      <div className="flex flex-1 flex-col gap-4 p-4">{children}</div>
    </section>
  );
}

// The student's setup in three cards: the degree, the schedule, the placements. Each shows a tick once
// it is filled in (lib/setup.ts); `onFilled` reports when all three are. Used by the setup page, and by
// the planner when it is opened with ?testing=1.
export default function SetupBar(props: Props) {
  const { plan, start, onFilled } = props;
  const placements = plan.placements ?? [];
  // Placements are optional, so they count once dealt with: something ticked, or "None of these apply".
  // A plan that already has courses has been through this before.
  const [saidNone, setSaidNone] = useState(() => placements.length === 0 && (plan.terms.length > 0 || (plan.completed?.length ?? 0) > 0));
  const togglePlacement = (key: string, on: boolean) => {
    if (on) setSaidNone(false); // ticking something replaces "None of these apply"
    props.onPlanChange({ ...plan, placements: on ? [...placements, key] : placements.filter((p) => p !== key) });
  };

  // The French placement is one choice: picking one replaces the one before.
  const french = placements.find((p) => FRENCH_KEYS.includes(p)) ?? "";
  const setFrench = (key: string) => {
    if (key) setSaidNone(false);
    props.onPlanChange({ ...plan, placements: [...placements.filter((p) => !FRENCH_KEYS.includes(p)), ...(key ? [key] : [])] });
  };

  const sections = {
    degree: degreeFilled(plan, props.catalogYear, props.degree),
    schedule: scheduleFilled(start),
    placements: placementsFilled(plan, saidNone),
  };
  const done = allFilled(sections);
  useEffect(() => onFilled?.(done), [done, onFilled]);
  const noneApply = saidNone && placements.length === 0;
  const setNone = (on: boolean) => {
    setSaidNone(on);
    if (on && placements.length > 0) props.onPlanChange({ ...plan, placements: [] });
  };

  const hasMinor = (props.degree?.minors.length ?? 0) > 0;
  const hasInternship = Boolean(props.degree?.internship && props.degree.capstone);
  // A checkbox drawn as a field, so it lines up with the dropdowns around it.
  const box = (checked: boolean, label: string, onChange: (on: boolean) => void) => (
    <label key={label} className="field flex cursor-pointer items-center gap-2.5">
      <input type="checkbox" className="size-4 accent-ink" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Degree" hint="What you are studying and under which catalog." filled={sections.degree}>
          <Label text="Catalog (year entered)">
            <select aria-label="Catalog" className="field w-full" value={props.catalogYear ?? ""} onChange={(e) => props.onCatalogChange(e.target.value)}>
              {props.catalogs.map((c) => (
                <option key={c.year} value={c.year}>
                  {describeEdition(c)}
                </option>
              ))}
            </select>
            {props.entryNote && <p className="mt-1.5 text-[11px] text-warn">{props.entryNote}</p>}
          </Label>
          <Label text="Program">
            <select aria-label="Program" className="field w-full" value={plan.program} onChange={(e) => props.onProgramChange(e.target.value)}>
              {props.programs.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.title}
                </option>
              ))}
            </select>
          </Label>
          <Label text={props.specializationLabel}>
            <select
              aria-label={props.specializationLabel}
              className="field w-full"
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
          </Label>
          {hasMinor && (
            <Label text="Minor">
              <select aria-label="Minor" className="field w-full" value={plan.minor ?? ""} onChange={(e) => props.onPlanChange({ ...plan, minor: e.target.value || null })}>
                <option value="">Not chosen yet</option>
                {props.degree!.minors.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </Card>

        <Card title="Schedule" hint="Where the plan starts and how it runs." filled={sections.schedule}>
          <fieldset className="flex min-w-0 flex-col gap-1.5">
            <legend className="eyebrow mb-1.5">First semester</legend>
            <div className="flex gap-2">
              <select aria-label="First semester" className="field min-w-0 flex-1" value={start.term} onChange={(e) => props.onStartChange({ ...start, term: e.target.value as Term })}>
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
          {hasInternship && (
            <Label text="Internship & capstone">
              <select
                aria-label="Internship and capstone"
                className="field w-full"
                value={plan.internship ?? "separate"}
                onChange={(e) => props.onPlanChange({ ...plan, internship: e.target.value as "separate" | "combined" })}
              >
                <option value="separate">Separate (internship in summer)</option>
                <option value="combined">Combined, 7 SCH (needs approval)</option>
              </select>
            </Label>
          )}
          {box(props.allowSummer, "Allow summer semesters", props.onAllowSummerChange)}
        </Card>

        <Card title="Placements" hint="Tick what applies, choose your French placement, or say none do." filled={sections.placements}>
          {PLACEMENTS.map((p) => box(placements.includes(p.key), p.label, (on) => togglePlacement(p.key, on)))}
          <Label text="French placement">
            <select aria-label="French placement" className="field w-full" value={french} onChange={(e) => setFrench(e.target.value)}>
              <option value="">Not placed yet: 4 courses, FRN 1305 to FRN 3210</option>
              {FRENCH.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-mute">How many French courses the placement test asked you to take.</p>
          </Label>
          {box(noneApply, "None of these apply", setNone)}
        </Card>
      </div>

      {props.onClear && (
        <div className="mt-7 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-mute">Changes are saved as you make them.</p>
          <Button variant="outline" className="self-start whitespace-nowrap sm:self-auto" onClick={props.onClear}>
            Clear the whole plan
          </Button>
        </div>
      )}
    </div>
  );
}
