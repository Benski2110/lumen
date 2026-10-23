// Meetings a mentor or advisor calls (A65): their times are AUI's local time as typed,
// "2026-10-27T10:00", read here without any time-zone shift.

import type { Meeting, MeetingIn } from "./users";

const parts = (startsAt: string) => {
  const [date, time] = startsAt.split("T");
  const [y, m, d] = date.split("-").map(Number);
  return { date: new Date(y, m - 1, d), time };
};

// "Tue 27 Oct, 10:00"
export function meetingWhen(startsAt: string): string {
  const { date, time } = parts(startsAt);
  const day = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${time}`;
}

// A meeting still to come (today counts), so a past one stops asking to be confirmed.
export function upcoming(m: Meeting, now = new Date()): boolean {
  const { date } = parts(m.starts_at);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return date >= today;
}

// The earliest time a meeting can be set: now, in the input's own format.
export function nowLocal(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export const EMPTY_MEETING: MeetingIn = { starts_at: "", place: "", note: "" };

// Ready to send: a time (not in the past) and a place.
export function meetingReady(m: MeetingIn, now = new Date()): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(m.starts_at) && m.starts_at >= nowLocal(now) && m.place.trim().length > 0;
}
