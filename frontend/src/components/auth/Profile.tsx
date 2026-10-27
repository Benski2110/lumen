"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/lib/auth";
import { loginHref } from "@/lib/redirect";
import {
  getMyAdvisor,
  listAdvisors,
  setMyAdvisor,
  type Advisor,
  getMyMentor,
  getPlan,
  listMentors,
  listPlans,
  setMyMentor,
  updateMe,
  type Bac,
  type Mentor,
} from "@/lib/users";

import AdvisorStudentsCard from "@/components/advising/AdvisorStudentsCard";
import { Enter, Stagger, Words } from "@/components/motion/Enter";
import { ROLE_LABEL } from "@/components/shell/AccountMenu";

import ExchangeCourses from "./ExchangeCourses";
import { EclipseButton, EclipseLink } from "@/components/ui/EclipseButton";

interface PlanFacts {
  program: string | null;
  specialization: string | null;
  minor: string | null;
  semesters: number;
  courses: number;
  completed: number;
  updated: string;
}

// The saved plan's data is the planner's state ({ plan: { specialization, terms, completed } }).
function summarize(data: unknown, updated: string): PlanFacts {
  const plan = (data as { plan?: Record<string, unknown> } | null)?.plan ?? {};
  const terms = Array.isArray(plan.terms) ? (plan.terms as { courses?: unknown[] }[]) : [];
  return {
    program: typeof plan.program === "string" ? plan.program : null,
    specialization: typeof plan.specialization === "string" ? plan.specialization : null,
    minor: typeof plan.minor === "string" ? plan.minor : null,
    semesters: terms.length,
    courses: terms.reduce((n, t) => n + (t.courses?.length ?? 0), 0),
    completed: Array.isArray(plan.completed) ? plan.completed.length : 0,
    updated,
  };
}

// A student picks their peer mentor from the list; the mentor can then read their plan.
function MentorPicker({ token }: { token: string }) {
  const [mentors, setMentors] = useState<Mentor[] | null>(null);
  const [chosen, setChosen] = useState<string>("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([listMentors(token), getMyMentor(token)])
      .then(([all, mine]) => {
        if (!live) return;
        setMentors(all);
        setChosen(mine?.id ?? "");
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const choose = async (id: string) => {
    setChosen(id);
    setError(null);
    setState("saving");
    try {
      await setMyMentor(token, id || null);
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  };

  return (
    <section aria-labelledby="mentor-h" className="card p-6 md:p-8 md:col-span-2">
      <h2 id="mentor-h" className="eyebrow">Your mentor</h2>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-mute">
        Choose your peer mentor. They can then see your saved plan on their dashboard. You can
        change or remove them at any time.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <select
          aria-label="Choose your mentor"
          className="field min-w-64"
          value={chosen}
          disabled={mentors === null || state === "saving"}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{mentors === null ? "Loading…" : "No mentor"}</option>
          {mentors?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        {state === "saved" && (
          <span role="status" className="text-sm text-mute">
            {chosen ? "Saved. Your mentor can now see your plan." : "Saved. No mentor can see your plan."}
          </span>
        )}
        {mentors?.length === 0 && <span className="text-sm text-mute">No mentors have signed up yet.</span>}
      </div>
      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

// The student names the advisor AUI assigned them; that advisor then sees them (A61).
function AdvisorPicker({ token }: { token: string }) {
  const [advisors, setAdvisors] = useState<Advisor[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([listAdvisors(token), getMyAdvisor(token)])
      .then(([all, mine]) => {
        if (!live) return;
        setAdvisors(all);
        setChosen(mine?.id ?? "");
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [token]);

  const choose = async (id: string) => {
    setChosen(id);
    setError(null);
    setState("saving");
    try {
      await setMyAdvisor(token, id || null);
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  };

  return (
    <section aria-labelledby="advisor-h" className="card p-6 md:p-8">
      <h2 id="advisor-h" className="eyebrow">Your advisor</h2>
      <p className="mt-3 text-sm leading-relaxed text-mute">
        Choose the advisor AUI assigned you. Once your mentor approves your plan, they clear you to register.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <select
          aria-label="Choose your advisor"
          className="field min-w-64"
          value={chosen}
          disabled={advisors === null || state === "saving"}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{advisors === null ? "Loading…" : "No advisor"}</option>
          {advisors?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {state === "saved" && (
          <span role="status" className="text-sm text-mute">
            {chosen ? "Saved. Your advisor can now see your plan." : "Saved. No advisor can see your plan."}
          </span>
        )}
        {advisors?.length === 0 && <span className="text-sm text-mute">No advisors have signed up yet.</span>}
      </div>
      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

const BACS: { value: Bac; label: string; note: string }[] = [
  { value: "moroccan", label: "Moroccan bac", note: "The French requirement applies as in the catalog." },
  {
    value: "french",
    label: "French bac",
    note: "If you entered in Fall 2025 or later, you can replace the French requirement with another language course. Otherwise it applies as in the catalog.",
  },
  {
    value: "international",
    label: "International bac",
    note: "You can replace the French requirement with any language course (French, Spanish, Korean or German).",
  },
];

// The student's baccalaureate decides how the French requirement is met in the planner.
function BacPicker() {
  const { user, token, setUser } = useAuth();
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  if (!user || !token) return null;

  const choose = async (bac: Bac) => {
    setError(null);
    setState("saving");
    try {
      const saved = await updateMe(token, user.name, { bac });
      setUser(saved);
      // An out-of-date users service accepts the request but drops the field.
      if (saved.bac !== bac) throw new Error("Your choice was not saved. The users service may need updating.");
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  };

  const current = BACS.find((b) => b.value === user.bac);
  return (
    <section aria-labelledby="bac-h" className="card p-6 md:p-8 md:col-span-2">
      <h2 id="bac-h" className="eyebrow">Your baccalaureate</h2>
      <div role="radiogroup" aria-labelledby="bac-h" className="mt-5 flex flex-wrap gap-3">
        {BACS.map((b) => (
          <label
            key={b.value}
            className={`btn cursor-pointer ${user.bac === b.value ? "btn-primary" : ""}`}
          >
            <input
              type="radio"
              name="bac"
              className="sr-only"
              checked={user.bac === b.value}
              disabled={state === "saving"}
              onChange={() => choose(b.value)}
            />
            {b.label}
          </label>
        ))}
      </div>
      <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute" role="status">
        {current ? current.note : "Choose one so the planner knows how you meet the French requirement."}
        {state === "saved" && " Saved."}
      </p>
      {error && (
        <p role="alert" className="mt-4 border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

export default function Profile() {
  const { status, user, token, logout, setUser, signedOut } = useAuth();
  const router = useRouter();
  // What has been typed; null until the person edits, so the field follows the saved name.
  const [draft, setDraft] = useState<string | null>(null);
  const [idDraft, setIdDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const [facts, setFacts] = useState<PlanFacts | null | undefined>(undefined);

  // Signing out goes to the sign-in page (the button does it); a visitor who was never signed
  // in is sent there too, to come back here afterwards.
  useEffect(() => {
    if (status === "anonymous" && !signedOut) router.replace(loginHref("/profile"));
  }, [status, signedOut, router]);

  // Advisors plan no degree of their own; their students card takes the saved plan's place.
  const advisor = user?.role === "advisor";
  useEffect(() => {
    if (!token || advisor) return;
    let live = true;
    listPlans(token)
      .then(async ([first]) => {
        if (!first) return null;
        const record = await getPlan(token, first.id);
        return summarize(record.data, record.updated_at);
      })
      .then((f) => live && setFacts(f))
      .catch(() => live && setFacts(null));
    return () => {
      live = false;
    };
  }, [token, advisor]);

  if (!user || !token) return <p className="px-8 py-12 text-sm text-mute">Loading…</p>;
  const name = draft ?? user.name;
  const studentId = idDraft ?? user.student_id ?? "";
  const idValid = studentId.trim() === "" || /^\d{4,10}$/.test(studentId.trim());

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved("saving");
    try {
      const extra = user.role === "student" ? { student_id: studentId.trim() || null } : {};
      setUser(await updateMe(token, name.trim(), extra));
      setDraft(null);
      setIdDraft(null);
      setSaved("done");
    } catch (err) {
      setError((err as Error).message);
      setSaved("idle");
    }
  };

  const unchanged = name.trim() === user.name && studentId.trim() === (user.student_id ?? "");

  return (
    <main className="mx-auto w-full max-w-[1100px] flex-1 px-5 py-16 md:px-8 md:py-20">
      <Enter as="p" className="eyebrow">
        Profile
      </Enter>
      <Words
        as="h1"
        step={1}
        text={user.name}
        className="mt-3 font-display text-[clamp(2.4rem,5.5vw,4.5rem)] font-semibold leading-[1.05] tracking-[-0.025em]"
      />
      <Enter as="p" step={3} className="mt-4 flex items-center gap-3 text-sm text-mute">
        {user.email}
        <span className="rounded-md border border-line px-2 py-0.5 text-[12px] font-medium text-ink">
          {ROLE_LABEL[user.role]}
        </span>
      </Enter>

      <Stagger from="scale" step={4} className="mt-12 grid gap-6 md:grid-cols-2">
        {user.role === "student" && <BacPicker />}
        {user.role === "student" && <MentorPicker token={token} />}
        {user.role === "student" && <AdvisorPicker token={token} />}
        {user.role === "student" && <ExchangeCourses token={token} />}
        {user.role === "mentor" && (
          <section className="flex flex-wrap items-center justify-between gap-4 card p-6 md:col-span-2 md:p-8">
            <p className="text-sm text-mute">Students who choose you as their mentor appear on your dashboard.</p>
            <EclipseLink href="/mentor">
              Open mentor dashboard
            </EclipseLink>
          </section>
        )}
        <section aria-labelledby="account-h" className="card p-6 md:p-8">
          <h2 id="account-h" className="eyebrow">Account</h2>
          <form onSubmit={rename} className="mt-5 flex flex-col gap-5">
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Name</span>
              <input
                className="field"
                required
                maxLength={120}
                value={name}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setSaved("idle");
                }}
              />
            </label>
            {user.role === "student" && (
              <label className="flex flex-col gap-1.5">
                <span className="eyebrow">Student ID</span>
                <input
                  className="field"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="e.g. 112233"
                  aria-invalid={!idValid}
                  value={studentId}
                  onChange={(e) => {
                    setIdDraft(e.target.value);
                    setSaved("idle");
                  }}
                />
                <span className="text-xs text-mute">
                  {idValid ? "Printed on your degree plan; only you and your mentor see it." : "Digits only, as on your AUI card."}
                </span>
              </label>
            )}
            {error && (
              <p role="alert" className="border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex items-center gap-4">
              <EclipseButton type="submit" disabled={unchanged || !name.trim() || !idValid || saved === "saving"}>
                Save
              </EclipseButton>
              {saved === "done" && <span role="status" className="text-xs text-mute">Saved</span>}
            </div>
          </form>
          <EclipseButton variant="outline" className="mt-8" onClick={() => {
              logout();
              router.replace("/login");
            }}>
            Sign out
          </EclipseButton>
        </section>

        {advisor ? (
          <AdvisorStudentsCard token={token} />
        ) : (
          <section aria-labelledby="plan-h" className="card flex flex-col p-6 md:p-8">
            <h2 id="plan-h" className="eyebrow">Saved plan</h2>
            {facts === undefined ? (
              <p className="mt-5 text-sm text-mute">Loading…</p>
            ) : facts === null ? (
              <p className="mt-5 text-sm leading-relaxed text-mute">
                Nothing saved yet. Your plan is saved to this account as you build it in the planner.
              </p>
            ) : (
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5">
                {[
                  ["Major", [facts.program, facts.specialization].filter(Boolean).join(" · ") || "Not chosen"],
                  ["Minor", facts.minor ?? "Not chosen"],
                  ["Semesters planned", String(facts.semesters)],
                  ["Courses planned", String(facts.courses)],
                  ["Courses completed", String(facts.completed)],
                  ["Last saved", new Date(facts.updated).toLocaleString()],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="eyebrow">{label}</dt>
                    <dd className="mt-1.5 text-sm">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="mt-auto pt-8">
              <EclipseLink variant="outline" href="/planner">
                Open planner
              </EclipseLink>
            </div>
          </section>
        )}
      </Stagger>
    </main>
  );
}
