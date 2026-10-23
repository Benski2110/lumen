import { describe, expect, it } from "vitest";

import { meetingReady, meetingWhen, nowLocal, upcoming } from "./meetings";
import type { Meeting } from "./users";

const at = (starts_at: string) => ({ starts_at }) as Meeting;
const NOW = new Date(2026, 9, 23, 14, 5); // Friday 23 October 2026, 14:05

describe("meetings (A65)", () => {
  it("reads the local time as typed, without a time-zone shift", () => {
    expect(meetingWhen("2026-10-27T10:00")).toBe("Tue 27 Oct, 10:00");
  });

  it("is upcoming until the end of its day", () => {
    expect(upcoming(at("2026-10-23T09:00"), NOW)).toBe(true); // earlier today still shows
    expect(upcoming(at("2026-10-22T16:00"), NOW)).toBe(false);
  });

  it("needs a time not in the past and a place", () => {
    expect(nowLocal(NOW)).toBe("2026-10-23T14:05");
    expect(meetingReady({ starts_at: "2026-10-27T10:00", place: "Building 8" }, NOW)).toBe(true);
    expect(meetingReady({ starts_at: "2026-10-27T10:00", place: "  " }, NOW)).toBe(false);
    expect(meetingReady({ starts_at: "2026-10-23T09:00", place: "Building 8" }, NOW)).toBe(false);
    expect(meetingReady({ starts_at: "", place: "Building 8" }, NOW)).toBe(false);
  });
});
