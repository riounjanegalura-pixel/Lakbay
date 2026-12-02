"use client";

import { useState } from "react";
import { organizerReceipts, repo, type PaymentKind, type ReceiptRow } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Facts, MoneyOutsideNote, OrganizerScreen, PageHead, ReasonDialog, errorText, useFlash, type OrgCtx } from "./kit";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

/** Receipts waiting for a check, oldest first. Same queue shape as requests. */
export function OrganizerReceipts() {
  return <OrganizerScreen title="Receipts to check">{(ctx) => <Receipts ctx={ctx} />}</OrganizerScreen>;
}

function Receipts({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerReceipts(ctx.db, ctx.user.id);
  const flash = useFlash();
  const [rejecting, setRejecting] = useState<ReceiptRow | null>(null);
  const [zoom, setZoom] = useState<ReceiptRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const payTo = [ctx.org.gcashNumber ? `GCash ${ctx.org.gcashNumber}` : null, ctx.org.bankDetails || null].filter(Boolean).join(" or ");

  const verify = (r: ReceiptRow) => {
    setError(null);
    const confirms = r.view.booking.status === "awaiting_payment";
    try {
      repo.verifyReceipt({ paymentId: r.payment.id, organizerId: ctx.user.id });
      flash.show(
        confirms ? (
          <>Verified. {r.view.booking.travelerNames[0]}&apos;s booking on {r.view.trip.c.name} is confirmed.</>
        ) : (
          <>Verified. {r.view.booking.travelerNames[0]}&apos;s {KIND[r.payment.kind].toLowerCase()} is recorded as paid.</>
        ),
      );
    } catch (e) {
      setError({ id: r.payment.id, text: errorText(e) });
    }
  };

  return (
    <>
      <PageHead title="Receipts to check">
        Joiners pay you directly, then upload the receipt here. Compare it with what you received before you verify.
      </PageHead>
      {flash.node}

      {rows.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="No receipts to check"
          action={
            <ButtonLink href="/organizer/requests" variant="secondary">
              Booking requests
            </ButtonLink>
          }
        >
          <p>After you approve a request, the joiner has 24 hours to pay and upload a receipt. It shows up here.</p>
        </EmptyState>
      ) : (
        <ol aria-label={`${rows.length} ${rows.length === 1 ? "receipt" : "receipts"}, oldest first`} className="grid gap-4 xl:grid-cols-2 xl:items-start">
          {rows.map((r, i) => (
            <ReceiptCard
              key={r.payment.id}
              row={r}
              first={i === 0}
              payTo={payTo}
              error={error?.id === r.payment.id ? error.text : null}
              onVerify={() => verify(r)}
              onReject={() => setRejecting(r)}
              onZoom={() => setZoom(r)}
            />
          ))}
        </ol>
      )}
      <div className="mt-6">
        <MoneyOutsideNote />
      </div>

      <Sheet open={zoom !== null} onClose={() => setZoom(null)} title="Receipt" description={zoom ? `${zoom.payment.receiptName} · ${zoom.view.booking.travelerNames[0]}` : undefined}>
        {zoom?.payment.receiptData ? (
          // eslint-disable-next-line @next/next/no-img-element -- a stored data URL, not a remote asset
          <img src={zoom.payment.receiptData} alt={`Receipt from ${zoom.view.booking.travelerNames[0]}, ${KIND[zoom.payment.kind]}`} className="mx-auto max-h-[70dvh] w-auto rounded-md border border-line" />
        ) : null}
      </Sheet>

      <ReasonDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title="Reject this receipt"
        description={rejecting ? `${rejecting.view.booking.travelerNames[0]} · ${KIND[rejecting.payment.kind]}` : undefined}
        label="What is wrong with the receipt?"
        hint="Required. The joiner sees it and uploads a corrected one."
        missingMessage="Tell the joiner what is wrong with the receipt."
        confirmLabel="Reject receipt"
        confirmIcon="alert"
        onConfirm={(reason) => {
          if (!rejecting) return;
          const r = rejecting;
          repo.rejectReceipt({ paymentId: r.payment.id, organizerId: ctx.user.id, reason });
          setRejecting(null);
          flash.show(<>Rejected. {r.view.booking.travelerNames[0]} can see your reason and upload a new receipt.</>);
        }}
      >
        {rejecting ? (
          rejecting.view.booking.status === "awaiting_payment" ? (
            <p>
              {rejecting.view.booking.travelerNames[0]} sees your reason and gets a fresh 24 hours to upload a corrected receipt. Their slots stay held until
              then.
            </p>
          ) : (
            <p>{rejecting.view.booking.travelerNames[0]} sees your reason and can upload a corrected receipt. The booking stays confirmed.</p>
          )
        ) : null}
      </ReasonDialog>
    </>
  );
}

function ReceiptCard({
  row,
  first,
  payTo,
  error,
  onVerify,
  onReject,
  onZoom,
}: {
  row: ReceiptRow;
  first: boolean;
  payTo: string;
  error: string | null;
  onVerify: () => void;
  onReject: () => void;
  onZoom: () => void;
}) {
  const { payment: p, view: v } = row;
  const b = v.booking;
  const lead = b.travelerNames[0];
  const id = `rc-${p.id}`;
  const confirms = b.status === "awaiting_payment";
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      {first ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
            {lead}
            <span className="block font-sans text-base font-medium text-ink-2">{v.trip.c.name}</span>
          </h2>
          <p className="mt-1 text-sm text-ink-3">
            {KIND[p.kind]} · {p.method === "gcash" ? "GCash" : p.method === "cash" ? "Cash" : "Bank transfer"} · uploaded{" "}
            <span className="font-mono tabular">{formatDateTime(p.submittedAt)}</span>
          </p>
        </div>
        {p.receiptData ? (
          <button
            type="button"
            onClick={onZoom}
            aria-haspopup="dialog"
            className="h-24 w-20 flex-none overflow-hidden rounded-sm border border-line-2 bg-paper-2 p-0"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a stored data URL preview */}
            <img src={p.receiptData} alt="" width={64} height={64} className="size-full object-cover" />
            <span className="sr-only">View receipt from {lead} full size</span>
          </button>
        ) : (
          <span className="flex h-24 w-20 flex-none flex-col items-center justify-center gap-1 rounded-sm border border-line-2 bg-paper-2 px-1 text-center text-ink-2">
            <Icon name="file" size={26} />
            <span className="font-mono text-[0.6875rem] uppercase">{/\.pdf$/i.test(p.receiptName) ? "PDF" : "File"}</span>
          </span>
        )}
      </div>

      <p className="mt-3 flex items-start gap-2 rounded-md bg-paper-2 px-3 py-2 text-sm text-ink-2">
        <Icon name="file" size={16} className="mt-0.5 flex-none" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-semibold text-ink">{p.receiptName}</span>
          {p.receiptData ? null : " (stored by file name only, ask the joiner if you need to see it)"}
        </span>
      </p>

      <div className="mt-4 rounded-md border border-line px-3.5 py-3">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-ink-2">Amount expected</span>
          <Money amount={p.amount} className="text-xl font-semibold" />
        </p>
        <p className="mt-1 text-sm text-ink-3">
          Check the receipt shows this amount sent{payTo ? <> to {payTo}</> : " to you"}.
        </p>
      </div>

      <Facts
        className="mt-4"
        items={[
          ["Booking", <StatusChip key="b" kind="booking" status={b.status} />],
          ["Seats", <span key="s" className="font-mono tabular">{b.seats}</span>],
          ["Trip total", <Money key="t" amount={v.total} />],
          ["Paid so far", <Money key="p" amount={v.paid} />],
        ]}
      />

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="danger" icon="alert" title="Not verified">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 flex gap-2">
        <Button variant={first ? "primary" : "secondary"} className="flex-1 sm:flex-none" onClick={onVerify} aria-describedby={`${id}-help`}>
          <Icon name="check" size={18} />
          Verify<span className="sr-only"> receipt from {lead}</span>
        </Button>
        <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onReject} aria-haspopup="dialog">
          Reject<span className="sr-only"> receipt from {lead}</span>
        </Button>
      </div>
      <p id={`${id}-help`} className="mt-2 text-sm text-ink-3">
        {confirms
          ? "This is the first required amount, so verifying it confirms the booking."
          : "Verifying records this payment. The booking is then fully paid."}
      </p>
    </li>
  );
}
