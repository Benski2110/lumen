// The sign-in token the users service issued, as the browser keeps it. The audit and Ask Lumen
// services also need it: they answer signed-in accounts only.

export const TOKEN_KEY = "lumen.token.v1";

export function storedToken(): string | null {
  try {
    return typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

// The Authorization header for a call to the audit or Ask Lumen service, when signed in.
export function authHeader(): Record<string, string> {
  const token = storedToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const SESSION_ENDED = "Your sign-in has ended. Sign in again to keep going.";
