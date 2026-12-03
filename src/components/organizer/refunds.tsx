"use client";

import { useRef, useState, type FormEvent } from "react";
import { bookingTerms, organizerRefunds, repo, type RefundRow, type RefundStatus } from "@/lib/db/repo";
import { formatDateTime, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip, type Tone } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Facts, MoneyOutsideNote, OrganizerScreen, PageHead, ReasonDialog, errorText, useFlash, type OrgCtx } from "./kit";

/** The organizer's words for each refund state (the traveler side has its own). */
export const ORG_REFUND: Record<RefundStatus, { label: string; tone: Tone; icon: IconName }> = {
  requested: { label: "To decide", tone: "accent", icon: "arrow-right" },
  approved: { label: "Approved, send it", tone: "info", icon: "refund" },
  rejected: { label: "Rejected", tone: "danger", icon: "x" },
  recorded: { label: "Refund sent", tone: "ok", icon: "check" },
};

export function OrganizerRefunds() {
  return <OrganizerScreen title="Refunds">{(ctx) => <Refunds ctx={ctx} />}</OrganizerScreen>;
}

function Refunds({ ctx }: { ctx: OrgCtx }) {
  const { open, closed } = organizerRefunds(ctx.db, ctx.user.id);
  const flash = useFlash();
  const [approving, setApproving] = useState<RefundRow | null>(null);
  const [rejecting, setRejecting] = useState<RefundRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  // Requests to decide come before approved ones waiting to be sent.
  const ordered = [...open].sort((a, b) => (a.refund.status === b.refund.status ? 0 : a.refund.status === "requested" ? -1 : 1));

  const record = (r: RefundRow) => {
    setError(null);
    try {
      repo.recordRefund({ refundId: r.refund.id, organizerId: ctx.user.id });
      flash.show(<>Recorded {formatPeso(r.refund.amount)} sent to {r.view.booking.travelerNames[0]}. The booking is now cancelled and refunded.</>);
    } catch (e) {
      setError({ id: r.refund.id, text: errorText(e) });
    }
  };

  return (
    <>
      <PageHead title="Refunds">
        Decide each request under the trip&apos;s refund policy. Lakbay never moves money: you send approved refunds yourself, then record them here.
      </PageHead>
      {flash.node}

      <section aria-labelledby="open-h">
        <h2 id="open-h" className="mb-3 text-xl font-bold">
          Open <span className="font-mono text-base font-semibold tabular text-ink-3">{open.length}</span>
        </h2>
        {ordered.length === 0 ? (
          <EmptyState icon="refund" title="No open refunds" as="h3">
            <p>When a joiner with a confirmed, paid booking asks to cancel, the request lands here.</p>
          </EmptyState>
        ) : (
          <ol className="grid gap-4 xl:grid-cols-2 xl:items-start">
            {ordered.map((r, i) => (
              <RefundCard
                key={r.refund.id}
                row={r}
                first={i === 0}
                error={error?.id === r.refund.id ? error.text : null}
                onApprove={() => setApproving(r)}
                onReject={() => setRejecting(r)}
                onRecord={() => record(r)}
              />
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="closed-h" className="mt-10">
        <h2 id="closed-h" className="mb-3 text-xl font-bold">
          Closed <span className="font-mono text-base font-semibold tabular text-ink-3">{closed.length}</span>
        </h2>
        {closed.length === 0 ? (
          <p className="text-ink-3">Rejected and recorded refunds show here.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {closed.map((r) => (
              <li key={r.refund.id} className="px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                    {r.view.booking.travelerNames[0]} <span className="font-normal text-ink-2">· {r.view.trip.c.name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Money amount={r.refund.amount} className={cx("font-semibold", r.refund.status === "rejected" && "text-ink-3 line-through")} />
                    <RefundStateChip status={r.refund.status} />
                  </span>
                </div>
                <p className="mt-1 text-sm text-ink-3">
                  {r.refund.status === "recorded" && r.refund.recordedAt ? (
                    <>
                      Sent <span className="font-mono tabular">{formatDateTime(r.refund.recordedAt)}</span>
                    </>
                  ) : r.refund.decidedAt ? (
                    <>
                      Decided <span className="font-mono tabular">{formatDateTime(r.refund.decidedAt)}</span>
                    </>
                  ) : null}
                  {r.refund.decisionNote ? <> · Your note: {r.refund.decisionNote}</> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6">
        <MoneyOutsideNote />
      </div>

      <ApproveSheet
        row={approving}
        onClose={() => setApproving(null)}
        onApprove={(amount, note) => {
          if (!approving) return;
          const r = approving;
          repo.approveRefund({ refundId: r.refund.id, organizerId: ctx.user.id, amount, note });
          setApproving(null);
          flash.show(<>Approved a {formatPeso(amount)} refund for {r.view.booking.travelerNames[0]}. Send it, then record it here.</>);
        }}
      />

      <ReasonDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title="Reject this refund"
        description={rejecting ? `${rejecting.view.booking.travelerNames[0]} · ${rejecting.view.trip.c.name}` : undefined}
        label="Why is the refund rejected?"
        hint="Required. The joiner sees it. An admin can review disputes."
        missingMessage="Tell the joiner why the refund is rejected."
        confirmLabel="Reject refund"
        onConfirm={(reason) => {
          if (!rejecting) return;
          const r = rejecting;
          repo.rejectRefund({ refundId: r.refund.id, organizerId: ctx.user.id, reason });
          setRejecting(null);
          flash.show(<>Rejected. {r.view.booking.travelerNames[0]}&apos;s booking stays confirmed, and they can see your reason.</>);
        }}
      >
        <p>The booking stays confirmed and nothing is refunded.</p>
      </ReasonDialog>
    </>
  );
}

export function RefundStateChip({ status }: { status: RefundStatus }) {
  const m = ORG_REFUND[status];
  return (
    <Chip tone={m.tone} icon={m.icon}>
      {m.label}
    </Chip>
  );
}

function RefundCard({
  row,
  first,
  error,
  onApprove,
  onReject,
  onRecord,
}: {
  row: RefundRow;
  first: boolean;
  error: string | null;
  onApprove: () => void;
  onReject: () => void;
  onRecord: () => void;
}) {
  const { refund: rf, view: v, traveler } = row;
  const b = v.booking;
  const lead = b.travelerNames[0];
  const id = `rf-${rf.id}`;
  const requested = rf.status === "requested";
  const byTraveler = rf.origin === "traveler";
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={id} className="min-w-0 text-lg font-bold leading-snug [overflow-wrap:anywhere]">
          {lead}
          {b.seats > 1 ? <span className="font-sans font-medium text-ink-2"> + {b.seats - 1}</span> : null}
          <span className="block font-sans text-base font-medium text-ink-2">{v.trip.c.name}</span>
        </h3>
        <RefundStateChip status={rf.status} />
      </div>

      <Facts
        className="mt-3"
        items={[
          ["Paid and verified", <Money key="p" amount={row.paid} />],
          [requested ? "Asked for" : "Approved", <Money key="a" amount={rf.amount} />],
          ["Booking status", b.status === "cancelled" ? "Cancelled" : "Confirmed"],
          ["Requested", <span key="r" className="font-mono text-sm tabular">{formatDateTime(rf.requestedAt)}</span>],
        ]}
      />

      <blockquote className="mt-4 rounded-md border border-line bg-paper px-3.5 py-2.5">
        <p className="text-sm font-semibold text-ink-3">{byTraveler ? `${lead}'s reason` : "Reason"}</p>
        <p className="[overflow-wrap:anywhere]">{rf.reason}</p>
        {rf.decisionNote && !requested ? <p className="mt-1 text-sm text-ink-2">Your note: {rf.decisionNote}</p> : null}
      </blockquote>

      {requested ? (
        <details className="group mt-3 rounded-md border border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 font-semibold text-harbor-ink [&::-webkit-details-marker]:hidden">
            Refund policy for this trip
            <Icon name="chevron-down" size={18} className="transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="px-3.5 pb-3 text-ink-2">{bookingTerms(v.booking, v.trip.c).refundPolicy}</p>
        </details>
      ) : (
        <p className="mt-4 text-ink-2">
          Send <Money amount={rf.amount} className="font-semibold text-ink" /> to {lead} by GCash or bank transfer
          {traveler.phone ? (
            <>
              {" "}
              (<span className="font-mono tabular">{traveler.phone}</span>)
            </>
          ) : null}
          , then record it here. Recording cancels the booking and frees {b.seats === 1 ? "the slot" : `the ${b.seats} slots`}
          {b.status === "cancelled" ? " (already cancelled)" : ""}.
        </p>
      )}

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="danger" icon="alert" title="Not recorded">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 flex gap-2">
        {requested ? (
          <>
            <Button variant={first ? "primary" : "secondary"} className="flex-1 sm:flex-none" onClick={onApprove} aria-haspopup="dialog">
              <Icon name="check" size={18} />
              Approve<span className="sr-only"> refund for {lead}</span>
            </Button>
            <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onReject} aria-haspopup="dialog">
              Reject<span className="sr-only"> refund for {lead}</span>
            </Button>
          </>
        ) : (
          <Button variant={first ? "primary" : "secondary"} className="flex-1 sm:flex-none" onClick={onRecord}>
            <Icon name="refund" size={18} />
            Record refund sent<span className="sr-only"> to {lead}</span>
          </Button>
        )}
      </div>
    </li>
  );
}

function ApproveSheet({ row, onClose, onApprove }: { row: RefundRow | null; onClose: () => void; onApprove: (amount: number, note: string) => void }) {
  return (
    <Sheet
      open={row !== null}
      onClose={onClose}
      title="Approve refund"
      description={row ? `${row.view.booking.travelerNames[0]} · ${row.view.trip.c.name}` : undefined}
      dismiss="closerequest"
    >
      {row ? <ApproveForm key={row.refund.id} row={row} onCancel={onClose} onApprove={onApprove} /> : null}
    </Sheet>
  );
}

function ApproveForm({ row, onCancel, onApprove }: { row: RefundRow; onCancel: () => void; onApprove: (amount: number, note: string) => void }) {
  const [amount, setAmount] = useState(String(row.refund.amount));
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const n = Number(amount.replace(/[,\s₱]/g, ""));
  const invalid = !Number.isInteger(n) || n < 1 || n > row.left;
  const show = (touched || tried) && invalid;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (invalid) {
      ref.current?.focus();
      return;
    }
    try {
      onApprove(n, note.trim());
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="rounded-md bg-paper-2 px-3.5 py-3 text-sm text-ink-2">
        <p className="font-semibold text-ink">Refund policy</p>
        <p className="mt-0.5">{bookingTerms(row.view.booking, row.view.trip.c).refundPolicy}</p>
      </div>
      <Field
        label="Amount to refund (PHP)"
        hint={
          row.left < row.paid
            ? `From ₱1 up to ${formatPeso(row.left)}, what is left of the ${formatPeso(row.paid)} paid after other refunds. Partial refunds follow the policy above.`
            : `From ₱1 up to ${formatPeso(row.left)}, what was paid and verified. Partial refunds follow the policy above.`
        }
        error={show ? `Enter a whole amount from 1 to ${formatPeso(row.left)}.` : undefined}
      >
        {(ids) => (
          <Input
            {...ids}
            ref={ref}
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            onBlur={() => setTouched(true)}
            className="font-mono tabular"
          />
        )}
      </Field>
      <Field label="Note to the joiner (optional)" hint="For example, how the policy applies.">
        {(ids) => <Textarea {...ids} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <MoneyOutsideNote>After approving, send the money yourself by GCash or bank transfer, then come back and record it.</MoneyOutsideNote>
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="Not approved">
            {error}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          Go back
        </Button>
        <Button type="submit" variant="primary">
          <Icon name="check" size={18} />
          Approve {invalid ? "refund" : formatPeso(n)}
        </Button>
      </div>
    </form>
  );
}

