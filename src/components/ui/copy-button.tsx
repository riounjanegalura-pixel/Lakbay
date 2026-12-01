"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "./cx";
import { Icon } from "./icon";

/**
 * Copy a value to the clipboard (Chrome copy-button guide): named for what it
 * copies, the status bubble is the live region and sits outside the button,
 * the icon swaps on success, the button is never disabled while feedback shows.
 */
export function CopyButton({
  value,
  label,
  text = "Copy",
  className,
}: {
  value: string;
  /** Accessible name: says what is copied. Must start with the visible text. */
  label: string;
  text?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    window.clearTimeout(timer.current);
    setMessage("");
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      ok = false;
    }
    setState(ok ? "copied" : "failed");
    requestAnimationFrame(() => setMessage(ok ? "Copied" : "Copy failed. Select the text instead."));
    timer.current = window.setTimeout(() => {
      setState("idle");
      setMessage("");
    }, 2000);
  };

  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="btn btn-secondary btn-sm px-2.5"
        data-copied={state === "copied" || undefined}
      >
        <Icon name={state === "copied" ? "check" : "copy"} size={18} />
        <span aria-hidden="true">{state === "copied" ? "Copied" : text}</span>
      </button>
      <span role="status" className={cx("text-sm font-medium", state === "failed" ? "text-danger" : "sr-only")}>
        {message}
      </span>
    </span>
  );
}
