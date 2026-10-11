import type { GroupStatus } from "@/lib/audit";

export default function RequirementsPanel({ groups }: { groups?: GroupStatus[] }) {
  if (!groups) return <p className="p-5 text-sm text-mute">Loading…</p>;
  const areas = [...new Set(groups.map((g) => g.area))];

  return (
    <div className="overflow-y-auto px-5 pb-5" data-lenis-prevent>
      {areas.map((area) => (
        <div key={area} className="pt-5">
          <h3 className="eyebrow">{area}</h3>
          <ul className="mt-3 flex flex-col gap-3.5">
            {groups
              .filter((g) => g.area === area)
              .map((g) => (
                <Group key={g.id} group={g} />
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Group({ group: g }: { group: GroupStatus }) {
  const pct = g.required_credits
    ? Math.min(100, Math.round((g.earned_credits / g.required_credits) * 100))
    : 100;
  return (
    <li title={g.note ?? undefined}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className={g.satisfied ? "text-ok" : "font-semibold"}>
          {g.satisfied && <span aria-hidden>✓ </span>}
          {g.name}
        </span>
        <span className="text-xs tabular-nums text-mute">
          {g.earned_credits}/{g.required_credits}
        </span>
      </div>
      <div
        className="mt-1.5 h-1 bg-line"
        role="progressbar"
        aria-label={g.name}
        aria-valuenow={g.earned_credits}
        aria-valuemax={g.required_credits}
      >
        <div className={`h-full ${g.satisfied ? "bg-ok" : "bg-ink"}`} style={{ width: `${pct}%` }} />
      </div>
      {!g.satisfied && g.missing.length > 0 && (
        <p className="mt-1.5 text-[11px] tracking-wide text-mute">
          Missing {g.missing.slice(0, 6).join(", ")}
          {g.missing.length > 6 ? ` +${g.missing.length - 6}` : ""}
        </p>
      )}
    </li>
  );
}
