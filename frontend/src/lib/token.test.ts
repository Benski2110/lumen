import { afterEach, describe, expect, it, vi } from "vitest";

import { getCatalogs, validatePlan } from "./audit";
import { chat } from "./recommendations";
import { authHeader, SESSION_ENDED, TOKEN_KEY } from "./token";

function stubBrowser(token: string | null) {
  const store: Record<string, string> = token ? { [TOKEN_KEY]: token } : {};
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null });
}

const respond = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

afterEach(() => vi.unstubAllGlobals());

describe("the sign-in token on calls to the audit and Ask Lumen services", () => {
  it("is sent when signed in and left out when not", () => {
    stubBrowser("abc");
    expect(authHeader()).toEqual({ Authorization: "Bearer abc" });
    stubBrowser(null);
    expect(authHeader()).toEqual({});
  });

  it("goes with a plan check", async () => {
    stubBrowser("abc");
    const fetchMock = respond(200, { valid: true, issues: [], requirements: [] });
    vi.stubGlobal("fetch", fetchMock);
    await validatePlan({ program: "BSCSC", terms: [] } as never);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
  });

  it("goes with a question to Ask Lumen", async () => {
    stubBrowser("abc");
    const fetchMock = respond(200, { reply: "ok", facts: [], sources: [], llm_used: true, plan_checked: true });
    vi.stubGlobal("fetch", fetchMock);
    await chat({ program: "BSCSC", terms: [] } as never, [{ role: "student", content: "hi" }]);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
  });

  it("is not needed for public catalog facts, which still work signed out", async () => {
    stubBrowser(null);
    const fetchMock = respond(200, []);
    vi.stubGlobal("fetch", fetchMock);
    await getCatalogs();
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it("turns an expired sign-in into a plain sentence", async () => {
    stubBrowser("old");
    vi.stubGlobal("fetch", respond(401, { detail: "Your sign-in has expired or is not valid." }));
    await expect(validatePlan({ program: "BSCSC", terms: [] } as never)).rejects.toThrow(SESSION_ENDED);
    await expect(chat({ program: "BSCSC", terms: [] } as never, [{ role: "student", content: "hi" }])).rejects.toThrow(SESSION_ENDED);
  });

  it("shows the wait Ask Lumen asks for, as it came", async () => {
    stubBrowser("abc");
    vi.stubGlobal("fetch", respond(429, { detail: "Ask Lumen needs a moment: try again in 20 seconds." }));
    await expect(chat({ program: "BSCSC", terms: [] } as never, [{ role: "student", content: "hi" }])).rejects.toThrow(
      "Ask Lumen needs a moment: try again in 20 seconds.",
    );
  });
});
