"use client";

// Lumen's confirmation pop-up (user's request, 2026-11-16: no more browser pop-ups anywhere). Ask with
// `const ask = useConfirm(); if (await ask({ title, message, confirmLabel, destructive })) ...`; it resolves
// true on the confirm button and false on Cancel, Escape or a click outside. A native <dialog> opened with
// showModal(), so the browser keeps focus inside, closes it on Escape and inerts the page behind it; the
// safe choice (Cancel) has focus first. Never use window.confirm, alert or prompt (native-popups.test.ts).

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string; // default "Confirm"
  cancelLabel?: string; // default "Cancel"
  destructive?: boolean; // red confirm button and a warning mark
}

type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error("useConfirm needs <ConfirmProvider> above it (components/ui/ConfirmDialog.tsx)");
  return ask;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<((answer: boolean) => void) | null>(null);
  const titleId = useId();
  const messageId = useId();

  const settle = useCallback((answer: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    resolve?.(answer);
    setOptions(null);
    if (dialog.current?.open) dialog.current.close();
  }, []);

  const ask = useCallback<Ask>((next) => {
    return new Promise<boolean>((resolve) => {
      pending.current?.(false); // a second question replaces the first, which counts as "no"
      pending.current = resolve;
      setOptions(next);
    });
  }, []);

  useEffect(() => {
    if (options && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [options]);

  // Leaving the page with a question open answers it "no", so nothing waits forever.
  useEffect(() => () => pending.current?.(false), []);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        aria-describedby={options?.message ? messageId : undefined}
        // Escape closes the dialog; the browser fires close, which answers "no".
        onClose={() => pending.current && settle(false)}
        // The dialog has no padding, so a click on the dialog itself is a click on the backdrop.
        onClick={(e) => e.target === e.currentTarget && settle(false)}
        className="confirm-dialog m-auto w-[min(420px,92vw)] rounded-[14px] border border-line bg-card p-0 text-ink shadow-2xl backdrop:bg-black/35"
      >
        {options && (
          <div className="p-6">
            <div className="flex items-start gap-4">
              {options.destructive && (
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 8v5M12 16.5v.01" />
                    <path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                  </svg>
                </span>
              )}
              <div className="min-w-0">
                <h2 id={titleId} className="font-display text-lg font-semibold leading-snug tracking-[-0.01em]">
                  {options.title}
                </h2>
                {options.message && (
                  <p id={messageId} className="mt-1.5 text-sm leading-relaxed text-mute">
                    {options.message}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              {/* First in the page, so the safe choice has focus when the dialog opens. */}
              <Button variant="outline" onClick={() => settle(false)}>
                {options.cancelLabel ?? "Cancel"}
              </Button>
              <Button variant={options.destructive ? "destructive" : "primary"} onClick={() => settle(true)}>
                {options.confirmLabel ?? "Confirm"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}
