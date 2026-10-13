import Link from "next/link";

export type SaveStatus = "local" | "saving" | "saved" | "error" | "expired";

export default function SaveNote({ status }: { status: SaveStatus }) {
  const text: Record<SaveStatus, React.ReactNode> = {
    local: (
      <>
        Saved in this browser only. <Link href="/login" className="link-arrow">Sign in</Link> to keep it with your account.
      </>
    ),
    saving: "Saving…",
    saved: "Saved to your account",
    error: "Couldn’t save to your account. Your changes stay on this page; retrying on the next edit.",
    expired: (
      <>
        Your session ended. <Link href="/login" className="link-arrow">Sign in again</Link> to keep saving.
      </>
    ),
  };
  const bad = status === "error" || status === "expired";
  return (
    <p aria-live="polite" className={`text-xs ${bad ? "text-danger" : "text-mute"}`}>
      {text[status]}
    </p>
  );
}
