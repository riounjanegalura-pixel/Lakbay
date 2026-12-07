import type { ReactNode } from "react";

/** The auth card: a ticket stub carrying the page title, then the form. */
export function AuthCard({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="ticket">
      <div className="ticket-stub px-5 pb-5 pt-5 sm:px-6">
        <h1 className="font-display text-3xl font-extrabold leading-none tracking-[-0.03em]">{title}</h1>
        {lead ? <p className="mt-2 text-[0.9375rem] text-harbor-ink">{lead}</p> : null}
      </div>
      <div className="perforation" aria-hidden="true" />
      <div className="px-5 pb-6 pt-5 sm:px-6">{children}</div>
    </div>
  );
}
