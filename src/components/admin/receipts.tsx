"use client";

import { useState, type FormEvent } from "react";
import { adminReceipts, repo, type PaymentKind, type ReceiptRow } from "@/lib/db/repo";
import { formatDateTime, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { PageHead, ReasonDialog, errorText, useFlash } from "@/components/organizer/kit";
import { AdminScreen, type AdminCtx } from "./admin-screen";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

/** Receipts waiting for Lakbay, oldest first. The admin enters what actually arrived. */
export function AdminReceipts() {
  return <AdminScreen title="Receipts to check">{(ctx) => <Receipts ctx={ctx} />}</AdminScreen>;
}

function Receipts({ ctx }: { ctx: AdminCtx }) {
  const rows = adminReceipts(ctx.db);
  const flash = useFlash();
  const [rejecting, setRejecting] = useState<ReceiptRow | null>(null);
  const [zoom, setZoom] = useState<ReceiptRow | null>(null);

  return (
    <>
      <PageHead title="Receipts to check">
        Travelers send money to Lakbay and upload the receipt. Check the reference number, then enter the amount that actually arrived.
      </PageHead>
      {flash.node}

      {rows.length === 0 ? (
        <EmptyState icon="receipt" title="No receipts to check">
          <p>Receipts appear here when travelers upload them.</p>
        </EmptyState>
      ) : (
        <ol aria-label={`${rows.length} ${rows.length === 1 ? "receipt" : "receipts"}, oldest first`} className="grid gap-4 xl:grid-cols-2 xl:items-start">
          {rows.map((r, i) => (
            <ReceiptCard
              key={r.payment.id}
              row={r}
              first={i === 0}
              onVerify={(amountReceived) => {
                repo.verifyReceipt({ paymentId: r.payment.id, adminId: ctx.user.id, amountReceived });
                flash.show(
                  <>
                    Recorded {formatPeso(amountReceived)} from {r.view.booking.travelerNames[0]} for {r.view.trip.c.name}.
                  </>,
                );
              }}
              onReject={() => setRejecting(r)}
              onZoom={() => setZoom(r)}
            />
          ))}
        </ol>
      )}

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
        <p>Reject only when nothing arrived or the receipt is wrong. If less arrived than asked, verify the amount you received.</p>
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
      {first ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <h2 id={id} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
        {lead}
        <span className="block font-sans text-base font-medium text-ink-2">
          {v.trip.c.name} with {v.trip.organizer.brand}
        </span>
      </h2>
      <p className="mt-1 text-sm text-ink-3">
        {KIND[p.kind]} · {p.method === "gcash" ? "GCash" : p.method === "fund" ? "Travel fund" : "Bank transfer"} · uploaded <span className="font-mono tabular">{formatDateTime(p.submittedAt)}</span>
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
          <Button type="submit" variant={first ? "primary" : "secondary"} className="flex-1 sm:flex-none">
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
