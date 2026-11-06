import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// Every button in Lumen is a Button (components/ui/Button.tsx) (user's request, 2026-10-27). The plain `.btn` class is left
// only on Home's demo buttons (the user's exception) and on the baccalaureate choices (Profile, setup), which are
// radio selections rather than actions.
const ALLOWED = new Set(["components/home/SemesterSample.tsx", "components/auth/BacPicker.tsx"]);

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : [],
  );
}

describe("button styles", () => {
  it("keeps the plain .btn class only where it is allowed", () => {
    const src = join(process.cwd(), "src");
    const offenders = tsxFiles(src)
      .filter((f) => !f.endsWith("ui/Button.tsx"))
      .filter((f) => /\bbtn\b/.test(readFileSync(f, "utf8")))
      .map((f) => relative(src, f))
      .filter((f) => !ALLOWED.has(f));
    expect(offenders).toEqual([]);
  });
});
