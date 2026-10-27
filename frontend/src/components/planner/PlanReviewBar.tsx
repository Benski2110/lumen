"use client";

// A freshman's or sophomore's degree plan goes to their peer mentor for approval: this line in
// the planner header says where it stands and sends it. Edits after sending need sending again.
// Once approved, it shows the advisor's clearance for the next semester (A61). A meeting the mentor
// or advisor called (sending the plan back, denying the form) shows below, to confirm (A65).

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { EclipseButton } from "@/components/ui/EclipseButton";
import type { Course, Plan } from "@/lib/audit";
import { useAuth } from "@/lib/auth";
import { clearanceState, nextSemester } from "@/lib/clearance";
import { meetingWhen, upcoming } from "@/lib/meetings";
import { termLabel } from "@/lib/plan";
import { needsReview, reviewState } from "@/lib/review";
import type { Saved } from "@/lib/storage";
import {
  confirmMeeting,
  getMyAdvisor,
  getMyMeetings,
  getMyMentor,
  getMyReview,
  listMyClearances,
  submitPlanReview,
  withdrawPlanReview,
  type Meeting,
} from "@/lib/users";

interface Props {
  state: Saved; // what is sent: the planner state as it is now
  plan: Plan;
  earnedCredits?: number;
  readyReason: string | null; // why the plan cannot be sent yet; null when it can
  catalog: Map<string, Course>; // course titles for the pre-registration form's PDF
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

const ACTION = "btn border-on-panel/30 bg-transparent px-2.5 py-1 text-xs text-on-panel hover:border-on-panel aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

export default function PlanReviewBar({ state, plan, earnedCredits, readyReason, catalog }: Props) {
  const { token, user } = useAuth();
  const client = useQueryClient();
  const student = !!token && user?.role === "student";
  const mentor = useQuery({ queryKey: ["my-mentor", token], queryFn: () => getMyMentor(token!), enabled: student });
  const review = useQuery({ queryKey: ["my-review", token], queryFn: () => getMyReview(token!), enabled: student });
  const advisor = useQuery({ queryKey: ["my-advisor", token], queryFn: () => getMyAdvisor(token!), enabled: student });
  const clearances = useQuery({ queryKey: ["my-clearances", token], queryFn: () => listMyClearances(token!), enabled: student });
  const refresh = (data: unknown) => client.setQueryData(["my-review", token], data ?? null);
  const send = useMutation({ mutationFn: () => submitPlanReview(token!, state), onSuccess: refresh });
  const withdraw = useMutation({ mutationFn: () => withdrawPlanReview(token!), onSuccess: () => refresh(null) });
  const meetings = useQuery({ queryKey: ["my-meetings", token], queryFn: () => getMyMeetings(token!), enabled: student });
  const confirm = useMutation({
    mutationFn: (id: string) => confirmMeeting(token!, id),
    onSuccess: (done) =>
      client.setQueryData<Meeting[]>(["my-meetings", token], (all) => all?.map((m) => (m.id === done.id ? done : m))),
  });

  if (!student || earnedCredits === undefined || !mentor.isSuccess || !review.isSuccess) return null;
  // Juniors and seniors have no approval step, unless they already sent a plan.
  if (!needsReview(earnedCredits) && !review.data) return null;

  const who = review.data?.mentor_name ?? mentor.data?.name ?? "your mentor";
  const status = reviewState(review.data, plan);
  const busy = send.isPending || withdraw.isPending;
  const sendButton = (label: string) => (
    <EclipseButton
      variant="panel"
      size="sm"
      text={send.isPending ? "Sending…" : label}
      aria-disabled={!!readyReason || busy}
      title={readyReason ? `Available once the plan reaches graduation: ${readyReason}.` : `Send the plan to ${who} for approval`}
      onClick={() => !readyReason && !busy && send.mutate()}
    />
  );

  let text: React.ReactNode;
  let action: React.ReactNode = null;
  if (!mentor.data && status === "none") {
    text = "Freshmen and sophomores send their plan to a peer mentor for approval.";
    action = (
      <Link href="/profile" className={ACTION}>
        Choose a mentor
      </Link>
    );
  } else if (status === "none") {
    text = readyReason ? `Send your plan to ${who} once it reaches graduation.` : `Your plan is ready for ${who} to approve.`;
    action = sendButton(`Send to ${who}`);
  } else if (status === "submitted") {
    text = `Sent to ${who} on ${day(review.data!.submitted_at)} · waiting for approval`;
    action = (
      <button type="button" className={ACTION} disabled={busy} onClick={() => withdraw.mutate()}>
        Withdraw
      </button>
    );
  } else if (status === "approved") {
    text = `✓ Approved by ${who} on ${day(review.data!.reviewed_at ?? review.data!.submitted_at)}`;
    const semester = nextSemester(plan);
    const adv = advisor.data?.name;
    if (advisor.isSuccess && !adv) text += " · choose your advisor on your profile so they can clear you";
    if (adv && semester && clearances.data) {
      // The advisor's answer to the semester's pre-registration form (A63).
      const answer = clearanceState(clearances.data, semester);
      const when = termLabel(semester);
      if (answer.status === "denied") {
        text = (
          <>
            {text} · {adv} denied your {when} form: <span className="text-on-panel">“{answer.clearance.comment}”</span> Change
            the semester, then send the plan again.
          </>
        );
      } else {
        text += {
          none: ` · waiting for ${adv} to approve your ${when} form`,
          cleared: ` · ${adv} approved your ${when} form`,
          changed: ` · ${when} has changed since ${adv} answered`,
        }[answer.status];
      }
      const signed = answer.status === "cleared" ? answer.clearance : null;
      if (signed?.payload && signed.signature) {
        action = (
          <button
            type="button"
            className={ACTION}
            onClick={async () => {
              const [{ downloadPreregForm }, { signedForm }] = await Promise.all([
                import("@/lib/export/preregPdf"),
                import("@/lib/prereg"),
              ]);
              await downloadPreregForm(
                signedForm(signed.payload!, catalog, review.data?.submitted_at ?? null),
                signed.payload!,
                signed.signature!,
              );
            }}
          >
            Download form
          </button>
        );
      }
    }
  } else if (status === "changed") {
    text =
      review.data!.status === "approved"
        ? `Changed since ${who} approved it · send it again for approval`
        : `Changed since you sent it · send it again so ${who} sees the latest`;
    action = sendButton("Send again");
  } else {
    const comment = review.data!.comment;
    text = (
      <>
        {who} sent it back{comment ? ": " : "."}
        {comment && <span className="text-on-panel">“{comment}”</span>}
      </>
    );
    action = sendButton("Send again");
  }

  const coming = (meetings.data ?? []).filter((m) => upcoming(m));
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-on-panel/70" aria-label="Mentor approval">
        <span>{text}</span>
        {action}
        {(send.error || withdraw.error) && (
          <span role="alert" className="text-danger-line">
            {(send.error ?? withdraw.error)!.message}
          </span>
        )}
      </div>
      {coming.map((m) => (
        <div
          key={m.id}
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-on-panel/70"
          aria-label={`Meeting with your ${m.host_role}`}
        >
          <span>
            <span className="font-semibold text-on-panel">
              Meeting with {m.host_name}, your {m.host_role === "advisor" ? "AUI advisor" : "peer mentor"}:
            </span>{" "}
            {meetingWhen(m.starts_at)} · {m.place}
            {m.note ? ` · ${m.note}` : ""}
          </span>
          {m.status === "confirmed" ? (
            <span className="text-on-panel">✓ You confirmed</span>
          ) : (
            <button type="button" className={ACTION} disabled={confirm.isPending} onClick={() => confirm.mutate(m.id)}>
              {confirm.isPending ? "Confirming…" : "Confirm I’ll come"}
            </button>
          )}
        </div>
      ))}
      {confirm.error && (
        <p role="alert" className="mt-1 text-sm text-danger-line">
          {confirm.error.message}
        </p>
      )}
    </>
  );
}
