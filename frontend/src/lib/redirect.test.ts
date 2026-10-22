import { describe, expect, it } from "vitest";

import { loginHref, nextPath } from "./redirect";

describe("sign-in redirect", () => {
  it("round-trips the page and its query", () => {
    const href = loginHref("/planner?tool=advisor");
    expect(nextPath(href.slice(href.indexOf("?")))).toBe("/planner?tool=advisor");
  });

  it("falls back to Home without a next page (students and advisors alike)", () => {
    expect(nextPath("")).toBe("/");
  });

  it("never follows a link off the site", () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "planner"]) {
      expect(nextPath(`?next=${encodeURIComponent(next)}`)).toBe("/");
    }
  });

  it("falls back to the given page", () => {
    expect(nextPath("", "/advising")).toBe("/advising");
    expect(nextPath("?next=%2Fprofile", "/advising")).toBe("/profile");
  });
});
