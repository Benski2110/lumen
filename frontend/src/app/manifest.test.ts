import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import manifest from "./manifest";

// The installable Ask Lumen app: it must open on /ask and every icon it names must exist.
describe("web app manifest", () => {
  const m = manifest();

  it("opens Ask Lumen on its own, standalone", () => {
    expect(m.start_url).toBe("/ask");
    expect(m.display).toBe("standalone");
  });

  it("names icons that exist in public/", () => {
    expect(m.icons?.length).toBeGreaterThanOrEqual(3);
    for (const icon of m.icons ?? []) {
      expect(existsSync(join(process.cwd(), "public", icon.src.replace(/^\//, "")))).toBe(true);
    }
  });
});
