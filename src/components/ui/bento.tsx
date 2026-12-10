import type { ReactNode } from "react";
import { cx } from "./cx";

/** A dashboard grid: one column on a phone, twelve from 1024px. */
export function Bento({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("grid grid-cols-1 gap-3 lg:grid-cols-12", className)}>{children}</div>;
}

/** One block of the grid with its own heading. */
export function Tile({ id, title, children, className }: { id: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cx("min-w-0 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5", className)}>
      <h2 id={id} className="mb-3 text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
