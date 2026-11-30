"use client";

// The Advisor page: a conversation about the student's plan and worries. Answers come from
// the Recommendations service (/chat), grounded in the student's plan as the audit engine
// checks it, the catalog (courses, programs, AUI's academic rules) and the academic calendar;
// the student can share the conversation with their mentor, who sees it on the mentor dashboard.
// Layout (user's pick of three, 2026-10-22): the plan and what Lumen reads beside the chat, with
// React Bits' BlurText greeting, RotatingText topics, SpotlightCard starters and ShinyText while
// Lumen writes.

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Enter, Stagger } from "@/components/motion/Enter";
import BlurText from "@/components/reactbits/BlurText";
import RotatingText from "@/components/reactbits/RotatingText";
import ShinyText from "@/components/reactbits/ShinyText";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import { getDegrees, type Plan } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { chat, type ChatMessage, type ChatResult } from "@/lib/recommendations";
import { prefersReducedMotion } from "@/lib/motion";
import { sourceUrl } from "@/lib/sources";
import { useStudentPlan } from "@/lib/useStudentPlan";
import { shareConcern, UsersError } from "@/lib/users";
import { Button } from "@/components/ui/Button";
import AccountMenu from "@/components/shell/AccountMenu";

type Turn = ChatMessage & { result?: ChatResult };

const STARTERS = [
  { topic: "A course", text: "I’m worried I might fail a course this semester. What happens to my plan?" },
  { topic: "Graduation", text: "Am I on track to graduate on time?" },
  { topic: "Workload", text: "My next semester feels too heavy. What can I do?" },
  { topic: "AUI rules", text: "Can I retake a course to raise my GPA?" },
  { topic: "Deadlines", text: "What’s the last day to drop a course this semester?" },
];

// What the greeting's last words rotate through.
const TOPICS = ["a course you’re worried about", "graduating on time", "your workload", "AUI’s rules", "this semester’s deadlines"];

const PRIVACY = "To write the answer, your plan (never your name or ID) is sent to an AI service, Groq.";

function greeting(name: string | undefined) {
  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${hello}, ${first}.` : `${hello}.`;
}

// "CSC2302 Data Structures, catalog p. 236", "Course Repeat Policy (AUI Academic Catalog 2026,
// p. 105)", "Academic calendar, Fall 2026", "Bachelor of Business Administration (AUI ...)".
function sourceLabel(s: ChatResult["sources"][number]): string {
  if (s.code && s.page) return `${s.code} ${s.title}, catalog p. ${s.page}`;
  if (s.page) return `${s.title}, ${s.document} p. ${s.page}`;
  return s.document && !s.title.startsWith("Academic calendar") ? `${s.title} (${s.document})` : s.title;
}

// ---------- pieces ----------

function Mark({ size = "sm" }: { size?: "sm" | "lg" }) {
  const box = size === "lg" ? "size-12 rounded-[14px] text-xl" : "size-8 rounded-[9px] text-[13px]";
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center bg-panel font-wordmark font-extrabold text-on-panel ${box}`}>
      L
    </span>
  );
}

const CheckIcon = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="mt-[3px] size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 8.5 6.5 12 13 4.5" />
  </svg>
);

const DocIcon = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M4 1.75h5.5L12.5 4.75v9.5h-8.5z" />
    <path d="M9.25 1.75v3.25h3.25" />
  </svg>
);

const ExternalIcon = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 3.5h-3v9h9v-3" />
    <path d="M9 2.75h4.25V7M13.25 2.75 7.5 8.5" />
  </svg>
);

const ArrowUp = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" />
  </svg>
);

// A token's current value ("#5f6f64"): ShinyText needs real colours, and the theme can change.
function token(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function Thinking() {
  const [colors] = useState(() => ({ base: token("--mute"), shine: token("--ink") }));
  return (
    <div role="status" className="advisor-turn flex items-center gap-3.5">
      <Mark />
      <ShinyText text="Lumen is reading your plan…" color={colors.base} shineColor={colors.shine} speed={1.8} className="text-[15px]" />
    </div>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-[1.65]">
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

function Checked({ facts }: { facts: string[] }) {
  if (facts.length === 0) return null;
  return (
    <div className="mt-4 rounded-[var(--radius-ctl)] border border-ok-line bg-ok-soft px-4 py-3 text-sm">
      <p className="text-[12px] font-semibold text-ok">Checked by Lumen against your plan</p>
      <ul className="mt-1.5 space-y-1">
        {facts.map((f) => (
          <li key={f} className="flex gap-2 leading-relaxed text-ink">
            <span className="text-ok">
              <CheckIcon />
            </span>
            {f}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Sources({ sources }: { sources: ChatResult["sources"] }) {
  if (sources.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-[12px] text-mute">Sources</span>
      {sources.map((s) => {
        const key = `${s.document}|${s.code}|${s.title}|${s.page}`;
        const url = sourceUrl(s);
        const chip = "inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] text-mute";
        if (!url) {
          return (
            <span key={key} className={chip}>
              <DocIcon />
              {sourceLabel(s)}
            </span>
          );
        }
        return (
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${sourceLabel(s)} (opens the PDF in a new tab)`}
            className={`${chip} transition-[background-color,border-color,color,transform] duration-150 hover:border-ink/40 hover:bg-paper hover:text-ink active:scale-[0.97]`}
          >
            <DocIcon />
            {sourceLabel(s)}
            <ExternalIcon />
          </a>
        );
      })}
    </div>
  );
}

function AnswerBody({ turn }: { turn: Turn }) {
  return (
    <>
      <Paragraphs text={turn.content} />
      {turn.result && <Checked facts={turn.result.facts} />}
      {turn.result && <Sources sources={turn.result.sources} />}
    </>
  );
}

function StudentBubble({ text, index }: { text: string; index: number }) {
  return (
    <div data-turn={index} className="advisor-turn scroll-mb-44 ml-auto max-w-[34rem] rounded-[20px] rounded-br-[6px] bg-ink px-4 py-2.5 text-[15px] leading-relaxed text-paper">
      <span className="sr-only">You: </span>
      {text}
    </div>
  );
}

function usePlanSummary(plan: Plan | null) {
  const degrees = useQuery({
    queryKey: ["degrees", plan?.catalog_year ?? null],
    queryFn: () => getDegrees(plan?.catalog_year),
    enabled: plan !== null,
  });
  if (!plan) return null;
  const degree = degrees.data?.find((d) => d.code === plan.program);
  const spec = degree?.specializations.find((s) => s.code === plan.specialization)?.title ?? plan.specialization;
  const planned = plan.terms.filter((t) => t.courses.length > 0);
  const last = planned.at(-1);
  return {
    program: degree?.title ?? plan.program,
    short: degree?.title.replace(/^Bachelor of (Science|Arts|Business Administration) in /, "") ?? plan.program,
    spec,
    specLabel: degree?.specialization_label ?? "Specialization",
    semesters: planned.length,
    last: last ? `${last.term[0].toUpperCase()}${last.term.slice(1)} ${last.year}` : null,
    edition: plan.catalog_year ?? "2023-2025",
  };
}

type Summary = ReturnType<typeof usePlanSummary>;

function PlanChip({ summary, loading, app }: { summary: Summary; loading: boolean; app: boolean }) {
  const tone = "border-line bg-card text-mute";
  if (loading) return <span className={`inline-flex rounded-full border px-3 py-1.5 text-[13px] ${tone}`}>Loading your plan…</span>;
  if (!summary)
    return (
      <span className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] ${tone}`}>
        No plan yet, so answers use the catalog only.
        {!app && (
          <Link href="/planner" className="font-semibold text-ink underline underline-offset-4">
            Build your plan
          </Link>
        )}
      </span>
    );
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] ${tone}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-ok" />
      Using your plan: {summary.short}
      {summary.spec ? `, ${summary.spec}` : ""} · {summary.semesters} {summary.semesters === 1 ? "semester" : "semesters"}
    </span>
  );
}

function Composer({
  draft,
  setDraft,
  onSend,
  busy,
  inputRef,
  hint = true,
}: {
  draft: string;
  setDraft: (v: string) => void;
  onSend: () => void;
  busy: boolean;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  hint?: boolean;
}) {
  // The field grows with what is written, up to about eight lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [draft, inputRef]);

  return (
    <form
      className="card flex items-end gap-2 p-2 pl-4 transition-[border-color,box-shadow] duration-150 focus-within:border-ink/40"
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <label htmlFor="advisor-message" className="sr-only">
        Your message
      </label>
      <textarea
        id="advisor-message"
        ref={inputRef}
        rows={1}
        className="block max-h-[220px] min-h-[44px] w-full resize-none bg-transparent py-2.5 text-[15px] leading-relaxed text-ink placeholder:text-mute focus:outline-none"
        maxLength={2000}
        placeholder="Ask about a course, your plan, AUI rules or deadlines…"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        aria-describedby={hint ? "advisor-hint" : undefined}
      />
      <Button type="submit" size="icon" aria-label="Send" className="shrink-0" disabled={busy || !draft.trim()} leftIcon={<ArrowUp />} />
    </form>
  );
}

function Hint() {
  return (
    <p id="advisor-hint" className="mt-2 text-[12px] leading-relaxed text-mute">
      Enter to send, Shift+Enter for a new line. {PRIVACY}
    </p>
  );
}

function Share({ turns, app }: { turns: Turn[]; app: boolean }) {
  const { status, user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" } | { kind: "done"; mentor: string } | { kind: "error"; text: string; noMentor?: boolean }>({ kind: "idle" });

  if (status === "loading" || user?.role === "mentor") return null;
  if (!token) return null;
  if (state.kind === "done")
    return (
      <p role="status" className="card flex items-center gap-3 px-5 py-4 text-sm">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-ok" />
        Shared with {state.mentor}. They will see it on their dashboard.
      </p>
    );
  if (!open)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-dashed border-line px-5 py-3.5">
        <div>
          <p className="text-sm font-semibold">Want your mentor to see this?</p>
          <p className="mt-0.5 text-[13px] text-mute">They can follow up in your next session.</p>
        </div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Share with my mentor
        </Button>
      </div>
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
    <form onSubmit={send} className="card flex flex-col gap-3 p-5">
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
        <p role="alert" className="rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.text}
          {state.noMentor && (
            <>
              {" "}
              {app ? (
                "Choose your mentor on the Lumen website (Profile)."
              ) : (
                <Link href="/profile" className="font-medium underline underline-offset-4">
                  Choose your mentor
                </Link>
              )}
            </>
          )}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Sharing…" : "Share"}
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ---------- the page ----------

export default function AdvisorChat({ app = false }: { app?: boolean }) {
  const { user } = useAuth();
  const studentPlan = useStudentPlan();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // An empty plan tells the advisor nothing; it then answers from the catalog only.
  const plan = studentPlan.status === "ready" && studentPlan.hasContent ? studentPlan.plan : null;
  const summary = usePlanSummary(plan);
  const loadingPlan = studentPlan.status === "loading";

  // Never jump to the bottom. A message just sent is only brought into view if it is not
  // already (above the composer); an answer is brought to its first line, so it is read from the
  // top without scrolling back up.
  useEffect(() => {
    if (turns.length === 0) return;
    const last = turns[turns.length - 1];
    const el = document.querySelector(`[data-turn="${turns.length - 1}"]`);
    el?.scrollIntoView({ block: last.role === "student" ? "nearest" : "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [turns]);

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
        // The service takes at most 40 messages: send the latest 39 (they start and end with
        // the student), so a long conversation keeps working.
        next.slice(-39).map(({ role, content: c }) => ({ role, content: c })),
      );
      setTurns([...next, { role: "advisor", content: result.reply, result }]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pick = (text: string) => {
    setDraft(text);
    input.current?.focus();
  };

  const started = turns.length > 0;
  const answered = turns.some((t) => t.role === "advisor");
  const composer = (
    <Composer draft={draft} setDraft={setDraft} onSend={() => void send(draft)} busy={busy} inputRef={input} />
  );
  const errorLine = error && (
    <p role="alert" className="rounded-[var(--radius-ctl)] border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
      {error}
    </p>
  );
  const after = (
    <>
      {errorLine}
      {answered && !busy && <Share key={turns.length} turns={turns} app={app} />}
    </>
  );
  // While talking, the composer stays at the bottom of the window.
  const docked = (
    <div className="sticky bottom-0 z-10 -mx-2 mt-6 px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6" style={{ background: "linear-gradient(to top, var(--paper) 75%, transparent)" }}>
      {composer}
      <div className="mt-2 flex items-center justify-between gap-3">
        <Hint />
        <button type="button" className="shrink-0 text-[13px] font-medium text-mute underline-offset-4 hover:text-ink hover:underline" disabled={busy} onClick={() => setTurns([])}>
          New conversation
        </button>
      </div>
    </div>
  );

  const conversation = (
    <section aria-label="Conversation" className="flex flex-col gap-6" data-lenis-prevent>
      {turns.map((t, i) =>
        t.role === "student" ? (
          <StudentBubble key={i} index={i} text={t.content} />
        ) : (
          <div key={i} data-turn={i} aria-label="Lumen's answer" className="advisor-turn flex scroll-mt-24 gap-3.5">
            <Mark />
            <div className="min-w-0 flex-1 pt-1">
              <AnswerBody turn={t} />
            </div>
          </div>
        ),
      )}
      {busy && <Thinking />}
      {after}
    </section>
  );

  return (
    <main className="flex flex-1 flex-col">
      {app && (
        <header className="sticky top-0 z-20 border-b border-line/70 bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-[760px] items-center justify-between gap-3 px-5 py-2.5">
            <span className="flex items-center gap-2.5">
              <Mark />
              <span className="font-display text-[17px] font-semibold tracking-[-0.01em]">Ask Lumen</span>
            </span>
            <AccountMenu />
          </div>
        </header>
      )}
      <div
        className={
          app
            ? "mx-auto grid w-full max-w-[760px] flex-1 gap-8 px-5 pt-6"
            : "mx-auto grid w-full max-w-[1120px] flex-1 gap-8 px-5 pt-8 md:grid-cols-[272px_minmax(0,1fr)] md:px-8 md:pt-10"
        }
      >
        {/* Beside the chat on wide screens: the plan Lumen reads and what else it knows. On phones
            the plan is a pill above the chat instead. */}
        {!app && (
        <aside className="hidden md:sticky md:top-24 md:block md:self-start">
          <Enter from="left" duration={0.8} className="rounded-[var(--radius-card)] bg-panel p-5 text-on-panel">
            <p className="text-[12px] font-medium text-on-panel/70">Your plan</p>
            {loadingPlan ? (
              <p className="mt-2 text-sm">Loading…</p>
            ) : summary ? (
              <>
                <p className="mt-1.5 font-display text-lg font-semibold leading-snug">{summary.program}</p>
                {summary.spec && (
                  <p className="mt-1 text-sm text-on-panel/80">
                    {summary.specLabel}: {summary.spec}
                  </p>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-on-panel/15 pt-4 text-sm">
                  <div>
                    <dt className="text-[12px] text-on-panel/65">Planned</dt>
                    <dd className="font-semibold">
                      {summary.semesters} {summary.semesters === 1 ? "semester" : "semesters"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-on-panel/65">Last semester</dt>
                    <dd className="font-semibold">{summary.last ?? "—"}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="mt-2 text-sm text-on-panel/85">
                No plan yet, so answers use the catalog only.{" "}
                <Link href="/planner" className="font-semibold underline underline-offset-4">
                  Build your plan
                </Link>
              </p>
            )}
          </Enter>
          <div className="mt-4 px-1">
            <p className="text-[12px] font-semibold text-mute">What Lumen reads</p>
            <Stagger as="ul" from="fade" step={4} gap={0.1} className="mt-2.5 space-y-2.5 text-[13px] leading-snug">
              {[
                ["Your plan", "checked rule by rule"],
                ["Courses and programs", summary ? `${summary.edition} catalog, yours` : "AUI Academic Catalog"],
                ["AUI’s academic rules", "Academic Catalog 2026"],
                ["Academic calendar", "2026-2027"],
                ["Student handbook", "fees, housing, services, conduct"],
              ].map(([what, from]) => (
                <li key={what} className="flex gap-2">
                  <span className="text-ok">
                    <CheckIcon />
                  </span>
                  <span>
                    <span className="font-medium text-ink">{what}</span>
                    <span className="block text-mute">{from}</span>
                  </span>
                </li>
              ))}
            </Stagger>
            <p className="mt-4 text-[12px] leading-relaxed text-mute">{PRIVACY}</p>
          </div>
        </aside>
        )}

        {/* Tall enough that the message box sits at the bottom of the window during a chat. */}
        <div className={`flex min-w-0 flex-col ${started ? (app ? "min-h-[calc(100dvh-9rem)]" : "min-h-[calc(100dvh-7rem)]") : ""}`}>
          <div className={app ? "" : "md:hidden"}>
            <PlanChip summary={summary} loading={loadingPlan} app={app} />
          </div>
          {!started ? (
            <>
              <BlurText
                as="h1"
                text={greeting(user?.name)}
                trigger="load"
                animateBy="words"
                direction="bottom"
                distance={14}
                blur={8}
                delay={110}
                className={`font-display text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.1] tracking-[-0.025em] ${app ? "mt-6" : "mt-5 md:mt-0"}`}
              />
              <p className="mt-2 flex flex-wrap items-baseline gap-x-[0.3em] text-[17px] text-mute">
                <span>Ask about</span>
                <RotatingText
                  texts={TOPICS}
                  effect="blur"
                  splitBy="words"
                  staggerDuration={0.04}
                  rotationInterval={2800}
                  pauseOnHover
                  mainClassName="font-medium text-ink"
                />
              </p>
              <div className="mt-6">{composer}</div>
              <p id="advisor-hint" className="mt-2 text-[12px] leading-relaxed text-mute">
                Enter to send, Shift+Enter for a new line.
                <span className={app ? "" : "md:hidden"}> {PRIVACY}</span>
              </p>
              <Stagger as="ul" from="scale" step={5} className="mt-8 grid gap-3 sm:grid-cols-2">
                {STARTERS.map((s, i) => (
                  <li key={s.text} className={i === STARTERS.length - 1 ? "sm:col-span-2" : ""}>
                    <SpotlightCard
                      className="advisor-starter h-full rounded-[var(--radius-card)]"
                      spotlightColor="var(--panel)"
                      theme="light"
                      intensity={0.4}
                      spotlightSize={220}
                      proximity={40}
                    >
                      <button
                        type="button"
                        className="relative z-[2] flex h-full w-full flex-col gap-1.5 rounded-[inherit] px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                        onClick={() => pick(s.text)}
                      >
                        <span className="text-[12px] font-semibold text-mute">{s.topic}</span>
                        <span className="text-[15px] leading-snug">{s.text}</span>
                      </button>
                    </SpotlightCard>
                  </li>
                ))}
              </Stagger>
            </>
          ) : (
            <>
              <h1 className="mt-5 font-display text-[clamp(1.5rem,3vw,2rem)] font-semibold tracking-[-0.02em] md:mt-0">
                Ask Lumen
              </h1>
              <div className="mt-8 flex-1">{conversation}</div>
              {docked}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
