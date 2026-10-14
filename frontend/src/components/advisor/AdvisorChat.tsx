"use client";

// The Advisor page: a conversation about the student's plan and worries. Answers come from
// the Recommendations service (/chat), grounded in the student's plan as the audit engine
// checks it and in the catalog text; the student can share the conversation with their
// mentor, who sees it on the mentor dashboard.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";
import { chat, type ChatMessage, type ChatResult } from "@/lib/recommendations";
import { useStudentPlan } from "@/lib/useStudentPlan";
import { shareConcern, UsersError } from "@/lib/users";

type Turn = ChatMessage & { result?: ChatResult };

const STARTERS = [
  "I’m worried I might fail a course this semester. What happens to my plan?",
  "Am I on track to graduate on time?",
  "My next semester feels too heavy. What can I do?",
];

function Answer({ turn }: { turn: Turn }) {
  const r = turn.result;
  return (
    <div className="card max-w-[46rem] px-5 py-4">
      <p className="whitespace-pre-line text-[15px] leading-relaxed">{turn.content}</p>
      {r && r.facts.length > 0 && (
        <div className="mt-4 rounded-[var(--radius-ctl)] border-l-2 border-ink/30 bg-paper px-4 py-3 text-sm">
          <p className="eyebrow">Lumen checked your plan</p>
          {r.facts.map((f) => (
            <p key={f} className="mt-1 leading-relaxed">
              {f}
            </p>
          ))}
        </div>
      )}
      {r && r.sources.length > 0 && (
        <p className="mt-3 text-[13px] text-mute">
          From the catalog:{" "}
          {r.sources.map((s, i) => (
            <span key={s.code}>
              {i > 0 && ", "}
              {s.code} {s.title}, p. {s.page}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function Share({ turns }: { turns: Turn[] }) {
  const { status, user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" } | { kind: "done"; mentor: string } | { kind: "error"; text: string; noMentor?: boolean }>({ kind: "idle" });

  if (status === "loading" || user?.role === "mentor") return null;
  if (!token)
    return (
      <p className="text-sm text-mute">
        <Link href="/login" className="font-medium text-ink underline underline-offset-4">
          Sign in
        </Link>{" "}
        to share this conversation with your mentor.
      </p>
    );
  if (state.kind === "done")
    return (
      <p role="status" className="text-sm">
        Shared with {state.mentor}. They will see it on their dashboard.
      </p>
    );
  if (!open)
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Share with my mentor
      </button>
    );

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ kind: "sending" });
    try {
      const messages = turns.map(({ role, content }) => ({ role, content }));
      const concern = await shareConcern(token, messages, note);
      setState({ kind: "done", mentor: concern.mentor_name });
    } catch (err) {
      const noMentor = err instanceof UsersError && err.status === 409;
      setState({ kind: "error", text: (err as Error).message, noMentor });
    }
  };

  return (
    <form onSubmit={send} className="card flex max-w-[46rem] flex-col gap-3 p-5">
      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">Anything to add for your mentor? (optional)</span>
        <textarea
          className="field min-h-20"
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Can we meet this week?"
        />
      </label>
      <p className="text-[13px] text-mute">Your mentor will see this whole conversation.</p>
      {state.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {state.text}
          {state.noMentor && (
            <>
              {" "}
              <Link href="/profile" className="font-medium underline underline-offset-4">
                Choose your mentor
              </Link>
            </>
          )}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Sharing…" : "Share"}
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function AdvisorChat() {
  const studentPlan = useStudentPlan();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // An empty plan tells the advisor nothing; it then answers from the catalog only.
  const plan = studentPlan.status === "ready" && studentPlan.hasContent ? studentPlan.plan : null;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [turns, busy]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || busy) return;
    const next: Turn[] = [...turns, { role: "student", content }];
    setTurns(next);
    setDraft("");
    setError(null);
    setBusy(true);
    try {
      const result = await chat(
        plan,
        next.map(({ role, content: c }) => ({ role, content: c })),
      );
      setTurns([...next, { role: "advisor", content: result.reply, result }]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const answered = turns.some((t) => t.role === "advisor");

  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col px-5 py-14 md:px-8 md:py-16">
      <p className="eyebrow">Advisor</p>
      <h1 className="mt-3 font-display text-[clamp(2.2rem,5vw,3.5rem)] font-semibold leading-[1.05] tracking-[-0.025em]">
        Talk about your plan
      </h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-mute">
        Ask about a course you’re worried about, your workload or graduating on time. Answers use
        your plan and the AUI catalog. For university rules such as retakes, your mentor or an
        official advisor has the final word.
      </p>
      <p className="mt-3 text-sm text-mute" aria-live="polite">
        {studentPlan.status === "loading"
          ? "Loading your plan…"
          : plan
            ? `Using your plan: ${plan.program}${plan.specialization ? `, ${plan.specialization}` : ""}, ${plan.terms.length} ${plan.terms.length === 1 ? "semester" : "semesters"} planned.`
            : "No plan yet, so answers use the catalog only. "}
        {studentPlan.status === "ready" && !plan && (
          <Link href="/planner" className="font-medium text-ink underline underline-offset-4">
            Build your plan
          </Link>
        )}
      </p>

      <section aria-label="Conversation" className="mt-10 flex flex-col gap-4 border-t border-line pt-8" data-lenis-prevent>
        {turns.length === 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-mute">Start with your own words, or one of these:</p>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button key={s} type="button" className="btn text-left" onClick={() => setDraft(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "student" ? (
            <div key={i} className="ml-auto max-w-[36rem] rounded-[var(--radius-card)] bg-ink px-5 py-3 text-[15px] leading-relaxed text-paper">
              <span className="sr-only">You: </span>
              {t.content}
            </div>
          ) : (
            <div key={i} aria-label="Advisor's answer">
              <Answer turn={t} />
            </div>
          ),
        )}
        {busy && (
          <p className="text-sm text-mute" role="status">
            The advisor is thinking… this can take about ten seconds.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}
        <div ref={end} />
      </section>

      <form
        className="mt-6 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <label htmlFor="advisor-message" className="sr-only">
          Your message
        </label>
        <textarea
          id="advisor-message"
          className="field min-h-24 text-[15px]"
          maxLength={2000}
          placeholder="Write what’s on your mind…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[13px] text-mute">Enter to send, Shift+Enter for a new line</span>
          <div className="flex gap-2">
            {turns.length > 0 && (
              <button type="button" className="btn" disabled={busy} onClick={() => setTurns([])}>
                New conversation
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>
              Send
            </button>
          </div>
        </div>
      </form>

      {answered && !busy && (
        <div className="mt-10 border-t border-line pt-6">
          <Share key={turns.length} turns={turns} />
        </div>
      )}
    </main>
  );
}
