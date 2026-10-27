import type { GroupStatus } from "@/lib/audit";
import { areaTag, categoryChips, NONE } from "@/lib/areas";

// The plan's categories as chips (user's pick, 2026-10-27): choose one to light up its courses in
// every semester and dim the rest. `extra` counts courses that count toward no requirement.
export default function CategoryBar({
  groups,
  extra,
  focus,
  onFocus,
}: {
  groups: GroupStatus[];
  extra: number;
  focus: string | null;
  onFocus: (area: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-5" role="group" aria-label="Show courses by category">
      <span className="mr-1 text-xs text-mute">Categories</span>
      {categoryChips(groups, extra).map(({ area, count }) => (
        <button
          key={area}
          type="button"
          aria-pressed={focus === area}
          onClick={() => onFocus(focus === area ? null : area)}
          className={`rounded-full border px-3 py-1 text-xs transition-transform active:scale-[0.97] ${
            focus === area ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink/50"
          }`}
        >
          <span className="font-bold tracking-[0.06em]">{area === NONE ? NONE : areaTag(area)}</span>
          <span className="ml-1.5">{area === NONE ? "Counts toward nothing" : area}</span>
          <span className="ml-1.5 tabular-nums opacity-70">{count}</span>
        </button>
      ))}
    </div>
  );
}
