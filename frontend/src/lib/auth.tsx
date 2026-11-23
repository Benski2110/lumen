"use client";

// Who is signed in. The token lives in localStorage; /me is checked once on load so an
// expired or revoked token falls back to signed-out instead of failing later.

import { usePathname } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  getMe,
  login as apiLogin,
  register as apiRegister,
  UsersError,
  type RegisterInput,
  type Session,
  type User,
} from "./users";
import { TOKEN_KEY } from "./token";

type Status = "loading" | "anonymous" | "signed-in";

interface Auth {
  status: Status;
  user: User | null;
  token: string | null;
  // True on the page where the person just signed out themselves, which then goes Home instead of
  // asking them to sign in again. Any other page that needs an account asks as usual.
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
  // The page the person signed out on; forgotten as soon as they are on another page. The path
  // comes from PathWatcher (inside Suspense, as Next requires for usePathname in a provider).
  const [path, setPath] = useState<string | null>(null);
  const [signedOutOn, setSignedOutOn] = useState<string | null>(null);
  if (signedOutOn !== null && path !== null && signedOutOn !== path) setSignedOutOn(null);
  const signedOut = signedOutOn !== null;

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
    setSignedOutOn(null);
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
        setSignedOutOn(window.location.pathname);
        setState({ status: "anonymous", user: null, token: null });
      },
      setUser: (user) => setState((s) => ({ ...s, user })),
    }),
    [state, signedOut, start],
  );

  return (
    <AuthContext.Provider value={value}>
      <Suspense fallback={null}>
        <PathWatcher onPath={setPath} />
      </Suspense>
      {children}
    </AuthContext.Provider>
  );
}

function PathWatcher({ onPath }: { onPath: (path: string) => void }) {
  const path = usePathname();
  useEffect(() => onPath(path), [path, onPath]);
  return null;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
