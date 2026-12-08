"use client";

import Link from "next/link";
import { organizerCheckedReceipts, organizerReceipts, type PaymentKind, type ReceiptRow } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState, Money } from "@/components/ui/surface";
import { MoneyOutsideNote, OrganizerScreen, PageHead, type OrgCtx } from "./kit";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

/** Read only: Lakbay checks receipts. The organizer sees which of their joiners are waiting. */
export function OrganizerReceipts() {
  return <OrganizerScreen title="Receipts">{(ctx) => <Receipts ctx={ctx} />}</OrganizerScreen>;
}

function Receipts({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerReceipts(ctx.db, ctx.user.id);
  const checked = organizerCheckedReceipts(ctx.db, ctx.user.id);
  return (
    <>
      <PageHead title="Receipts">Travelers pay Lakbay, and Lakbay checks each receipt. You are told when a booking is confirmed.</PageHead>
      {rows.length === 0 && checked.length ? (
        <p className="text-ink-2">No receipts waiting for Lakbay.</p>
      ) : rows.length === 0 ? (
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
        <ReceiptList label="Waiting for Lakbay" rows={rows} />
      )}
      {checked.length ? (
        <section aria-labelledby="checked-h" className="mt-8">
          <h2 id="checked-h" className="mb-3 text-xl font-bold">
            Recently checked
          </h2>
          <ReceiptList label="Recently checked" rows={checked} />
        </section>
      ) : null}
      <div className="mt-6">
        <MoneyOutsideNote />
      </div>
    </>
  );
}

function ReceiptList({ label, rows }: { label: string; rows: ReceiptRow[] }) {
  return (
    <ul aria-label={label} className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-card shadow-paper">
      {rows.map(({ payment: p, view: v }) => (
        <li key={p.id}>
          <Link href={`/organizer/departures/${v.booking.packageId}`} className="flex items-start justify-between gap-3 px-4 py-3.5 no-underline hover:bg-paper sm:px-5">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-semibold">{v.booking.travelerNames[0]}</span>
              <span className="block text-sm text-ink-2">
                {v.trip.c.name} · {KIND[p.kind]} · uploaded <span className="tabular">{formatDateTime(p.submittedAt)}</span>
              </span>
              {p.status !== "submitted" ? (
                <span className="mt-1.5 block">
                  <Chip tone={p.status === "verified" ? "ok" : "danger"} icon={p.status === "verified" ? "check" : "x"}>
                    {p.status === "verified" ? "Verified" : "Sent back"}
                  </Chip>
                </span>
              ) : null}
              {p.status === "rejected" && p.rejectReason ? <span className="mt-1 block text-sm text-ink-2">{p.rejectReason}</span> : null}
            </span>
            <Money amount={p.amount} className="flex-none font-semibold" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
