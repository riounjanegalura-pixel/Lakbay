"use client";

import { useState, type ReactNode } from "react";
import { bookingTerms, organizerRefunds, refundSender, repo, type RefundRow, type RefundStatus } from "@/lib/db/repo";
import { formatDateTime, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip, type Tone } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { RefundSteps } from "@/components/bookings/refund-steps";
import { Facts, MoneyOutsideNote, OrganizerScreen, PageHead, ReasonDialog, errorText, useFlash, type OrgCtx } from "./kit";

/** The organizer's words for each refund state (the traveler side has its own). */
export const ORG_REFUND: Record<RefundStatus, { label: string; tone: Tone; icon: IconName }> = {
  requested: { label: "To decide", tone: "accent", icon: "arrow-right" },
  organizer_approved: { label: "Waiting for Lakbay", tone: "info", icon: "clock" },
  approved: { label: "Approved by both", tone: "info", icon: "refund" },
  rejected: { label: "Rejected", tone: "danger", icon: "x" },
  recorded: { label: "Refund sent", tone: "ok", icon: "check" },
};

export function OrganizerRefunds() {
  return <OrganizerScreen title="Refunds">{(ctx) => <Refunds ctx={ctx} />}</OrganizerScreen>;
}

function Refunds({ ctx }: { ctx: OrgCtx }) {
  const { open, closed } = organizerRefunds(ctx.db, ctx.user.id);
  const flash = useFlash();
  const [sending, setSending] = useState<RefundRow | null>(null);
  const [rejecting, setRejecting] = useState<RefundRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  // The organizer's turn comes first: to decide, or to send money already paid out to them.
  const myTurn = (r: RefundRow) => r.refund.status === "requested" || (r.refund.status === "approved" && refundSender(r.view.booking) === "organizer");
  // The ones waiting on the organizer first, then the rest, then the closed ones.
  const rows = [...[...open].sort((a, b) => Number(!myTurn(a)) - Number(!myTurn(b))), ...closed];
  const lead = (r: RefundRow) => r.view.booking.travelerNames[0];
  const columns: Column<RefundRow>[] = [
    { id: "traveler", header: "Traveler", cell: lead, sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.view.trip.c.name, sort: true, filter: true },
    { id: "reason", header: "Reason", cell: (r) => <span className="line-clamp-2">{r.refund.reason}</span> },
    { id: "amount", header: "Amount", cell: (r) => <Money amount={r.refund.amount} />, align: "right", sort: true },
    { id: "asked", header: "Asked", cell: (r) => formatDateTime(r.refund.requestedAt), sort: true },
    { id: "status", header: "Status", cell: (r) => <RefundStateChip status={r.refund.status} />, filter: true },
  ];

  const approve = (r: RefundRow) => {
    setError(null);
    try {
      repo.approveRefund({ refundId: r.refund.id, actorId: ctx.user.id });
      flash.show(<>Approved. Lakbay checks {r.view.booking.travelerNames[0]}&apos;s refund next.</>);
    } catch (e) {
      setError({ id: r.refund.id, text: errorText(e) });
    }
  };

  return (
    <>
      <PageHead title="Refunds">
        You approve first, then Lakbay. You send the money only for bookings already paid out to you.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Refunds"
        noun="refunds"
        rows={rows}
        rowId={(r) => r.refund.id}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (x) => `${x.view.booking.travelerNames.join(" ")} ${x.view.trip.c.name} ${x.refund.reason}`,
          filterValue: { trip: (x) => x.view.trip.c.name, status: (x) => ORG_REFUND[x.refund.status].label },
          sortValue: { traveler: lead, trip: (x) => x.view.trip.c.name, amount: (x) => x.refund.amount, asked: (x) => x.refund.requestedAt },
          dateOf: (x) => x.refund.requestedAt,
        }}
        dateLabel="Asked"
        needsAttention={myTurn}
        actions={[
          { id: "approve", icon: "check", label: (x) => `Open ${lead(x)}'s refund to decide`, show: myTurn },
          { id: "view", icon: "eye", label: (x) => `View ${lead(x)}'s refund` },
        ]}
        empty={
          <EmptyState icon="refund" title="No open refunds" as="h2">
            <p>When a joiner with a confirmed, paid booking asks to cancel, the request lands here.</p>
          </EmptyState>
        }
        titleOf={(r) => `${lead(r)}'s refund`}
        render={(r) => (
          <ul>
            <RefundCard
              row={r}
              first={myTurn(r)}
              error={error?.id === r.refund.id ? error.text : null}
              onApprove={() => approve(r)}
              onReject={() => setRejecting(r)}
              onRecord={() => setSending(r)}
            />
          </ul>
        )}
      />

      <div className="mt-6">
        <MoneyOutsideNote />
      </div>

      <ReasonDialog
        open={sending !== null}
        onClose={() => setSending(null)}
        title="Record the refund as sent"
        description={sending ? `${formatPeso(sending.refund.amount)} to ${sending.view.booking.travelerNames[0]}` : undefined}
        label="Reference number"
        hint="From the GCash or bank transfer you made."
        missingMessage="Enter the reference number of the money you sent."
        confirmLabel="Record refund sent"
        confirmIcon="refund"
        confirmVariant="primary"
        onConfirm={(reference) => {
          if (!sending) return;
          repo.recordRefund({ refundId: sending.refund.id, actorId: ctx.user.id, reference });
          flash.show(<>Recorded the refund to {sending.view.booking.travelerNames[0]}.</>);
          setSending(null);
        }}
      >
        <p>{sending?.refund.keepsBooking ? "Only the extra goes back. The booking stays." : "Recording cancels the booking if it is still active."}</p>
        <p className="font-semibold">Lakbay&apos;s 10% fee is non-refundable: it is not returned to you.</p>
      </ReasonDialog>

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
          repo.rejectRefund({ refundId: r.refund.id, actorId: ctx.user.id, reason });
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
  const mine = rf.status === "approved" && refundSender(b) === "organizer";
  const byTraveler = rf.origin === "traveler";
  const byLakbay = rf.origin === "admin";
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

      <RefundSteps refund={rf} className="mt-3" />

      <Facts
        className="mt-3"
        items={[
          ["Paid and verified", <Money key="p" amount={row.paid} />],
          [requested ? "Asked for, after the fee" : "Refund", <Money key="a" amount={rf.amount} />],
          ["Booking status", b.status === "cancelled" ? "Cancelled" : "Confirmed"],
          ["Requested", <span key="r" className="text-sm tabular">{formatDateTime(rf.requestedAt)}</span>],
          ...(b.refundGcash ? [["Refund GCash", <span key="g" className="font-mono tabular">{b.refundGcash}</span>] as [string, ReactNode]] : []),
        ]}
      />

      <blockquote className="mt-4 rounded-md border border-line bg-paper px-3.5 py-2.5">
        <p className="text-sm font-semibold text-ink-3">{byTraveler ? `${lead}'s reason` : byLakbay ? "Lakbay's decision after a late-payment review" : "Reason"}</p>
        <p className="[overflow-wrap:anywhere]">{byLakbay ? (rf.decisionNote ?? rf.reason) : rf.reason}</p>
        {rf.decisionNote && !requested && !byLakbay ? <p className="mt-1 text-sm text-ink-2">Note: {rf.decisionNote}</p> : null}
      </blockquote>

      {requested ? (
        <details className="group mt-3 rounded-md border border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 font-semibold text-harbor-ink [&::-webkit-details-marker]:hidden">
            Refund policy for this trip
            <Icon name="chevron-down" size={18} className="transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="px-3.5 pb-3 text-ink-2">{bookingTerms(v.booking, v.trip.c).refundPolicy}</p>
        </details>
      ) : mine ? (
        <p className="mt-4 text-ink-2">
          Send <Money amount={rf.amount} className="font-semibold text-ink" /> to {lead} by GCash or bank transfer (
          <span className="font-mono tabular">{b.refundGcash || traveler.phone}</span>), then record the reference number here.
        </p>
      ) : rf.status === "rejected" || rf.status === "recorded" ? (
        <p className="mt-4 text-ink-2">
          {rf.status === "recorded" && rf.recordedAt ? <>Sent <span className="tabular">{formatDateTime(rf.recordedAt)}</span></> : rf.decidedAt ? <>Decided <span className="tabular">{formatDateTime(rf.decidedAt)}</span></> : null}
          {rf.decisionNote ? <> · {rf.rejectedBy === "admin" ? "Lakbay" : "Note"}: {rf.decisionNote}</> : null}
        </p>
      ) : (
        <p className="mt-4 text-ink-2">{rf.status === "organizer_approved" ? "Waiting for Lakbay to approve." : "Lakbay still holds this money and sends it."}</p>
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
            <Button variant="primary" className="flex-1 sm:flex-none" onClick={onApprove}>
              <Icon name="check" size={18} />
              Approve<span className="sr-only"> refund for {lead}</span>
            </Button>
            {rf.mandatory ? null : <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onReject} aria-haspopup="dialog">
              Reject<span className="sr-only"> refund for {lead}</span>
            </Button>}
          </>
        ) : mine ? (
          <Button variant={first ? "primary" : "secondary"} className="flex-1 sm:flex-none" onClick={onRecord} aria-haspopup="dialog">
            <Icon name="refund" size={18} />
            Record refund sent<span className="sr-only"> to {lead}</span>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

