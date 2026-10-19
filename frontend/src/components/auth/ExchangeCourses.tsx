"use client";

// The student's courses taken on exchange, what each counts as at AUI, and whether their mentor
// has checked that match (A56). Added at transcript import or here by hand; saved in the plan.

import { useEffect, useState } from "react";

import { getCatalogs, getCourses, type Course, type Term } from "@/lib/audit";
import { withEdition } from "@/lib/catalog";
import {
  countsAs,
  describeCountsAs,
  exchangeEntries,
  exchangeKey,
  placeExchange,
  removeExchange,
  statusOf,
  type ExchangeEntry,
} from "@/lib/exchange";
import { termLabel } from "@/lib/plan";
import type { Saved } from "@/lib/storage";
import {
  getMyMentor,
  getPlan,
  listMyApprovals,
  listPlans,
  replacePlan,
  type Approval,
  type SavedPlanRecord,
} from "@/lib/users";

interface Loaded {
  record: SavedPlanRecord<Saved> | null;
  catalog: Map<string, Course>;
  approvals: Approval[];
  hasMentor: boolean;
}

interface Draft {
  code: string;
  title: string;
  school: string;
  term: Term;
  year: string;
  credits: string;
  counts: "free" | "minor" | "course";
  course: string; // the AUI course, when `counts` is "course"
}

const blank = (school = ""): Draft => ({
  code: "",
  title: "",
  school,
  term: "spring",
  year: String(new Date().getFullYear()),
  credits: "3",
  counts: "free",
  course: "",
});

const fromEntry = (c: ExchangeEntry): Draft => {
  const v = countsAs(c);
  return {
    code: c.exchange.code,
    title: c.exchange.title,
    school: c.exchange.school,
    term: c.term ?? "spring",
    year: String(c.year ?? new Date().getFullYear()),
    credits: String(c.exchange.credits || 3),
    counts: v === "free" || v === "minor" ? v : "course",
    course: v === "free" || v === "minor" ? "" : v,
  };
};

async function load(token: string): Promise<Loaded> {
  const [plans, approvals, mentor, catalogs] = await Promise.all([
    listPlans(token),
    listMyApprovals(token),
    getMyMentor(token).catch(() => null),
    getCatalogs().catch(() => undefined),
  ]);
  const record = plans[0] ? await getPlan<Saved>(token, plans[0].id) : null;
  const plan = record?.data?.plan;
  const edition = plan ? withEdition(plan, record.data.start, catalogs).catalog_year : undefined;
  const courses = plan ? await getCourses(edition) : [];
  return { record, catalog: new Map(courses.map((c) => [c.code, c])), approvals, hasMentor: !!mentor };
}

export default function ExchangeCourses({ token }: { token: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // key of the course being changed
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    load(token)
      .then((d) => live && setData(d))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const plan = data?.record?.data?.plan;
  const entries = plan ? exchangeEntries(plan) : [];
  const title = (code: string) => data?.catalog.get(code)?.title;

  const save = async (next: NonNullable<typeof plan>) => {
    if (!data?.record) return;
    setSaving(true);
    setError(null);
    try {
      const { record } = data;
      const saved = await replacePlan(token, record.id, record.name, { ...record.data, plan: next });
      setData({ ...data, record: saved });
      setDraft(null);
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !draft || !data) return;
    const year = Number(draft.year);
    const credits = Number(draft.credits);
    if (!draft.code.trim() || !Number.isInteger(year) || year < 2000 || !(credits > 0)) {
      setError("Fill in the course code, a semester and its credits.");
      return;
    }
    const placed = placeExchange(
      plan,
      {
        origin: {
          code: draft.code.replace(/\s+/g, "").toUpperCase(),
          title: draft.title.trim(),
          school: draft.school.trim(),
          credits,
        },
        term: draft.term,
        year,
        countsAs: draft.counts === "course" ? draft.course : draft.counts,
      },
      new Set(data.catalog.keys()),
      editing ?? undefined,
    );
    if ("error" in placed) setError(placed.error);
    else void save(placed.plan);
  };

  const field = <K extends keyof Draft>(k: K) => ({
    value: draft?.[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((d) => (d ? { ...d, [k]: e.target.value } : d)),
  });

  return (
    <section aria-labelledby="exchange-h" className="card p-6 md:col-span-2 md:p-8">
      <h2 id="exchange-h" className="eyebrow">Exchange courses</h2>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-mute">
        Courses you took at a partner university, and what each counts as at AUI, as on your approved
        course list. Your mentor checks each one.
      </p>

      {data === null && !error && <p className="mt-5 text-sm text-mute">Loading…</p>}
      {data && !plan && (
        <p className="mt-5 text-sm text-mute">
          Open the planner and choose your program first; exchange courses are saved with your plan.
        </p>
      )}

      {entries.length > 0 && (
        <ul className="mt-5 border-t border-line" aria-label="Exchange courses">
          {entries.map((c) => {
            const key = exchangeKey(c);
            const status = statusOf(c, data?.approvals ?? []);
            return (
              <li key={key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3">
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-semibold">{c.exchange.code}</span>
                    {c.exchange.title ? ` · ${c.exchange.title}` : ""}
                  </p>
                  <p className="text-xs text-mute">
                    {[c.exchange.school, c.term && c.year ? termLabel({ term: c.term, year: c.year }) : "", `${c.exchange.credits} SCH`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <p className="text-sm">
                  <span className="text-mute">Counts as </span>
                  {describeCountsAs(countsAs(c), title)}
                </p>
                <div className="flex items-center gap-3">
                  {status.approved ? (
                    <span className="rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-[12px] font-medium text-ok">
                      Approved by {status.by} · {new Date(status.at).toLocaleDateString()}
                    </span>
                  ) : (
                    <span className="rounded-full border border-warn-line bg-warn-soft px-2.5 py-0.5 text-[12px] font-medium text-warn">
                      Pending mentor check
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn px-2.5 py-1 text-xs"
                    disabled={saving}
                    onClick={() => {
                      setError(null);
                      setEditing(key);
                      setDraft(fromEntry(c));
                    }}
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    className="btn px-2.5 py-1 text-xs"
                    disabled={saving}
                    onClick={() => plan && void save(removeExchange(plan, key))}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {entries.some((c) => !statusOf(c, data?.approvals ?? []).approved) && data && !data.hasMentor && (
        <p className="mt-3 text-xs text-mute">Choose your mentor above so they can check these.</p>
      )}

      {plan && !draft && (
        <button
          type="button"
          className="btn mt-5"
          onClick={() => {
            setError(null);
            setEditing(null);
            setDraft(blank(entries.at(-1)?.exchange.school));
          }}
        >
          Add an exchange course
        </button>
      )}

      {plan && draft && (
        <form onSubmit={submit} className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Exchange course">
          <datalist id="exchange-aui-courses">
            {[...(data?.catalog.values() ?? [])].map((c) => (
              <option key={c.code} value={c.code}>
                {c.title}
              </option>
            ))}
          </datalist>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Course code</span>
            <input className="field" required maxLength={16} placeholder="e.g. JPN 1320" {...field("code")} />
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-1 lg:col-span-2">
            <span className="eyebrow">Title</span>
            <input className="field" maxLength={120} {...field("title")} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Credits (SCH)</span>
            <input className="field" inputMode="decimal" maxLength={4} {...field("credits")} />
          </label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">
            <span className="eyebrow">Partner university</span>
            <input className="field" maxLength={120} {...field("school")} />
          </label>
          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1.5">
              <span className="eyebrow">Semester</span>
              <select className="field" {...field("term")}>
                <option value="spring">Spring</option>
                <option value="summer">Summer</option>
                <option value="fall">Fall</option>
              </select>
            </label>
            <label className="flex w-24 flex-col gap-1.5">
              <span className="eyebrow">Year</span>
              <input className="field" inputMode="numeric" maxLength={4} {...field("year")} />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Counts as</span>
            <select className="field" {...field("counts")}>
              <option value="free">Free elective</option>
              <option value="minor">Minor course</option>
              <option value="course">An AUI course…</option>
            </select>
          </label>
          {draft.counts === "course" && (
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">AUI course</span>
              <input className="field" list="exchange-aui-courses" required placeholder="e.g. CSC 3374" {...field("course")} />
            </label>
          )}
          <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {editing ? "Save changes" : "Add course"}
            </button>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => {
                setDraft(null);
                setEditing(null);
                setError(null);
              }}
            >
              Cancel
            </button>
            {editing && (
              <span className="text-xs text-mute">Changing what it counts as sends it back to your mentor.</span>
            )}
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
