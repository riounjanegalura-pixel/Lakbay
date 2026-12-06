"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

/**
 * The form's one submit action, kept in reach on phones and tablets.
 *
 * It is the last thing in the form's flow and `position: sticky` to the bottom
 * (above the phone tab bar), so it rides along while the form scrolls and
 * settles into its real place at the end. It never leaves the DOM order, never
 * traps focus, and from 1024px it is a plain in-flow row (the desktop layouts
 * keep the summary beside the form). Its height is published as
 * `--submit-bar-h` so `scroll-padding` keeps a focused field clear of it.
 *
 * `figure` is the one number the action is about (the total, the amount to
 * send). It shows next to the button on phone and tablet only; on desktop the
 * summary or ledger beside the form already carries it.
 */
export function SubmitBar({
  figureLabel,
  figure,
  note,
  children,
  className,
}: {
  figureLabel: ReactNode;
  figure: ReactNode;
  /** A short reassurance under the figure, such as "Nothing due today". */
  note?: ReactNode;
  /** The submit button. */
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--submit-bar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--submit-bar-h");
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cx("submit-bar", className)}
      // Pressing the button must not blur a text field first: on phones the tab bar comes back on blur,
      // the button moves up under the finger and the tap is lost.
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="submit-bar-inner">
        <p className="submit-bar-figure">
          <span className="text-sm text-ink-2">{figureLabel}</span>{" "}
          <span className="font-mono text-lg font-semibold tabular text-ink">{figure}</span>
          {note ? <span className="submit-bar-note text-sm text-ink-3">{note}</span> : null}
        </p>
        {children}
      </div>
    </div>
  );
}
