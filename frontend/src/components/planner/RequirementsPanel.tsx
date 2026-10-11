import type { GroupStatus } from "@/lib/audit";

export default function RequirementsPanel({ groups }: { groups: GroupStatus[] }) {
  const areas = [...new Set(groups.map((g) => g.area))];

  return (
    <section className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">Requirements</h2>
      {areas.map((area) => (
        <div key={area} className="mt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{area}</h3>
          <ul className="mt-2 flex flex-col gap-2.5">
            {groups
              .filter((g) => g.area === area)
              .map((g) => (
                <Group key={g.id} group={g} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Group({ group: g }: { group: GroupStatus }) {
  const pct = g.required_credits
    ? Math.min(100, Math.round((g.earned_credits / g.required_credits) * 100))
    : 100;
  return (
    <li title={g.note ?? undefined}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className={g.satisfied ? "" : "font-medium"}>
          {g.satisfied ? "✓ " : ""}
          {g.name}
        </span>
        <span className="tabular-nums text-muted">
          {g.earned_credits}/{g.required_credits}
        </span>
      </div>
      <div
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-background"
        role="progressbar"
        aria-label={g.name}
        aria-valuenow={g.earned_credits}
        aria-valuemax={g.required_credits}
      >
        <div
          className={`h-full rounded-full ${g.satisfied ? "bg-accent" : "bg-warning"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {!g.satisfied && g.missing.length > 0 && (
        <p className="mt-1 font-mono text-[11px] text-muted">
          Missing: {g.missing.slice(0, 6).join(", ")}
          {g.missing.length > 6 ? ` +${g.missing.length - 6}` : ""}
        </p>
      )}
    </li>
  );
}
