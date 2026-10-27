import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import type { Plan, PlannedTerm } from "@/lib/audit";
import { termKey, termLabel } from "@/lib/plan";
import { advise, type AdviseResult, type Recommendation } from "@/lib/recommendations";
import { EclipseButton } from "@/components/ui/EclipseButton";

interface Props {
  plan: Plan;
  semesters: PlannedTerm[];
  targetKey: string | null;
  onTargetChange: (key: string) => void;
  onAdd: (codes: string[]) => void;
}

// Suggestions from the Recommendations service for one semester. Only courses the audit
// engine says are ready are ever offered; each one cites the catalog page it comes from.
export default function AdvisorPanel({ plan, semesters, targetKey, onTargetChange, onAdd }: Props) {
  const [question, setQuestion] = useState("");
  const target = semesters.find((t) => termKey(t) === targetKey);

  const ask = useMutation<AdviseResult, Error, void>({
    mutationFn: () => advise(plan, { term: target!.term, year: target!.year }, question),
  });

  if (semesters.length === 0) {
    return <p className="p-5 text-sm text-mute">Add a semester to get course suggestions.</p>;
  }

  // Suggestions describe the semester they were asked for; changing it makes them stale.
  const result = ask.data?.term === (target ? termLabel(target) : null) ? ask.data : undefined;

  return (
    <section aria-label="Ask Lumen" className="flex min-h-0 flex-1 flex-col">
      <form
        className="space-y-3 border-b border-line p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (target) ask.mutate();
        }}
      >
        <p className="text-sm text-mute">Describe the student’s interests; Lumen suggests what fits.</p>
        <select
          aria-label="Suggest for"
          className="field w-full font-semibold"
          value={targetKey ?? ""}
          onChange={(e) => onTargetChange(e.target.value)}
        >
          {semesters.map((t) => (
            <option key={termKey(t)} value={termKey(t)}>
              {termLabel(t)}
            </option>
          ))}
        </select>
        <input
          aria-label="Interests"
          placeholder="e.g. databases, security, data…"
          maxLength={500}
          className="field w-full text-sm"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <EclipseButton type="submit" disabled={!target || ask.isPending}>
          {ask.isPending ? "Thinking…" : "Get suggestions"}
        </EclipseButton>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-5" data-lenis-prevent>
        {ask.isError && (
          <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            {ask.error.message}
          </p>
        )}
        {!result && !ask.isPending && !ask.isError && (
          <p className="text-sm text-mute">Suggestions appear here, each with the catalog page it comes from.</p>
        )}
        {result && (
          <Results
            result={result}
            planned={new Set(target?.courses ?? [])}
            target={target ? termLabel(target) : ""}
            onAdd={onAdd}
          />
        )}
      </div>
    </section>
  );
}

function Results({
  result,
  planned,
  target,
  onAdd,
}: {
  result: AdviseResult;
  planned: Set<string>;
  target: string;
  onAdd: (codes: string[]) => void;
}) {
  return (
    <div className="space-y-4">
      {result.message && <p className="text-sm text-mute">{result.message}</p>}
      {result.summary && <p className="text-sm leading-relaxed">{result.summary}</p>}
      {result.recommendations.length > 0 && !result.llm_used && (
        <p className="border border-info-line bg-info-soft px-3 py-2 text-xs text-info">
          The AI service couldn’t be reached, so these are ranked by how closely the catalog text
          matches the request.
        </p>
      )}
      <ul className="space-y-3">
        {result.recommendations.map((r) => (
          <Card key={r.code} rec={r} added={planned.has(r.code)} target={target} onAdd={onAdd} />
        ))}
      </ul>
      {result.dropped.length > 0 && (
        <p className="text-xs text-warn">
          Left out after the audit check:{" "}
          {result.dropped.map((d) => `${d.code} (${d.reason})`).join("; ")}
        </p>
      )}
      {result.recommendations.length > 0 && (
        <p className="text-[11px] leading-relaxed text-mute">
          Only courses the audit engine says are ready for {result.term} are suggested. Confirm every plan
          with an official AUI advisor.
        </p>
      )}
    </div>
  );
}

function Card({
  rec: r,
  added,
  target,
  onAdd,
}: {
  rec: Recommendation;
  added: boolean;
  target: string;
  onAdd: (codes: string[]) => void;
}) {
  return (
    <li className="border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-2 text-[11px] tracking-wide text-mute">
        <span className="text-ink">{r.code}</span>
        <span>{r.credits} SCH</span>
      </div>
      <p className="mt-1 font-semibold">{r.title}</p>
      <p className="eyebrow mt-1">{r.area}</p>
      <p className="mt-3 text-sm leading-relaxed">{r.reason}</p>
      {r.take_with.length > 0 && (
        <p className="mt-2 text-xs text-mute">Add together with {r.take_with.join(", ")}.</p>
      )}
      <details className="mt-3 text-xs text-mute">
        <summary className="cursor-pointer font-semibold text-ink">
          {r.source.catalog}, p. {r.source.page}
        </summary>
        <p className="mt-2 leading-relaxed">“{r.source.excerpt}”</p>
      </details>
      <EclipseButton variant="outline" className="mt-4" disabled={added} aria-label={`Add ${r.code} to ${target}`} onClick={() => onAdd([r.code, ...r.take_with])}>
        {added ? "In plan" : `Add to ${target}`}
      </EclipseButton>
    </li>
  );
}
