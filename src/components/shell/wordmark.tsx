import Link from "next/link";
import { cx } from "@/components/ui/cx";

export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false" className={className}>
      <path
        d="M5 7h22a2 2 0 0 1 2 2v4a3 3 0 0 0 0 6v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a3 3 0 0 0 0-6V9a2 2 0 0 1 2-2Z"
        fill="var(--logo-fill, var(--color-harbor))"
      />
      <path d="M21 10.5v2M21 15v2M21 19.5v2" stroke="var(--color-card)" strokeWidth="2" strokeLinecap="round" />
      <path d="M8 13h8M8 18h5" stroke="var(--color-card)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ href = "/", compact = false, className }: { href?: string; compact?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={cx("inline-flex min-h-11 items-center gap-2 rounded-sm text-(--wordmark-ink,var(--color-ink)) no-underline", className)}
      aria-label="Lakbay home"
    >
      <LogoMark />
      {compact ? null : (
        <span className="font-display text-xl font-bold tracking-[-0.03em]">Lakbay</span>
      )}
    </Link>
  );
}
