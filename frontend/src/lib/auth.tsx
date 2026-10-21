"use client";

// Who is signed in. The token lives in localStorage; /me is checked once on load so an
// expired or revoked token falls back to signed-out instead of failing later.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  getMe,
  login as apiLogin,
  register as apiRegister,
  UsersError,
  type RegisterInput,
  type Session,
  type User,
} from "./users";

const TOKEN_KEY = "lumen.token.v1";

type Status = "loading" | "anonymous" | "signed-in";

interface Auth {
  status: Status;
  user: User | null;
  token: string | null;
  // True after the person signed out themselves: pages that need an account then go Home
  // instead of asking them to sign in again.
  signedOut: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
  setUser: (user: User) => void;
}

const AuthContext = createContext<Auth | null>(null);

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Without storage the session lasts until the page is closed.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ status: Status; user: User | null; token: string | null }>({
    status: "loading",
    user: null,
    token: null,
  });
  const [signedOut, setSignedOut] = useState(false);

  // The token is read after mount (localStorage does not exist while rendering on the server).
  useEffect(() => {
    let live = true;
    const settle = (next: { status: Status; user: User | null; token: string | null }) => {
      if (live) setState(next);
    };
    Promise.resolve(readToken()).then(async (token) => {
      if (!token) return settle({ status: "anonymous", user: null, token: null });
      try {
        settle({ status: "signed-in", user: await getMe(token), token });
      } catch (e) {
        // Only a rejected token is forgotten; an unreachable service just means signed out.
        if (e instanceof UsersError && e.status === 401) writeToken(null);
        settle({ status: "anonymous", user: null, token: null });
      }
    });
    return () => {
      live = false;
    };
  }, []);

  const start = useCallback((s: Session) => {
    writeToken(s.access_token);
    setSignedOut(false);
    setState({ status: "signed-in", user: s.user, token: s.access_token });
  }, []);

  const value = useMemo<Auth>(
    () => ({
      ...state,
      signedOut,
      login: async (email, password) => start(await apiLogin(email, password)),
      register: async (input) => start(await apiRegister(input)),
      logout: () => {
        writeToken(null);
        setSignedOut(true);
        setState({ status: "anonymous", user: null, token: null });
      },
      setUser: (user) => setState((s) => ({ ...s, user })),
    }),
    [state, signedOut, start],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
