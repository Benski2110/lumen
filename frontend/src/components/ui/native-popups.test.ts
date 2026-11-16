import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// Lumen never opens a browser pop-up (user's request, 2026-11-16): questions go through useConfirm
// (components/ui/ConfirmDialog.tsx), which draws Lumen's own dialog.
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("native pop-ups", () => {
  it("never calls window.confirm, alert or prompt", () => {
    const src = join(process.cwd(), "src");
    const offenders = sources(src)
      .filter((f) => /(?<![\w.])(window\.)?(confirm|alert|prompt)\(/.test(readFileSync(f, "utf8")))
      .map((f) => relative(src, f));
    expect(offenders).toEqual([]);
  });
});
