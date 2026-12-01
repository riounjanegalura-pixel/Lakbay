"use client";

import { formatCountdown, formatDateTime } from "@/lib/format";
import { cx } from "./cx";
import { useNow } from "./use-now";

/**
 * A live deadline: "15h 42m left" plus the absolute Manila time.
 * Not an aria-live region on purpose: a 30 s tick read aloud is noise.
 */
export function Countdown({
  to,
  prefix = "",
  suffix = " left",
  showAbsolute = true,
  className,
}: {
  to: string;
  prefix?: string;
  suffix?: string;
  showAbsolute?: boolean;
  className?: string;
}) {
  const now = useNow();
  if (!now) return <span aria-hidden="true" className="skeleton inline-block h-4 w-28 align-middle" />;
  const left = formatCountdown(to, now);
  const expired = left === "expired";
  return (
    <span className={cx("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      <time dateTime={to} className="font-mono tabular font-semibold">
        {expired ? "Time is up" : `${prefix}${left}${suffix}`}
      </time>
      {showAbsolute ? <span className="text-sm text-ink-3">{expired ? "ended" : "until"} {formatDateTime(to)}</span> : null}
    </span>
  );
}
