import { formatPeso } from "@/lib/format";
import type { ElementType, ReactNode } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./icon";

/** A sheet of card stock on the paper. One level only: never nest cards. */
export function Card({
  as: As = "section",
  className,
  children,
  ...rest
}: { as?: ElementType; className?: string; children: ReactNode } & Record<string, unknown>) {
  return (
    <As className={cx("rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5", className)} {...rest}>
      {children}
    </As>
  );
}

/** Money is data: mono, tabular, pesos. */
export function Money({ amount, className }: { amount: number; className?: string }) {
  return <span className={cx("font-mono tabular whitespace-nowrap", className)}>{formatPeso(amount)}</span>;
}

/** Mono for references, dates in ledgers, counts. Not for decoration. */
export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("font-mono tabular", className)}>{children}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("skeleton", className)} />;
}

/** Wraps a loading layout so assistive tech hears one "Loading" instead of shapes. */
export function Loading({ label = "Loading", children }: { label?: string; children: ReactNode }) {
  return (
    <div aria-busy="true" role="status">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function EmptyState({
  icon = "compass",
  title,
  children,
  action,
  as: Heading = "h2",
  className,
}: {
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-start gap-3 rounded-lg border border-dashed border-line-2 bg-paper px-5 py-8 sm:items-center sm:px-8 sm:py-12 sm:text-center",
        className,
      )}
    >
      <span className="grid size-11 place-items-center rounded-full bg-harbor-wash text-harbor">
        <Icon name={icon} size={22} />
      </span>
      <Heading className="text-xl font-semibold">{title}</Heading>
      {children ? <div className="max-w-[46ch] text-ink-2">{children}</div> : null}
      {action ? <div className="mt-1 flex flex-wrap gap-2 sm:justify-center">{action}</div> : null}
    </div>
  );
}

/** Callout for state the user must notice (overdue, rejected). Tone + icon + words. */
export function Notice({
  tone = "info",
  icon = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "warn" | "danger" | "ok";
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const tones = {
    info: "bg-harbor-wash text-harbor-ink border-harbor/20",
    warn: "bg-warn-wash text-warn border-warn/25",
    danger: "bg-danger-wash text-danger border-danger/25",
    ok: "bg-ok-wash text-ok border-ok/25",
  } as const;
  return (
    <div className={cx("flex gap-3 rounded-md border p-3.5", tones[tone], className)}>
      <Icon name={icon} size={20} className="mt-0.5" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-0.5 text-sm text-ink-2">{children}</div> : null}
      </div>
    </div>
  );
}
