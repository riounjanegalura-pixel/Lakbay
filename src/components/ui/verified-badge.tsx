import { cx } from "./cx";

/** The check seal beside a verified organizer's name. The name carries the words for screen readers and hover. */
export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" role="img" aria-label="Verified organizer" className={cx("inline-block flex-none align-[-0.2em]", className)}>
      <title>Verified organizer</title>
      <path
        fill="var(--color-verified)"
        d="M12 1.5l2.6 2 3.3-.2 1 3.1 2.7 1.9-1.1 3.1 1.1 3.1-2.7 1.9-1 3.1-3.3-.2-2.6 2-2.6-2-3.3.2-1-3.1-2.7-1.9 1.1-3.1-1.1-3.1 2.7-1.9 1-3.1 3.3.2z"
      />
      <path fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" d="M7.8 12.2l2.8 2.8 5.6-5.8" />
    </svg>
  );
}
