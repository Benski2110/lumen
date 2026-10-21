// Sending signed-out visitors to the sign-in page and back again afterwards.

export function loginHref(next: string) {
  return `/login?next=${encodeURIComponent(next)}`;
}

// Where to go after signing in: the page that sent the visitor here, if it is one of ours,
// else `home` (the planner; the dashboard for advisors).
export function nextPath(search: string, home = "/planner"): string {
  const next = new URLSearchParams(search).get("next");
  // "//host" and "/\\host" would leave the site, so only plain paths are followed.
  return next && /^\/(?![/\\])/.test(next) ? next : home;
}
