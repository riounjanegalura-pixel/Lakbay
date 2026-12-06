"use client";

import { organizerReceipts, type PaymentKind } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Money } from "@/components/ui/surface";
import { MoneyOutsideNote, OrganizerScreen, PageHead, type OrgCtx } from "./kit";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

/** Read only: Lakbay checks receipts. The organizer sees which of their joiners are waiting. */
export function OrganizerReceipts() {
  return <OrganizerScreen title="Receipts">{(ctx) => <Receipts ctx={ctx} />}</OrganizerScreen>;
}

function Receipts({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerReceipts(ctx.db, ctx.user.id);
  return (
    <>
      <PageHead title="Receipts">Travelers pay Lakbay, and Lakbay checks each receipt. You are told when a booking is confirmed.</PageHead>
      {rows.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="No receipts waiting"
          action={
            <ButtonLink href="/organizer/requests" variant="secondary">
              Booking requests
            </ButtonLink>
          }
        >
          <p>Receipts your joiners upload show here until Lakbay checks them.</p>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-paper">
          {rows.map(({ payment: p, view: v }) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="font-semibold">{v.booking.travelerNames[0]}</span>
                <span className="block text-sm text-ink-2">
                  {v.trip.c.name} · {KIND[p.kind]} · uploaded <span className="font-mono tabular">{formatDateTime(p.submittedAt)}</span>
                </span>
              </p>
              <Money amount={p.amount} className="font-semibold" />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <MoneyOutsideNote />
      </div>
    </>
  );
}
