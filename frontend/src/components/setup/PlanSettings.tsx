"use client";

// The Degree, Schedule and Placements cards with the catalog, program and edition logic around
// them, for the setup page and for Profile's academic information (`SetupBar` draws the cards).

import { useQuery } from "@tanstack/react-query";

import SetupBar from "@/components/planner/SetupBar";
import { getCatalogs, type Plan, type TermRef } from "@/lib/audit";
import { academicYearStart, editionForEntry, planEdition } from "@/lib/catalog";

interface Props {
  plan: Plan;
  start: TermRef;
  allowSummer: boolean;
  onPlan: (update: (p: Plan) => Plan) => void;
  onStart: (start: TermRef) => void;
  onAllowSummer: (allow: boolean) => void;
  onFilled?: (done: boolean) => void;
}

export default function PlanSettings({ plan, start, allowSummer, onPlan, onStart, onAllowSummer, onFilled }: Props) {
  const catalogs = useQuery({ queryKey: ["catalogs"], queryFn: getCatalogs });
  const catalogYear = planEdition(plan, start, catalogs.data);
  const entry = catalogs.data ? editionForEntry(catalogs.data, academicYearStart(start)) : null;
  const edition = catalogs.data?.find((c) => c.year === catalogYear);
  const degree = edition?.degrees.find((d) => d.code === plan.program);

  // As in the planner: a different edition may not have the program (or specialization) chosen.
  const changeCatalog = (year: string) =>
    onPlan((p) => {
      const programs = catalogs.data?.find((c) => c.year === year)?.degrees ?? [];
      const keep = programs.some((d) => d.code === p.program);
      return {
        ...p,
        catalog_year: year,
        program: keep ? p.program : (programs[0]?.code ?? p.program),
        specialization: keep ? p.specialization : null,
      };
    });

  return (
    <SetupBar
      plan={plan}
      catalogs={catalogs.data ?? []}
      catalogYear={catalogYear}
      programs={edition?.degrees ?? []}
      specializationLabel={degree?.specialization_label ?? "Specialization"}
      entryNote={
        plan.catalog_year == null && entry && !entry.exact
          ? `Entry year ${academicYearStart(start)} has no catalog of its own; the ${entry.year} catalog is used.`
          : null
      }
      onCatalogChange={changeCatalog}
      onProgramChange={(code) => onPlan((p) => ({ ...p, program: code, specialization: null, minor: null }))}
      specializations={degree?.specializations ?? []}
      degree={degree}
      start={start}
      allowSummer={allowSummer}
      onPlanChange={(next) => onPlan(() => next)}
      onStartChange={onStart}
      onAllowSummerChange={onAllowSummer}
      onFilled={onFilled}
    />
  );
}
