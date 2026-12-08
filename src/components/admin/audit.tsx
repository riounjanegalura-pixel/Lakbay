"use client";

import { useState } from "react";
import { auditTrail, type AuditRow } from "@/lib/db/reporting";
import { formatDateTime } from "@/lib/format";
import { EVENT } from "@/components/bookings/booking-labels";
import { PageHead } from "@/components/organizer/kit";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/** Who did what, newest first. Read-only. */
export function AdminAudit() {
  return <AdminScreen title="Audit log">{(ctx) => <Audit ctx={ctx} />}</AdminScreen>;
}

const PAGE = 30;
const title = (r: AuditRow) => (typeof r.action === "string" ? r.action : EVENT[r.action.kind].title);

function Audit({ ctx }: { ctx: AdminCtx }) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = auditTrail(ctx.db).filter((r) => {
    const text = [title(r), r.who, r.subject, r.note ?? ""].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });

  return (
    <>
      <PageHead title="Audit log">Who did what, newest first: bookings, payments, refunds and admin decisions.</PageHead>

      <Field label="Search the log" hint="A name, trip, booking number or action.">
        {(ids) => (
          <Input
            {...ids}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
          />
        )}
      </Field>
      <p role="status" className="my-3 text-sm text-ink-3">
        {rows.length} {rows.length === 1 ? "entry" : "entries"}
      </p>

      {rows.length === 0 ? null : (
        <ol className="divide-y divide-line rounded-lg border border-line bg-card shadow-paper">
          {rows.slice(0, shown).map((r, i) => (
            <li key={`${r.at}-${i}`} className="px-4 py-3 sm:grid sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4 sm:px-5">
              <time dateTime={r.at} className="font-mono text-sm tabular text-ink-3">
                {formatDateTime(r.at)}
              </time>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p>
                  <span className="font-semibold">{title(r)}</span>
                  <span className="text-ink-2"> by {r.who}</span>
                </p>
                <p className="text-sm text-ink-2">{r.subject}</p>
                {r.note ? <p className="text-sm text-ink-3">{r.note}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      )}
      {rows.length > shown ? (
        <Button variant="secondary" className="mt-4 max-sm:w-full" onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      ) : null}
    </>
  );
}
