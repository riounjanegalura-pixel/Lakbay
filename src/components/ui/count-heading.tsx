import type { ReactNode } from "react";
import { cx } from "./cx";

/** A section heading with its count: the number sits centred against the words, with no box. */
export function CountHeading({ id, count, className, children }: { id: string; count: number; className?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={cx("flex items-center gap-2.5 text-xl font-bold", className)}>
      <span className="min-w-0">{children}</span>{" "}
      <span className="font-mono text-base font-semibold leading-none tabular text-ink-3">{count}</span>
    </h2>
  );
}
