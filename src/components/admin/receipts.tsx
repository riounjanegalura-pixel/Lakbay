"use client";

import { METHOD } from "@/components/bookings/booking-labels";
import { useState, type FormEvent } from "react";
import { adminReceipts, closedRejectedReceipts, repo, type PaymentKind, type ReceiptRow } from "@/lib/db/repo";
import { formatDateTime, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { ReceiptFile } from "@/components/bookings/receipt-file";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { PageHead, ReasonDialog, errorText, useFlash } from "@/components/organizer/kit";
import { AdminScreen, type AdminCtx } from "./admin-screen";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

/** Receipts waiting for Lakbay, oldest first. The admin enters what actually arrived. */
export function AdminReceipts() {
  return <AdminScreen title="Receipts to check">{(ctx) => <Receipts ctx={ctx} />}</AdminScreen>;
}

function Receipts({ ctx }: { ctx: AdminCtx }) {
  const rows = adminReceipts(ctx.db);
  const closed = closedRejectedReceipts(ctx.db);
  const [returning, setReturning] = useState<ReceiptRow | null>(null);
  const flash = useFlash();
  const [rejecting, setRejecting] = useState<ReceiptRow | null>(null);
  const [zoom, setZoom] = useState<ReceiptRow | null>(null);
  const lead = (r: ReceiptRow) => r.view.booking.travelerNames[0];
  // Oldest first, the order the queue is worked in.
  const columns: Column<ReceiptRow>[] = [
    { id: "traveler", header: "Traveler", cell: lead, sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.view.trip.c.name, sort: true, filter: true },
    { id: "method", header: "Method", cell: (r) => METHOD[r.payment.method], filter: true },
    { id: "reference", header: "Reference", cell: (r) => r.payment.referenceNumber ?? "Not given" },
    { id: "uploaded", header: "Uploaded", cell: (r) => formatDateTime(r.payment.submittedAt), sort: true },
    { id: "amount", header: "Amount", cell: (r) => <Money amount={r.payment.amount} />, align: "right", sort: true },
  ];

  return (
    <>
      <PageHead title="Receipts to check">
        Travelers send money to Lakbay and upload the receipt. Check the reference number, then enter the amount that actually arrived.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Receipts to check"
        noun="receipts"
        rows={rows}
        rowId={(r) => r.payment.id}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (x) => `${x.view.booking.travelerNames.join(" ")} ${x.view.trip.c.name} ${x.payment.referenceNumber ?? ""}`,
          filterValue: { trip: (x) => x.view.trip.c.name, method: (x) => METHOD[x.payment.method] },
          sortValue: { traveler: lead, trip: (x) => x.view.trip.c.name, uploaded: (x) => x.payment.submittedAt, amount: (x) => x.payment.amount },
          dateOf: (x) => x.payment.submittedAt,
        }}
        dateLabel="Uploaded"
        needsAttention={() => true}
        actions={[{ id: "check", icon: "check", label: (x) => `Check ${lead(x)}'s receipt` }]}
        empty={
          <EmptyState icon="receipt" title="No receipts to check">
            <p>Receipts appear here when travelers upload them.</p>
          </EmptyState>
        }
        titleOf={(r) => `${lead(r)}'s receipt`}
        render={(r) => (
          <ol>
            <ReceiptCard
              key={r.payment.id}
              row={r}
              first
              onVerify={(amountReceived) => {
                repo.verifyReceipt({ paymentId: r.payment.id, adminId: ctx.user.id, amountReceived });
                flash.show(
                  <>
                    Recorded {formatPeso(amountReceived)} from {lead(r)} for {r.view.trip.c.name}.
                  </>,
                );
              }}
              onReject={() => setRejecting(r)}
              onZoom={() => setZoom(r)}
            />
          </ol>
        )}
      />

      {closed.length ? (
        <section aria-labelledby="closed-rejected" className="mt-8">
          <h2 id="closed-rejected" className="text-xl font-bold">
            Rejected, and the booking closed
          </h2>
          <p className="mt-1 text-ink-2">Check the account. If the money arrived, send all of it back and record the reference here.</p>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">
            {closed.map((r) => (
              <li key={r.payment.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="font-semibold">
                    {lead(r)} · <Money amount={r.payment.amount} />
                  </p>
                  <p className="text-sm text-ink-2">
                    {r.view.trip.c.name} · {METHOD[r.payment.method]}, reference <span className="font-mono">{r.payment.referenceNumber ?? "not given"}</span>
                  </p>
                  <p className="text-sm text-ink-3">Rejected: {r.payment.rejectReason}</p>
                </div>
                <Button variant="secondary" onClick={() => setReturning(r)} aria-haspopup="dialog">
                  <Icon name="refund" size={18} />
                  Money arrived, refund it<span className="sr-only"> for {lead(r)}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ReasonDialog
        open={returning !== null}
        onClose={() => setReturning(null)}
        title="Refund the money received"
        description={returning ? `${formatPeso(returning.payment.amount)} to ${lead(returning)}` : undefined}
        label="Reference number"
        hint="From the GCash or bank transfer you made."
        missingMessage="Enter the reference number of the money you sent."
        confirmLabel="Record refund sent"
        confirmIcon="refund"
        confirmVariant="primary"
        onConfirm={(reference) => {
          if (!returning) return;
          repo.refundRejectedPayment({ paymentId: returning.payment.id, adminId: ctx.user.id, reference });
          flash.show(<>Recorded the refund to {lead(returning)}.</>);
          setReturning(null);
        }}
      >
        <p>Do this only when the money is in Lakbay&apos;s account. All of it goes back, with no fee.</p>
      </ReasonDialog>

      <Sheet open={zoom !== null} onClose={() => setZoom(null)} title="Receipt" description={zoom ? `${zoom.payment.receiptName} · ${zoom.view.booking.travelerNames[0]}` : undefined}>
        {zoom?.payment.receiptData ? (
          <ReceiptFile data={zoom.payment.receiptData} name={zoom.payment.receiptName} alt={`Receipt from ${zoom.view.booking.travelerNames[0]}, ${KIND[zoom.payment.kind]}`} />
        ) : null}
      </Sheet>

      <ReasonDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title="Reject this receipt"
        description={rejecting ? `${rejecting.view.booking.travelerNames[0]} · ${KIND[rejecting.payment.kind]}` : undefined}
        label="What is wrong with the receipt?"
        hint="Required. The traveler sees it and uploads a corrected one."
        missingMessage="Tell the traveler what is wrong with the receipt."
        confirmLabel="Reject receipt"
        confirmIcon="alert"
        onConfirm={(reason) => {
          if (!rejecting) return;
          const r = rejecting;
          repo.rejectReceipt({ paymentId: r.payment.id, adminId: ctx.user.id, reason });
          setRejecting(null);
          flash.show(<>Rejected. {r.view.booking.travelerNames[0]} can see your reason and upload a new receipt.</>);
        }}
      >
        <p>Check the GCash or bank account first. If the money arrived, verify it even when the picture is not clear. Reject only when nothing arrived.</p>
      </ReasonDialog>
    </>
  );
}

function ReceiptCard({
  row,
  first,
  onVerify,
  onReject,
  onZoom,
}: {
  row: ReceiptRow;
  first: boolean;
  onVerify: (amountReceived: number) => void;
  onReject: () => void;
  onZoom: () => void;
}) {
  const { payment: p, view: v } = row;
  const lead = v.booking.travelerNames[0];
  const id = `rc-${p.id}`;
  const [amount, setAmount] = useState(String(p.amount));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      onVerify(Number(amount.replace(/[,\s₱]/g, "")));
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      <h2 id={id} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
        {lead}
        <span className="block font-sans text-base font-medium text-ink-2">
          {v.trip.c.name} with {v.trip.organizer.brand}
        </span>
      </h2>
      <p className="mt-1 text-sm text-ink-3">
        {KIND[p.kind]} · {METHOD[p.method]} · uploaded <span className="tabular">{formatDateTime(p.submittedAt)}</span>
      </p>
      <dl className="mt-3 space-y-1.5 rounded-md border border-line px-3.5 py-3">
        <div className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-ink-2">Reference number</dt>
          <dd className="font-mono font-semibold tabular [overflow-wrap:anywhere]">{p.referenceNumber ?? "Not given"}</dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <dt className="text-ink-2">Amount asked</dt>
          <dd>
            <Money amount={p.amount} className="text-xl font-semibold" />
          </dd>
        </div>
      </dl>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Icon name="file" size={16} className="flex-none text-ink-3" />
        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{p.receiptName}</span>
        {p.receiptData ? (
          <Button variant="quiet" size="sm" onClick={onZoom} aria-haspopup="dialog">
            View receipt<span className="sr-only"> from {lead}</span>
          </Button>
        ) : (
          <span className="text-ink-3">(stored by file name only)</span>
        )}
      </p>

      <form noValidate onSubmit={submit} aria-label={`Check receipt from ${lead}`} className="mt-4 space-y-3">
        <Field label="Amount received (PHP)" hint="What actually arrived in Lakbay's account.">
          {(ids) => <Input {...ids} inputMode="numeric" autoComplete="off" className="font-mono tabular" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        {error ? (
          <div role="alert">
            <Notice tone="danger" icon="alert" title="Not verified">
              {error}
            </Notice>
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1 sm:flex-none">
            <Icon name="check" size={18} />
            Verify<span className="sr-only"> receipt from {lead}</span>
          </Button>
          <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onReject} aria-haspopup="dialog">
            Reject<span className="sr-only"> receipt from {lead}</span>
          </Button>
        </div>
      </form>
    </li>
  );
}
