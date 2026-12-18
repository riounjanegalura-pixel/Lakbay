"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./icon";

/**
 * Native modal <dialog>: bottom sheet on phones, centered panel from 640px.
 * The browser traps focus, closes on Esc / back gesture, and returns focus to
 * the opener. Light dismiss via `closedby="any"` plus a backdrop-click fallback.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismiss = "any",
  fullOnPhone,
  locked = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** "closerequest" for sheets holding typed text: Esc and Close still work, a stray tap on the backdrop does not. */
  dismiss?: "any" | "closerequest";
  /** Take the whole screen below 640px. */
  fullOnPhone?: boolean;
  /** Work is in flight: Esc, the backdrop and the close button do nothing until it ends. */
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // A route the router keeps alive but hidden (React Activity) runs effect
  // cleanups and keeps its DOM. A modal left open there would make the page
  // the person navigated to inert, so close it whenever this sheet is hidden or unmounted.
  useEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      // flex-col stays on while closing: display is held for the exit animation, the direction is not.
      className={fullOnPhone ? "sheet sheet-full flex-col [&[open]]:flex" : "sheet flex-col [&[open]]:flex"}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        if (locked) e.preventDefault();
      }}
      onClose={(e) => {
        // React bubbles close from a dialog opened inside this one.
        if (e.target !== e.currentTarget) return;
        // A second Esc (or Android back) can still close a locked dialog: put it back while the work runs.
        if (locked && open) {
          const d = ref.current;
          if (d && !d.open) d.showModal();
          return;
        }
        onClose();
      }}
      onClick={(e) => {
        if (dismiss === "any" && !locked && e.target === e.currentTarget) onClose();
      }}
      {...{ closedby: dismiss }}
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 pb-3 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-xl font-semibold">
            {title}
          </h2>
          {description ? (
            <p id={descId} className="mt-0.5 text-sm text-ink-3">
              {description}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={locked}
          className="btn btn-quiet btn-sm -mr-2 -mt-1 px-2 min-h-11 min-w-11"
          aria-label="Close"
        >
          <Icon name="x" size={20} />
        </button>
      </div>
      <div className="sheet-body min-h-0 flex-1 px-4 py-4 sm:px-5">{children}</div>
      {footer ? (
        <div className="border-t border-line px-4 pt-3 pb-[calc(0.75rem+var(--safe-bottom))] sm:px-5 sm:pb-4">{footer}</div>
      ) : null}
    </dialog>
  );
}
